"use client";

/**
 * Success feedback: a short two-note chime made with Web Audio (no audio files), plus a light haptic tap where
 * the browser supports it (Android Chrome; iOS ignores navigator.vibrate).
 *
 * Browsers only let a page make sound after a tap. A payment ends seconds after the tap (Face ID, then the
 * network), so the audio context is created and unlocked on the first tap anywhere, and reused later.
 */

let ctx: AudioContext | null = null;

function context(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  return ctx;
}

function unlock() {
  const c = context();
  if (!c) return;
  if (c.state === "suspended") void c.resume();
  // iOS needs a sound started inside the gesture: one silent sample does it.
  const buffer = c.createBuffer(1, 1, 22050);
  const source = c.createBufferSource();
  source.buffer = buffer;
  source.connect(c.destination);
  source.start(0);
}

if (typeof window !== "undefined") {
  const once = () => {
    unlock();
    window.removeEventListener("pointerdown", once, true);
    window.removeEventListener("keydown", once, true);
  };
  window.addEventListener("pointerdown", once, true);
  window.addEventListener("keydown", once, true);
}

/** One bell-like note: a sine with a quiet third partial, fast attack, exponential decay. */
function note(c: AudioContext, out: AudioNode, freq: number, at: number, length: number, level: number) {
  for (const [ratio, gainScale] of [
    [1, 1],
    [3, 0.12],
  ] as const) {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq * ratio, at);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(level * gainScale, at + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(gain).connect(out);
    osc.start(at);
    osc.stop(at + length + 0.05);
  }
}

/** The payment-complete sound: a rising fifth, C6 then G6, under half a second of sound plus its tail. */
export function playSuccess() {
  const c = context();
  if (!c) return;
  if (c.state === "suspended") void c.resume();
  const master = c.createGain();
  master.gain.value = 0.5;
  master.connect(c.destination);
  const t = c.currentTime + 0.02;
  note(c, master, 1046.5, t, 0.45, 0.32);
  note(c, master, 1568, t + 0.1, 0.9, 0.36);
}

export function hapticSuccess() {
  if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.([14, 60, 22]);
}
