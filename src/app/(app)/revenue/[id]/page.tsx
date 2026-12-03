import ScrollRegion from "@/components/scroll-region";
import { notFound } from "next/navigation";
import { requirePageWorkspace } from "@/lib/page-workspace";
import { hasCapability } from "@/lib/permissions";
import { documentItems } from "@/lib/revenue";
import { formatMoney } from "@/components/ui";
import PrintButton from "@/components/print-button";
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const c = await requirePageWorkspace();
  if (!hasCapability(c.role, "manageRevenue")) notFound();
  const { id } = await params;
  const d = await c.db.salesDocument.findFirst({
    where: { businessId: c.businessId, id },
    include: { payments: true, business: { select: { name: true } } },
  });
  if (!d) notFound();
  const lead = await c.db.lead.findFirst({
    where: { id: d.leadId, businessId: c.businessId },
    include: { contact: true },
  });
  const items = documentItems.parse(d.items);
  return (
    <div className="card p-4 sm:p-8 max-w-3xl">
      <div className="flex justify-between flex-wrap gap-3">
        <div>
          <p className="font-bold text-teal-700">{d.business.name}</p>
          <h1 className="heading text-3xl mt-2">{d.kind === "QUOTE" ? "Quotation" : "Invoice"}</h1>
          <p className="muted">
            {d.number} · {d.state}
          </p>
        </div>
        <PrintButton />
      </div>
      <div className="py-6 border-b">
        <p className="muted text-xs">Customer</p>
        <p className="font-bold">{lead?.contact.name ?? "Archived customer"}</p>
        <p className="text-sm">{lead?.contact.email}</p>
      </div>
      <ScrollRegion label="Document items">
        <table className="table">
          <thead>
            <tr>
              <th>Item</th>
              <th>Qty</th>
              <th>Unit price</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {items.map((i, n) => (
              <tr key={n}>
                <td>{i.name}</td>
                <td>{i.quantity}</td>
                <td>{formatMoney(i.unitPriceMinor, d.currencyCode)}</td>
                <td>{formatMoney(i.quantity * i.unitPriceMinor, d.currencyCode)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
      <div className="text-right mt-6">
        <p>
          Total: <strong>{formatMoney(d.totalMinor, d.currencyCode)}</strong>
        </p>
        {d.kind === "INVOICE" && (
          <>
            <p>Paid: {formatMoney(d.paidMinor, d.currencyCode)}</p>
            <p>Outstanding: {formatMoney(d.totalMinor - d.paidMinor, d.currencyCode)}</p>
          </>
        )}
      </div>
      {d.payments.length > 0 && (
        <div className="mt-6">
          <h2 className="heading text-lg">Payment history</h2>
          {d.payments.map((p) => (
            <p key={p.id} className="text-sm">
              {p.reference} · {formatMoney(p.amountMinor, d.currencyCode)}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
