import { withApiMetrics } from "@/lib/api-metrics";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { requireWorkspace, requireCapability } from "@/lib/tenant";
import { requireRegularUser } from "@/lib/demo";
import { requireSameOrigin } from "@/lib/origin";
import { ok, fail, ApiError, jsonBody } from "@/lib/http";
const select = {
  id: true,
  name: true,
  prefix: true,
  createdAt: true,
  expiresAt: true,
  revokedAt: true,
  lastUsedAt: true,
} as const;
async function handleGET() {
  try {
    const c = await requireWorkspace();
    requireCapability(c, "manageTeam");
    return ok(
      await c.db.workspaceApiKey.findMany({
        where: { businessId: c.businessId },
        select,
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
    );
  } catch (e) {
    return fail(e);
  }
}
async function handlePOST(req: Request) {
  try {
    requireSameOrigin(req);
    const c = await requireWorkspace();
    requireCapability(c, "manageTeam");
    requireRegularUser(c.user);
    const a = z
      .discriminatedUnion("kind", [
        z.object({
          kind: z.literal("create"),
          name: z.string().trim().min(2).max(80),
          days: z.number().int().min(1).max(365).default(90),
        }),
        z.object({ kind: z.literal("revoke"), id: z.string() }),
      ])
      .parse(await jsonBody(req));
    if (a.kind === "revoke") {
      await c.db.$transaction(async (tx) => {
        const r = await tx.workspaceApiKey.updateMany({
          where: { id: a.id, businessId: c.businessId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        if (!r.count) throw new ApiError(404, "NOT_FOUND", "Key not found");
        await tx.workspaceAudit.create({
          data: {
            businessId: c.businessId,
            actorId: c.user.id,
            action: "API_KEY_REVOKED",
            target: a.id,
          },
        });
      });
      return ok({ revoked: true });
    }
    const token = "ll_" + randomBytes(32).toString("hex"),
      hash = createHash("sha256").update(token).digest("hex");
    const row = await c.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Business" WHERE id=${c.businessId} FOR UPDATE`;
      if (
        (await tx.workspaceApiKey.count({
          where: { businessId: c.businessId, revokedAt: null, expiresAt: { gt: new Date() } },
        })) >= 10
      )
        throw new ApiError(400, "LIMIT", "Maximum ten active API keys");
      const key = await tx.workspaceApiKey.create({
        data: {
          businessId: c.businessId,
          name: a.name,
          prefix: token.slice(0, 11),
          tokenHash: hash,
          expiresAt: new Date(Date.now() + a.days * 86400000),
        },
        select,
      });
      await tx.workspaceAudit.create({
        data: {
          businessId: c.businessId,
          actorId: c.user.id,
          action: "API_KEY_CREATED",
          target: key.id,
        },
      });
      return key;
    });
    const response = ok({ ...row, token }, 201);
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (e) {
    return fail(e);
  }
}

export const GET = withApiMetrics("/api/v1/developer/keys", "GET", handleGET);
export const POST = withApiMetrics("/api/v1/developer/keys", "POST", handlePOST);
