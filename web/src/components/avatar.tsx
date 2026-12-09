import clsx from "clsx";
import type { ReactElement } from "react";

/** The avatar palette: jewel tones, not neon. Also used for the success shapes. */
const HUES = ["#e0784c", "#d6a23c", "#4fa36a", "#3f8bd6", "#8a6bd4", "#d05f8c", "#34a39b", "#9c8a70"] as const;
const INK = "#121214";

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/**
 * Twelve characters, drawn flat on a 64×64 grid: a dark silhouette, with eyes and details cut through to the
 * background colour (`currentColor`). The circle crops anything past radius 32.
 */
const CHARACTERS: { name: string; art: ReactElement }[] = [
  {
    name: "skeleton",
    art: (
      <>
        <path fill={INK} d="M32 12C21 12 14 19.5 14 29c0 6 2.8 10.6 7 13.2V47a3 3 0 0 0 3 3h16a3 3 0 0 0 3-3v-4.8c4.2-2.6 7-7.2 7-13.2C50 19.5 43 12 32 12Z" />
        <circle cx="24.5" cy="29" r="5.2" fill="currentColor" />
        <circle cx="39.5" cy="29" r="5.2" fill="currentColor" />
        <path fill="currentColor" d="M32 35l-2.6 4.6h5.2Z" />
        <path stroke="currentColor" strokeWidth="1.8" d="M28 44.5V50M32 44.5V50M36 44.5V50" />
      </>
    ),
  },
  {
    name: "dragon",
    art: (
      <>
        <path fill={INK} d="M14 64c-2-10-1-20 4-29 1-4 1.5-8 3-11L11 12l15 7c3-1.5 6.5-2 10-1.5l5-4.5.5 5.5c4.5 1.5 8.5 5 12.5 8.5 2 1.5 2.5 4 1 5.5L45 35l5.5 4.5c-4.5 2.5-9.5 3.5-13.5 4-2 6.5-2 13.5-1 20.5Z" />
        <path fill={INK} d="M17.5 38L9.5 37l6.5 6ZM15.5 47.5L8 49l7 4Z" />
        <path fill="currentColor" d="M30.5 24.8q4.5-4 9-1.3-4.5 3.4-9 1.3Z" />
        <ellipse cx="51.2" cy="27.6" rx="1.1" ry="1.7" transform="rotate(-35 51.2 27.6)" fill="currentColor" />
      </>
    ),
  },
  {
    name: "pigeon",
    art: (
      <>
        <path fill={INK} d="M17 66c-1-14 3-28 10-36-2-3-2.5-5.5-2.5-8 0-6.5 5-11 11.5-11s10 4.5 10 10.5l6 2.5-6 2c0 3-1 5.5-3 7.5 6 3 11 12.5 10 32.5Z" />
        <circle cx="38.5" cy="19.5" r="2.8" fill="currentColor" />
        <circle cx="38.9" cy="19.5" r="1.2" fill={INK} />
        <ellipse cx="47" cy="21.6" rx="1.8" ry="1.15" fill="currentColor" />
        <path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" d="M28.5 33q7.5 3.5 15-.5" />
      </>
    ),
  },
  {
    name: "cat",
    art: (
      <>
        <path fill={INK} d="M14 15l10 7c2.5-.7 5.2-1 8-1s5.5.3 8 1l10-7-1 16c1.5 2.5 2 5 2 7 0 8.5-8.5 14-19 14s-19-5.5-19-14c0-2 .5-4.5 2-7Z" />
        <ellipse cx="25" cy="35" rx="2.4" ry="3.4" fill="currentColor" />
        <ellipse cx="39" cy="35" rx="2.4" ry="3.4" fill="currentColor" />
        <path fill="currentColor" d="M30 40.6h4l-2 2.4Z" />
        <path fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" d="M32 43q-1.5 2.4-4 1.6M32 43q1.5 2.4 4 1.6" />
      </>
    ),
  },
  {
    name: "fox",
    art: (
      <>
        <path fill={INK} d="M13 14l11 9 8-1 8 1 11-9-2 18c0 5-5 10-11.5 14L32 53l-5.5-7C20 42 15 37 15 32Z" />
        <path fill="currentColor" d="M21 31q4-3.5 7.5.5-4 2-7.5-.5ZM43 31q-4-3.5-7.5.5 4 2 7.5-.5Z" />
        <ellipse cx="32" cy="48.2" rx="2.3" ry="1.7" fill="currentColor" />
      </>
    ),
  },
  {
    name: "frog",
    art: (
      <>
        <circle cx="23" cy="22" r="7.5" fill={INK} />
        <circle cx="41" cy="22" r="7.5" fill={INK} />
        <ellipse cx="32" cy="39" rx="21" ry="12.5" fill={INK} />
        <circle cx="23" cy="21.5" r="3.8" fill="currentColor" />
        <circle cx="41" cy="21.5" r="3.8" fill="currentColor" />
        <ellipse cx="23" cy="21.5" rx="2.1" ry="1.2" fill={INK} />
        <ellipse cx="41" cy="21.5" rx="2.1" ry="1.2" fill={INK} />
        <path fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" d="M23 40q9 6 18 0" />
      </>
    ),
  },
  {
    name: "ghost",
    art: (
      <>
        <path fill={INK} d="M18 50V28c0-7.7 6.3-14 14-14s14 6.3 14 14v22q-2.3-4-4.7 0t-4.6 0q-2.4-4-4.7 0t-4.7 0q-2.3-4-4.6 0t-4.7 0Z" />
        <ellipse cx="27" cy="29" rx="2.6" ry="3.8" fill="currentColor" />
        <ellipse cx="37" cy="29" rx="2.6" ry="3.8" fill="currentColor" />
        <ellipse cx="32" cy="38.5" rx="2.4" ry="3" fill="currentColor" />
      </>
    ),
  },
  {
    name: "alien",
    art: (
      <>
        <path fill="none" stroke={INK} strokeWidth="2.2" strokeLinecap="round" d="M25.5 15L21 7.5M38.5 15L43 7.5" />
        <circle cx="21" cy="7.5" r="2.6" fill={INK} />
        <circle cx="43" cy="7.5" r="2.6" fill={INK} />
        <path fill={INK} d="M32 12c-11 0-18 7-18 16 0 12 11 24 18 24s18-12 18-24c0-9-7-16-18-16Z" />
        <path fill="currentColor" d="M18.5 28c.5-4 5.5-4.5 10-.5 1 4-2.5 6.5-6 5.5-2.5-.8-4.2-2.6-4-5ZM45.5 28c-.5-4-5.5-4.5-10-.5-1 4 2.5 6.5 6 5.5 2.5-.8 4.2-2.6 4-5Z" />
        <path fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" d="M29.5 43h5" />
      </>
    ),
  },
  {
    name: "robot",
    art: (
      <>
        <path fill="none" stroke={INK} strokeWidth="2.6" d="M32 20v-7" />
        <circle cx="32" cy="11" r="3.2" fill={INK} />
        <rect x="9.5" y="29" width="5" height="10" rx="1.6" fill={INK} />
        <rect x="49.5" y="29" width="5" height="10" rx="1.6" fill={INK} />
        <rect x="14" y="19.5" width="36" height="29" rx="7" fill={INK} />
        <circle cx="24.5" cy="32" r="4.2" fill="currentColor" />
        <circle cx="39.5" cy="32" r="4.2" fill="currentColor" />
        <rect x="24" y="40.5" width="16" height="3.6" rx="1.8" fill="currentColor" />
      </>
    ),
  },
  {
    name: "owl",
    art: (
      <>
        <path fill={INK} d="M15 12l8.5 8.5c2.5-1.3 5.5-2 8.5-2s6 .7 8.5 2L49 12l-1 17c2 3 3 6.5 3 10 0 8.5-8.5 15-19 15s-19-6.5-19-15c0-3.5 1-7 3-10Z" />
        <circle cx="24.5" cy="33" r="6.4" fill="currentColor" />
        <circle cx="39.5" cy="33" r="6.4" fill="currentColor" />
        <circle cx="24.5" cy="33.5" r="3" fill={INK} />
        <circle cx="39.5" cy="33.5" r="3" fill={INK} />
        <path fill="currentColor" d="M29.6 40h4.8L32 45Z" />
      </>
    ),
  },
  {
    name: "bear",
    art: (
      <>
        <circle cx="19" cy="19" r="6.8" fill={INK} />
        <circle cx="45" cy="19" r="6.8" fill={INK} />
        <circle cx="19" cy="19" r="3" fill="currentColor" />
        <circle cx="45" cy="19" r="3" fill="currentColor" />
        <ellipse cx="32" cy="35" rx="18" ry="16.5" fill={INK} />
        <circle cx="25.5" cy="31" r="2.4" fill="currentColor" />
        <circle cx="38.5" cy="31" r="2.4" fill="currentColor" />
        <ellipse cx="32" cy="41.5" rx="7.2" ry="5.6" fill="currentColor" />
        <ellipse cx="32" cy="39.3" rx="2.7" ry="1.9" fill={INK} />
        <path fill="none" stroke={INK} strokeWidth="1.5" strokeLinecap="round" d="M32 41v2.4" />
      </>
    ),
  },
  {
    name: "octopus",
    art: (
      <>
        <path fill="none" stroke={INK} strokeWidth="4.5" strokeLinecap="round" d="M21 36c-3 5-8 6-9 11M27 37c-1 6-5 10-3 15M37 37c1 6 5 10 3 15M43 36c3 5 8 6 9 11" />
        <path fill={INK} d="M17 35c0-13 6.5-22 15-22s15 9 15 22c0 2.5-2 4-4.5 4h-21c-2.5 0-4.5-1.5-4.5-4Z" />
        <circle cx="26.5" cy="28" r="3.2" fill="currentColor" />
        <circle cx="37.5" cy="28" r="3.2" fill="currentColor" />
        <circle cx="27" cy="28.6" r="1.4" fill={INK} />
        <circle cx="38" cy="28.6" r="1.4" fill={INK} />
      </>
    ),
  },
];

export function hueFor(seed: string): string {
  return HUES[Math.floor(hash(seed.toLowerCase()) / CHARACTERS.length) % HUES.length]!;
}

export function characterFor(seed: string): string {
  return CHARACTERS[hash(seed.toLowerCase()) % CHARACTERS.length]!.name;
}

/**
 * A person: one of twelve flat characters on a flat colour, both picked from their account address,
 * so the same person looks the same on every screen. No gloss, gradient or shadow.
 */
export function Avatar({ seed, size = 44, className }: { name?: string | null; seed: string; size?: number; className?: string }) {
  const h = hash(seed.toLowerCase());
  const character = CHARACTERS[h % CHARACTERS.length]!;
  const hue = HUES[Math.floor(h / CHARACTERS.length) % HUES.length]!;
  return (
    <span
      className={clsx("relative block shrink-0 overflow-hidden rounded-full", className)}
      style={{ width: size, height: size, background: hue, color: hue }}
      data-character={character.name}
      aria-hidden
    >
      <svg viewBox="0 0 64 64" width={size} height={size} className="block">
        {character.art}
      </svg>
    </span>
  );
}
