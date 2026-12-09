import clsx from "clsx";

/** Jewel tones, not neon: each person is a tinted glass marble. */
const HUES = ["#e0784c", "#d6a23c", "#4fa36a", "#3f8bd6", "#8a6bd4", "#d05f8c", "#34a39b", "#9c8a70"] as const;

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function hueFor(seed: string): string {
  return HUES[hash(seed.toLowerCase()) % HUES.length]!;
}

/** A person: a tinted glass marble with their initial, lit from above like every other glass control. */
export function Avatar({ name, seed, size = 44, className }: { name?: string | null; seed: string; size?: number; className?: string }) {
  const hue = hueFor(seed);
  const letter = (name?.replace(/^@/, "")[0] ?? "•").toUpperCase();
  return (
    <span
      className={clsx("relative grid shrink-0 place-items-center rounded-full font-semibold text-white", className)}
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.42),
        fontStretch: "112%",
        textShadow: "0 1px 1px rgb(0 0 0 / 0.25)",
        background: [
          "radial-gradient(50% 38% at 38% 22%, rgb(255 255 255 / 0.5), rgb(255 255 255 / 0) 100%)",
          `radial-gradient(80% 50% at 50% 108%, color-mix(in oklab, ${hue} 60%, white) 0%, transparent 70%)`,
          `radial-gradient(circle at 50% 30%, ${hue} 0%, color-mix(in oklab, ${hue} 52%, black) 100%)`,
        ].join(", "),
        boxShadow: "inset 0 0 0 0.5px rgb(255 255 255 / 0.22), inset 0 -2px 5px rgb(0 0 0 / 0.22), 0 6px 14px -6px rgb(0 0 0 / 0.85)",
      }}
      aria-hidden
    >
      {letter}
    </span>
  );
}
