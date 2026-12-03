import { communicationConfigured } from "@/lib/communication-delivery";
import { whatsappConfigured, gmailConfigured } from "@/lib/communication-providers";
import { hasTemplateConsent, whatsappTemplatesConfigured } from "@/lib/whatsapp-templates";
import { isDemoUser } from "@/lib/demo";
import { requirePageWorkspace } from "@/lib/page-workspace";
import { visibleLeadWhere } from "@/lib/lead-service";
import { Heading } from "@/components/ui";
import CommunicationPanel from "@/components/communication-panel";
import { inboxPage } from "@/lib/communication-inbox-service";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ lead?: string; thread?: string }>;
}) {
  const c = await requirePageWorkspace(),
    demo = isDemoUser(c.user.id),
    where = visibleLeadWhere(c.businessId, c.user.id, c.role);
  const params = await searchParams;
  const leadId =
    typeof params.lead === "string" && params.lead.length <= 300 ? params.lead : undefined;
  const context = { businessId: c.businessId, userId: c.user.id, role: c.role };
  const [leads, initial, business] = await Promise.all([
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
    inboxPage(c.db, context, { leadId }),
    c.db.business.findUniqueOrThrow({ where: { id: c.businessId }, select: { timezone: true } }),
  ]);
  return (
    <>
      <Heading
        title="Communication hub"
        subtitle="Manage customer conversations, drafts, inbox sync and delivery tracking."
      />
      <CommunicationPanel
        key={c.businessId + ":" + c.user.id + ":" + (leadId ?? "")}
        canSend={communicationConfigured() && !demo}
        canWhatsApp={whatsappConfigured(c.businessId) && !demo}
        canGmail={gmailConfigured(c.businessId) && c.role === "OWNER" && !demo}
        canRefresh={c.role === "OWNER" && !demo}
        canTemplates={whatsappTemplatesConfigured(c.businessId) && !demo}
        canManageConsent={c.role === "OWNER" && !demo}
        timezone={business.timezone}
        initial={initial}
        leadFilter={leadId}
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
      />
    </>
  );
}
