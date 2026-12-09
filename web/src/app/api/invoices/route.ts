import { isAddress } from "viem";
import { validInvoiceId } from "@/lib/invoices";
import { readInvoices } from "./history";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const merchant = params.get("merchant");
  const id = params.get("id");
  if (id !== null && !validInvoiceId(id)) return Response.json({ error: "Invalid invoice ID." }, { status: 400 });
  const filter = id ? { id } : merchant && isAddress(merchant) ? { merchant } : null;
  if (!filter) return Response.json({ error: "Enter a valid invoice or merchant ID." }, { status: 400 });
  try {
    const items = await readInvoices(filter);
    if (id && !items.length) return Response.json({ error: "This payment link couldn’t be found." }, { status: 404 });
    return Response.json({ items }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Couldn’t load invoices. Please try again." }, { status: 503 });
  }
}
