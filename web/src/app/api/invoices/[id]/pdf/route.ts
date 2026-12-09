import { renderToBuffer } from "@react-pdf/renderer";
import QRCode from "qrcode";
import { InvoicePdf } from "@/components/invoices/invoice-pdf";
import { validInvoiceId } from "@/lib/invoices";
import { readInvoices } from "../../history";

export const runtime = "nodejs";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!validInvoiceId(id)) return Response.json({ error: "Invalid invoice ID." }, { status: 400 });
  try {
    const [record] = await readInvoices({ id });
    if (!record) return Response.json({ error: "Invoice not found." }, { status: 404 });
    const url = new URL(`/pay/${id}`, request.url);
    // Next may use the internal server name in request.url behind a reverse proxy.
    if (request.headers.get("host")) url.host = request.headers.get("host")!;
    if (request.headers.get("x-forwarded-proto") === "https") url.protocol = "https:";
    const qr = record.status === "Open" ? await QRCode.toDataURL(url.href, { width: 320, margin: 4 }) : undefined;
    const bytes = await renderToBuffer(InvoicePdf({ record, url: url.href, qr }));
    const filename = record.meta.kind === "invoice" ? record.meta.number.replace(/[^\w.-]/g, "_").slice(0, 64) : "request";
    return new Response(new Uint8Array(bytes), { headers: {
      "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${filename || "invoice"}.pdf"`, "Cache-Control": "no-store",
    } });
  } catch {
    return Response.json({ error: "Couldn’t prepare this PDF. Please try again." }, { status: 503 });
  }
}
