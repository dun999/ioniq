import { Document, Image, Link, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { txUrl } from "@/lib/config";
import { formatUsd, shortAddress, toUnits } from "@/lib/format";
import { dateLabel, itemAmount, type InvoiceRecord } from "@/lib/invoices";

const styles = StyleSheet.create({
  page: { padding: 46, paddingBottom: 56, fontFamily: "Helvetica", fontSize: 11, color: "#18181a" },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderBottom: "1pt solid #18181a", paddingBottom: 14 },
  brand: { fontFamily: "Helvetica-Bold", fontSize: 20 },
  title: { marginTop: 25, marginBottom: 4, fontSize: 30, fontFamily: "Helvetica-Bold" },
  label: { fontSize: 10, color: "#616164", marginBottom: 3 },
  columns: { flexDirection: "row", marginTop: 17 },
  half: { width: "50%", paddingRight: 12 },
  row: { flexDirection: "row", borderBottom: "0.5pt solid #d4d4d5", paddingVertical: 8 },
  description: { width: "46%", paddingRight: 8 },
  qty: { width: "10%", textAlign: "right" },
  price: { width: "22%", textAlign: "right" },
  total: { marginTop: 15, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  figure: { fontSize: 23, fontFamily: "Helvetica-Bold" },
  payment: { marginTop: 24, borderTop: "1pt solid #18181a", paddingTop: 16, flexDirection: "row", alignItems: "center" },
  link: { color: "#18181a", fontSize: 10, textDecoration: "underline" },
});

export function InvoicePdf({ record, url, qr }: { record: InvoiceRecord; url: string; qr?: string }) {
  const { meta } = record;
  const number = meta.kind === "invoice" ? meta.number : "Payment request";
  const proof = record.paidHash && txUrl(record.paidHash);
  return <Document title={number} author="ioniq">
    <Page size="A4" style={styles.page}>
      <View style={styles.header}><Text style={styles.brand}>ioniq</Text><Text>{meta.kind === "invoice" ? "Invoice" : "Payment request"}</Text></View>
      <Text style={styles.title}>{number}</Text>
      <View style={styles.columns}><View style={styles.half}><Text style={styles.label}>From</Text><Text>{record.merchantName ? `@${record.merchantName}` : shortAddress(record.merchant)}</Text></View>
        {meta.kind === "invoice" && <View style={styles.half}><Text style={styles.label}>Bill to</Text><Text>{meta.customer}</Text></View>}</View>
      <View style={styles.columns}><View style={styles.half}><Text style={styles.label}>Date issued</Text><Text>{dateLabel(record.createdAt)}</Text></View>
        <View style={styles.half}><Text style={styles.label}>Due date</Text><Text>{record.dueAt ? dateLabel(record.dueAt) : "No due date"}</Text></View></View>
      {meta.kind === "invoice" && <View style={{ marginTop: 22 }}>
        <View style={[styles.row, styles.label]}><Text style={styles.description}>Description</Text><Text style={styles.qty}>Qty</Text><Text style={styles.price}>Unit price</Text><Text style={styles.price}>Amount</Text></View>
        {meta.items.map((i, index) => <View style={styles.row} key={index}>
          <Text style={styles.description}>{i.description}</Text><Text style={styles.qty}>{i.qty}</Text><Text style={styles.price}>{formatUsd(toUnits(i.unitPrice))}</Text><Text style={styles.price}>{formatUsd(itemAmount(i))}</Text>
        </View>)}
      </View>}
      <View style={styles.total} wrap={false}><Text>Total (USD)</Text><Text style={styles.figure}>{formatUsd(BigInt(record.amount))}</Text></View>
      {meta.note && <View style={{ marginTop: 20 }}><Text style={styles.label}>Note</Text><Text>{meta.note}</Text></View>}
      <View style={styles.payment} wrap={false}>
        {record.status === "Paid" ? <View><Text style={[styles.brand, { marginBottom: 5 }]}>PAID</Text><Text>{dateLabel(record.paidAt)}</Text>
          {proof ? <Link src={proof} style={styles.link}>Proof of payment</Link> : record.paidHash && <Text>Proof ID {shortAddress(record.paidHash)}</Text>}
        </View> : record.status === "Cancelled" ? <Text style={styles.brand}>CANCELLED</Text> : <>
          {qr && <Image src={qr} style={{ width: 88, height: 88, marginRight: 16 }} />}
          <View style={{ flex: 1 }}><Text style={styles.label}>Pay at</Text><Link src={url} style={styles.link}>{new URL(url).origin}/pay/</Link><Link src={url} style={styles.link}>{record.id}</Link></View>
        </>}
      </View>
    </Page>
  </Document>;
}
