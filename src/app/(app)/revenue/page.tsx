import { notFound } from "next/navigation";
import { requirePageWorkspace } from "@/lib/page-workspace";
import { hasCapability } from "@/lib/permissions";
import { isDemoUser } from "@/lib/demo";
import { Heading } from "@/components/ui";
import RevenuePanel from "@/components/revenue-panel";
export default async function Page() {
  const c = await requirePageWorkspace();
  if (!hasCapability(c.role, "manageRevenue")) notFound();
  const [products, documents, leads, b] = await Promise.all([
    c.db.product.findMany({ where: { businessId: c.businessId, active: true }, take: 500 }),
    c.db.salesDocument.findMany({
      where: { businessId: c.businessId },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    c.db.lead.findMany({
      where: { businessId: c.businessId, deletedAt: null },
      select: { id: true, title: true },
      take: 500,
    }),
    c.db.business.findUniqueOrThrow({ where: { id: c.businessId } }),
  ]);
  return (
    <>
      <Heading
        title="Sales & revenue"
        subtitle="Product catalogue, quotations, invoices and payment records."
      />
      <RevenuePanel
        products={products}
        documents={documents}
        leads={leads}
        currency={b.currencyCode}
        demo={isDemoUser(c.user.id)}
      />
    </>
  );
}
