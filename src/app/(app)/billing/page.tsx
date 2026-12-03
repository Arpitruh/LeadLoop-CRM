import { notFound } from "next/navigation";
import { requirePageWorkspace } from "@/lib/page-workspace";
import { hasCapability } from "@/lib/permissions";
import { isDemoUser } from "@/lib/demo";
import { billingConfigured } from "@/lib/billing";
import { Heading } from "@/components/ui";
import BillingPanel from "@/components/billing-panel";
export default async function Page() {
  const c = await requirePageWorkspace();
  if (!hasCapability(c.role, "manageBilling")) notFound();
  const sub = await c.db.workspaceSubscription.findUnique({ where: { businessId: c.businessId } });
  return (
    <>
      <Heading
        title="Plans & billing"
        subtitle="Workspace subscription and secure payment management."
      />
      <BillingPanel
        plan={sub?.plan ?? "FREE"}
        state={sub?.state ?? "ACTIVE"}
        period={sub?.periodEnd?.toISOString() ?? null}
        configured={billingConfigured() && !isDemoUser(c.user.id)}
        hasCustomer={Boolean(sub?.providerCustomerId)}
      />
    </>
  );
}
