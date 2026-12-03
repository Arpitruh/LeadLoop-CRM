import { requirePageWorkspace } from "@/lib/page-workspace";
import { Heading } from "@/components/ui";
import { getPipelines, getFields } from "@/lib/custom-crm-service";
import LeadCreateForm from "@/components/lead-create-form";
export default async function NewLeadPage() {
  const c = await requirePageWorkspace();
  const [m, b] = await Promise.all([
    c.db.membership.findMany({
      where: { businessId: c.businessId },
      include: { user: { select: { name: true } } },
    }),
    c.db.business.findUniqueOrThrow({ where: { id: c.businessId } }),
  ]);
  const [pipelines, leadFields, contactFields] = await Promise.all([
    getPipelines(c.businessId),
    getFields(c.businessId, "LEAD"),
    getFields(c.businessId, "CONTACT"),
  ]);
  return (
    <>
      <Heading
        title="Create a new lead"
        subtitle="Capture an opportunity, assign ownership, and plan the next step."
      />
      <LeadCreateForm
        pipelines={pipelines}
        leadFields={leadFields}
        contactFields={contactFields}
        currency={b.currencyCode}
        role={c.role}
        staff={m.map((x) => ({ userId: x.userId, name: x.user.name }))}
      />
    </>
  );
}
