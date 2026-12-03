import { withApiMetrics } from "@/lib/api-metrics";
import { requireRegularUser } from "@/lib/demo";
import { requireSameOrigin } from "@/lib/origin";
import { z } from "zod";
import { requireWorkspace, requireCapability } from "@/lib/tenant";
import { ok, fail, jsonBody, ApiError } from "@/lib/http";
const schema = z.object({
  name: z.string().min(2).max(80).optional(),
  timezone: z.string().max(80).optional(),
  currencyCode: z.enum(["INR", "USD", "GBP", "EUR"]).optional(),
});
async function handleGET() {
  try {
    const c = await requireWorkspace();
    const business = await c.db.business.findUniqueOrThrow({
      where: { id: c.businessId },
      include: { forms: { select: { publicKey: true, name: true, enabled: true } } },
    });
    return ok(business);
  } catch (e) {
    return fail(e);
  }
}
async function handlePATCH(req: Request) {
  try {
    requireSameOrigin(req);
    const c = await requireWorkspace();
    requireRegularUser(c.user);
    requireCapability(c, "configure");
    const input = schema.parse(await jsonBody(req));
    if (input.timezone)
      try {
        new Intl.DateTimeFormat("en", { timeZone: input.timezone });
      } catch {
        throw new ApiError(400, "TIMEZONE", "Invalid timezone");
      }
    const data = await c.db.$transaction(async (tx) => {
      const updated = await tx.business.update({ where: { id: c.businessId }, data: input });
      await tx.workspaceAudit.create({
        data: { businessId: c.businessId, actorId: c.user.id, action: "SETTINGS_UPDATED" },
      });
      return updated;
    });
    return ok(data);
  } catch (e) {
    return fail(e);
  }
}

export const GET = withApiMetrics("/api/v1/settings", "GET", handleGET);
export const PATCH = withApiMetrics("/api/v1/settings", "PATCH", handlePATCH);
