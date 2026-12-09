import clsx from "clsx";

/** The ioniq mark: a clear glass marble with a bright core. */
export function IonMark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <span className={clsx("orb", className)} style={{ width: size, height: size }} aria-hidden>
      <span
        className="rounded-full"
        style={{ width: size * 0.62, height: size * 0.62, background: "radial-gradient(circle, #fff 0 16%, rgb(255 255 255 / 0.45) 30%, rgb(255 255 255 / 0) 70%)" }}
      />
    </span>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={clsx("inline-flex items-center gap-2 text-[20px] font-semibold tracking-[-0.03em]", className)} style={{ fontStretch: "120%" }}>
      <IonMark size={24} />
      ioniq
    </span>
  );
}
