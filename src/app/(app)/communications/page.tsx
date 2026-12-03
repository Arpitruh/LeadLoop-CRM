import { communicationConfigured } from "@/lib/communication-delivery";
import { whatsappConfigured, gmailConfigured } from "@/lib/communication-providers";
import { hasTemplateConsent, whatsappTemplatesConfigured } from "@/lib/whatsapp-templates";
import { isDemoUser } from "@/lib/demo";
import { requirePageWorkspace } from "@/lib/page-workspace";
import { visibleLeadWhere } from "@/lib/lead-service";
import { Heading } from "@/components/ui";
import CommunicationPanel from "@/components/communication-panel";
export default async function Page() {
  const c = await requirePageWorkspace(),
    demo = isDemoUser(c.user.id),
    where = visibleLeadWhere(c.businessId, c.user.id, c.role);
  const [leads, records] = await Promise.all([
    c.db.lead.findMany({
      where,
      select: {
        id: true,
        title: true,
        contact: {
          select: {
            name: true,
            phoneE164: true,
            consentAt: true,
            doNotContact: true,
            whatsappOptInAt: true,
            whatsappOptInPhone: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 500,
    }),
    c.db.communication.findMany({
      where: { businessId: c.businessId, lead: where },
      select: {
        id: true,
        leadId: true,
        channel: true,
        direction: true,
        subject: true,
        body: true,
        status: true,
        provider: true,
        providerThreadId: true,
        providerMetadata: true,
        createdAt: true,
        providerTimestamp: true,
        scheduledAt: true,
        lead: { select: { title: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
  ]);
  return (
    <>
      <Heading
        title="Communication hub"
        subtitle="Centralized conversations, drafts, inbox sync and delivery tracking."
      />
      <CommunicationPanel
        canSend={communicationConfigured() && !demo}
        canWhatsApp={whatsappConfigured(c.businessId) && !demo}
        canGmail={gmailConfigured(c.businessId) && c.role === "OWNER" && !demo}
        canRefresh={c.role === "OWNER" && !demo}
        canTemplates={whatsappTemplatesConfigured(c.businessId) && !demo}
        canManageConsent={c.role === "OWNER" && !demo}
        leads={leads.map((l) => ({
          id: l.id,
          title: l.title,
          contact: {
            name: l.contact.name,
            templateConsent: hasTemplateConsent(l.contact),
            hasPhone: Boolean(l.contact.phoneE164),
            consentEligible: Boolean(
              l.contact.phoneE164 && l.contact.consentAt && !l.contact.doNotContact,
            ),
          },
        }))}
        records={records.map((r) => ({
          ...r,
          createdAt: r.createdAt.toISOString(),
          providerTimestamp: r.providerTimestamp?.toISOString() ?? null,
          scheduledAt: r.scheduledAt?.toISOString() ?? null,
        }))}
      />
    </>
  );
}
