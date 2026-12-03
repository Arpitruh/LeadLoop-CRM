import { hasCapability } from "@/lib/permissions";
import { isDemoUser } from "@/lib/demo";
import { requirePageWorkspace } from "@/lib/page-workspace";
import { Heading } from "@/components/ui";
import { getPipelines, getFields } from "@/lib/custom-crm-service";
import CrmConfiguration from "@/components/crm-configuration";
import SettingsForm from "@/components/settings-form";
export default async function SettingsPage() {
  const c = await requirePageWorkspace();
  const business = await c.db.business.findUniqueOrThrow({
    where: { id: c.businessId },
    include: { forms: { select: { publicKey: true, name: true, enabled: true } } },
  });
  const [pipelines, leadFields, contactFields] = await Promise.all([
    getPipelines(c.businessId),
    getFields(c.businessId, "LEAD"),
    getFields(c.businessId, "CONTACT"),
  ]);
  return (
    <>
      <Heading
        title="Workspace settings"
        subtitle="Manage your business profile and your public enquiry link."
      />
      <SettingsForm business={business} role={isDemoUser(c.user.id) ? "STAFF" : c.role} />
      <div className="mt-6">
        <CrmConfiguration
          pipelines={pipelines}
          fields={[...leadFields, ...contactFields]}
          canEdit={hasCapability(c.role, "configure") && !isDemoUser(c.user.id)}
        />
      </div>
    </>
  );
}
