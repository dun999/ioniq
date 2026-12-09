"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Copy, Export } from "@phosphor-icons/react";
import { Money } from "@/components/money";
import { Sheet } from "@/components/sheet";
import { useToast } from "@/components/toast";

export function ShareSplit({ id, memo, total, onClose }: { id: string; memo: string; total: bigint; onClose: () => void }) {
  const toast = useToast();
  const url = `${location.origin}/split/${id}`;
  const [qr, setQR] = useState("");
  useEffect(() => {
    let active = true;
    void QRCode.toString(url, { type: "svg", width: 208, margin: 4 }).then(svg => {
      if (active) setQR("data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg));
    });
    return () => { active = false; };
  }, [url]);

  async function copy() {
    try { await navigator.clipboard.writeText(url); toast("Split link copied", "good"); }
    catch { toast("Select and copy the link below.", "bad"); }
  }
  async function share() {
    if (!navigator.share) return copy();
    try { await navigator.share({ title: memo || "Split a bill", url }); }
    catch (e) { if (!(e instanceof Error && e.name === "AbortError")) toast("Couldn’t share the link.", "bad"); }
  }
  return <Sheet open onClose={onClose} title="Share split">
    <div className="flex flex-col items-center text-center">
      <div className="grid size-52 place-items-center overflow-hidden rounded-2xl bg-white">{qr && <img src={qr} width={208} height={208} alt="Scan to open this split" />}</div>
      <h2 className="display mt-5 text-[24px] break-words">{memo || "Split a bill"}</h2><div className="mt-1 text-[15px] text-fg-2"><Money units={total} /> to collect</div>
      <input aria-label="Split link" className="field my-4 text-center text-[15px] text-fg-2" readOnly value={url} onFocus={e => e.target.select()} />
    </div>
    <div className="grid grid-cols-2 gap-2"><button className="btn btn-secondary" onClick={copy}><Copy size={18} />Copy link</button><button className="btn btn-primary" onClick={share}><Export size={18} />Share</button></div>
  </Sheet>;
}
