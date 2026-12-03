import { withApiMetrics } from "@/lib/api-metrics";
import { requireRegularUser } from "@/lib/demo";
import { requireSameOrigin } from "@/lib/origin";
import { requireWorkspace, assertLeadAccess } from "@/lib/tenant";
import { ok, fail, ApiError } from "@/lib/http";
type Ctx = { params: Promise<{ id: string }> };
async function handlePOST(req: Request, { params }: Ctx) {
  try {
    requireSameOrigin(req);
    const c = await requireWorkspace();
    requireRegularUser(c.user);
    const { id } = await params;
    const lead = await c.db.lead.findFirst({
      where: { id, businessId: c.businessId, deletedAt: null },
      include: { contact: true },
    });
    assertLeadAccess(c, lead);
    if (!lead!.contact.phoneE164)
      throw new ApiError(400, "NO_PHONE", "Contact has no phone number");
    if (lead!.contact.doNotContact)
      throw new ApiError(403, "DO_NOT_CONTACT", "This contact opted out of messaging");
    await c.db.leadEvent.create({
      data: {
        businessId: c.businessId,
        leadId: id,
        actorId: c.user.id,
        action: "WHATSAPP_LINK_REQUESTED",
      },
    });
    return ok({
      url: `https://wa.me/${lead!.contact.phoneE164.replace(/\D/g, "")}?text=${encodeURIComponent(`Hello ${lead!.contact.name}, following up regarding ${lead!.title}.`)}`,
    });
  } catch (e) {
    return fail(e);
  }
}

export const POST = withApiMetrics("/api/v1/leads/[id]/whatsapp", "POST", handlePOST);
