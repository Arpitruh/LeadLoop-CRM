import { withApiMetrics } from "@/lib/api-metrics";
import { z } from "zod";
import { requireWorkspace, requireOwner, assertLeadAccess } from "@/lib/tenant";
import { requireRegularUser } from "@/lib/demo";
import { requireSameOrigin } from "@/lib/origin";
import { jsonBody, ok, fail, ApiError } from "@/lib/http";
const schema = z.discriminatedUnion("optedIn", [
  z.object({
    leadId: z.string().min(1).max(100),
    optedIn: z.literal(true),
    source: z.string().trim().min(5).max(160),
  }),
  z.object({ leadId: z.string().min(1).max(100), optedIn: z.literal(false) }),
]);
async function handlePOST(req: Request) {
  try {
    requireSameOrigin(req);
    const c = await requireWorkspace();
    requireRegularUser(c.user);
    requireOwner(c);
    const input = schema.parse(await jsonBody(req));
    const result = await c.db.$transaction(async (tx) => {
      const lead = await tx.lead.findFirst({
        where: { id: input.leadId, businessId: c.businessId, deletedAt: null },
        include: { contact: true },
      });
      assertLeadAccess(c, lead);
      const contact = lead!.contact;
      if (input.optedIn && (!contact.phoneE164 || contact.doNotContact || !contact.consentAt))
        throw new ApiError(400, "CONSENT", "A consenting contact with a phone number is required");
      const updated = await tx.contact.updateMany({
        where: {
          id: contact.id,
          businessId: c.businessId,
          ...(input.optedIn
            ? { phoneE164: contact.phoneE164, doNotContact: false, consentAt: { not: null } }
            : {}),
        },
        data: input.optedIn
          ? {
              whatsappOptInAt: new Date(),
              whatsappOptInPhone: contact.phoneE164,
              whatsappOptInSource: input.source,
            }
          : { whatsappOptInAt: null, whatsappOptInPhone: null, whatsappOptInSource: null },
      });
      if (!updated.count)
        throw new ApiError(409, "CONTACT_CHANGED", "Contact details changed; refresh and retry");
      await tx.workspaceAudit.create({
        data: {
          businessId: c.businessId,
          actorId: c.user.id,
          action: input.optedIn ? "WHATSAPP_OPT_IN_RECORDED" : "WHATSAPP_OPT_IN_REVOKED",
          target: contact.id,
        },
      });
      return { optedIn: input.optedIn };
    });
    return ok(result);
  } catch (e) {
    return fail(e);
  }
}

export const POST = withApiMetrics("/api/v1/communications/whatsapp/consent", "POST", handlePOST);
