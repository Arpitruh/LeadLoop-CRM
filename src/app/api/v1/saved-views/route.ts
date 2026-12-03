import { z } from "zod";
import { requireWorkspace } from "@/lib/tenant";
import { requireSameOrigin } from "@/lib/origin";
import { fail, jsonBody, ok } from "@/lib/http";
const filters = z.object({
  q: z.string().max(100).optional(),
  stage: z.string().max(30).optional(),
  source: z.string().max(30).optional(),
  assignee: z.string().max(200).optional(),
  pipeline: z.string().max(200).optional(),
  field: z.string().max(200).optional(),
  fieldValue: z.string().max(200).optional(),
});
const schema = z.array(z.object({ name: z.string().trim().min(1).max(60), filters })).max(20);
export async function GET() {
  try {
    const c = await requireWorkspace();
    return ok(
      await c.db.savedView.findMany({
        where: { businessId: c.businessId, userId: c.user.id },
        orderBy: { position: "asc" },
      }),
    );
  } catch (e) {
    return fail(e);
  }
}
export async function PUT(req: Request) {
  try {
    requireSameOrigin(req);
    const c = await requireWorkspace(),
      input = schema.parse(await jsonBody(req));
    return ok(
      await c.db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${c.businessId + ":" + c.user.id}))::text`;
        await tx.savedView.deleteMany({ where: { businessId: c.businessId, userId: c.user.id } });
        await tx.savedView.createMany({
          data: input.map((view, position) => ({
            ...view,
            position,
            businessId: c.businessId,
            userId: c.user.id,
          })),
        });
        return tx.savedView.findMany({
          where: { businessId: c.businessId, userId: c.user.id },
          orderBy: { position: "asc" },
        });
      }),
    );
  } catch (e) {
    return fail(e);
  }
}
