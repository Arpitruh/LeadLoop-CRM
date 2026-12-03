import { withApiMetrics } from "@/lib/api-metrics";
import { requireSameOrigin } from "@/lib/origin";
import { requireWorkspace, assertLeadAccess } from "@/lib/tenant";
import { jsonBody, ok, fail } from "@/lib/http";
import { noteSchema } from "@/lib/validation";
type Ctx = { params: Promise<{ id: string }> };
async function handlePOST(req: Request, { params }: Ctx) {
  try {
    requireSameOrigin(req);
    const c = await requireWorkspace();
    const { id } = await params;
    const data = noteSchema.parse(await jsonBody(req));
    const lead = await c.db.lead.findFirst({
      where: { id, businessId: c.businessId, deletedAt: null },
    });
    assertLeadAccess(c, lead);
    const note = await c.db.note.create({
      data: { ...data, leadId: id, businessId: c.businessId, authorId: c.user.id },
    });
    return ok(note, 201);
  } catch (e) {
    return fail(e);
  }
}

export const POST = withApiMetrics("/api/v1/leads/[id]/notes", "POST", handlePOST);
