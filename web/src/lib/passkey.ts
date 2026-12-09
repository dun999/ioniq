import { bytesToHex, concat, hexToBytes, sha256, type Hex } from "viem";
import { p256 } from "@noble/curves/nist.js";
import { devAuthenticator } from "./config";

/**
 * Passkeys (WebAuthn, P-256) for ioniq accounts.
 *
 * The account contract rebuilds clientDataJSON as
 *   {"type":"webauthn.get","challenge":"<base64url(challenge)>"  + clientDataSuffix
 * so we send only the suffix, after checking the browser produced exactly that prefix.
 *
 * With NEXT_PUBLIC_DEV_AUTHENTICATOR=1 on a local chain, a software key stands in for Face ID so the
 * flows can be tested end to end. It produces the same authenticatorData / clientDataJSON shapes.
 */

export const P256_N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
const PREFIX = '{"type":"webauthn.get","challenge":"';

export interface Passkey {
  credentialId: string;
  qx: Hex;
  qy: Hex;
}

/** What IoniqAccount.executeWithPasskey takes as `auth`. */
export interface Assertion {
  authenticatorData: Hex;
  clientDataSuffix: string;
  r: Hex;
  s: Hex;
}

export interface Signed {
  assertion: Assertion;
  credentialId: string;
  /** The two public keys that could have made this signature (for signing in on a new device). */
  candidates: { qx: Hex; qy: Hex }[];
}

// ---------------------------------------------------------------- helpers

const utf8 = new TextEncoder();

export function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromB64url(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const hex32 = (n: bigint) => `0x${n.toString(16).padStart(64, "0")}` as Hex;
const lowS = (s: bigint) => (s > P256_N / 2n ? P256_N - s : s);
const ab = (u: Uint8Array) => new Uint8Array(u) as Uint8Array<ArrayBuffer>;

function candidatesFor(r: bigint, s: bigint, messageHash: Uint8Array): { qx: Hex; qy: Hex }[] {
  const out: { qx: Hex; qy: Hex }[] = [];
  for (const bit of [0, 1]) {
    try {
      const sig = new p256.Signature(r, s).addRecoveryBit(bit);
      const point = sig.recoverPublicKey(messageHash).toBytes(false);
      out.push({ qx: bytesToHex(point.slice(1, 33)), qy: bytesToHex(point.slice(33, 65)) });
    } catch {
      // that recovery bit doesn't give a valid point
    }
  }
  return out;
}

export function passkeysAvailable(): boolean {
  if (devAuthenticator) return true;
  return typeof window !== "undefined" && window.isSecureContext && "PublicKeyCredential" in window;
}

// ---------------------------------------------------------------- public API

export async function createPasskey(username: string): Promise<Passkey> {
  return devAuthenticator ? createDev() : createReal(username);
}

/** Asks for Face ID / fingerprint over `challenge`. Without `credentialId` the user picks a passkey. */
export async function signChallenge(challenge: Hex, credentialId?: string): Promise<Signed> {
  return devAuthenticator ? signDev(challenge, credentialId) : signReal(challenge, credentialId);
}

// ---------------------------------------------------------------- real WebAuthn

async function createReal(username: string): Promise<Passkey> {
  const cred = (await navigator.credentials.create({
    publicKey: {
      rp: { name: "ioniq", id: location.hostname },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: `@${username}`, displayName: `@${username} · ioniq` },
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      pubKeyCredParams: [{ type: "public-key", alg: -7 }],
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
      attestation: "none",
      timeout: 120_000,
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error("Passkey setup was cancelled.");
  const res = cred.response as AuthenticatorAttestationResponse;
  if (res.getPublicKeyAlgorithm() !== -7) throw new Error("This device's passkey type isn't supported yet.");
  const spki = res.getPublicKey();
  if (!spki) throw new Error("This browser didn't share the passkey's public key. Try Chrome or Safari.");
  const bytes = new Uint8Array(spki);
  const point = bytes.slice(bytes.length - 65); // P-256 SPKI ends with 0x04 || x || y
  if (point[0] !== 0x04) throw new Error("Unexpected passkey format.");
  return {
    credentialId: b64url(new Uint8Array(cred.rawId)),
    qx: bytesToHex(point.slice(1, 33)),
    qy: bytesToHex(point.slice(33, 65)),
  };
}

async function signReal(challenge: Hex, credentialId?: string): Promise<Signed> {
  const challengeBytes = ab(hexToBytes(challenge));
  const cred = (await navigator.credentials.get({
    publicKey: {
      challenge: challengeBytes,
      rpId: location.hostname,
      allowCredentials: credentialId ? [{ type: "public-key", id: fromB64url(credentialId) }] : [],
      userVerification: "required",
      timeout: 120_000,
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error("Face ID was cancelled. Nothing was sent.");
  const res = cred.response as AuthenticatorAssertionResponse;
  const authData = new Uint8Array(res.authenticatorData);
  const clientData = new Uint8Array(res.clientDataJSON);
  const json = new TextDecoder().decode(clientData);
  const expected = `${PREFIX}${b64url(challengeBytes)}"`;
  if (!json.startsWith(expected)) throw new Error("This browser formats passkey data in a way ioniq can't verify yet.");

  const sig = p256.Signature.fromBytes(new Uint8Array(res.signature), "der");
  const messageHash = sha256(concat([authData, sha256(clientData, "bytes")]), "bytes");
  return {
    assertion: {
      authenticatorData: bytesToHex(authData),
      clientDataSuffix: json.slice(expected.length),
      r: hex32(sig.r),
      s: hex32(lowS(sig.s)),
    },
    credentialId: b64url(new Uint8Array(cred.rawId)),
    candidates: candidatesFor(sig.r, sig.s, messageHash),
  };
}

// ---------------------------------------------------------------- dev authenticator (local chains only)

const DEV_STORE = "ioniq.devAuthenticator.v1";
type DevStore = Record<string, string>; // credentialId -> secret key (hex)

function devStore(): DevStore {
  try {
    return JSON.parse(localStorage.getItem(DEV_STORE) ?? "{}") as DevStore;
  } catch {
    return {};
  }
}

async function createDev(): Promise<Passkey> {
  await new Promise((r) => setTimeout(r, 400)); // feels like a biometric prompt
  const secret = p256.utils.randomSecretKey();
  const point = p256.getPublicKey(secret, false);
  const credentialId = b64url(crypto.getRandomValues(new Uint8Array(16)));
  localStorage.setItem(DEV_STORE, JSON.stringify({ ...devStore(), [credentialId]: bytesToHex(secret) }));
  return { credentialId, qx: bytesToHex(point.slice(1, 33)), qy: bytesToHex(point.slice(33, 65)) };
}

async function signDev(challenge: Hex, credentialId?: string): Promise<Signed> {
  await new Promise((r) => setTimeout(r, 400));
  const store = devStore();
  const id = credentialId ?? Object.keys(store).at(-1);
  const secretHex = id ? store[id] : undefined;
  if (!id || !secretHex) throw new Error("No test passkey on this browser. Create an account first.");

  const authData = concat([sha256(utf8.encode(location.hostname), "bytes"), new Uint8Array([0x05, 0, 0, 0, 1])]);
  const suffix = `,"origin":"${location.origin}","crossOrigin":false}`;
  const clientData = utf8.encode(`${PREFIX}${b64url(hexToBytes(challenge))}"${suffix}`);
  const messageHash = sha256(concat([authData, sha256(clientData, "bytes")]), "bytes");
  const compact = p256.sign(messageHash, hexToBytes(secretHex as Hex), { prehash: false, lowS: true });
  const sig = p256.Signature.fromBytes(compact, "compact");
  const point = p256.getPublicKey(hexToBytes(secretHex as Hex), false);
  return {
    assertion: { authenticatorData: bytesToHex(authData), clientDataSuffix: suffix, r: hex32(sig.r), s: hex32(sig.s) },
    credentialId: id,
    candidates: [{ qx: bytesToHex(point.slice(1, 33)), qy: bytesToHex(point.slice(33, 65)) }],
  };
}
