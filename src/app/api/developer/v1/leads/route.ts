import { createHash } from "node:crypto";
import { prisma as systemDb } from "@/lib/prisma";
import { tenantDb } from "@/lib/tenant-db";
import { durableLimit } from "@/lib/durable-rate-limit";
import { ok, fail, ApiError, paramInt } from "@/lib/http";
export async function GET(req: Request) {
  try {
    const token = req.headers.get("authorization")?.match(/^Bearer (ll_[a-f0-9]{64})$/)?.[1];
    if (!token) throw new ApiError(401, "INVALID_KEY", "Invalid or expired API key");
    const row = await systemDb.workspaceApiKey.findUnique({
      where: { tokenHash: createHash("sha256").update(token).digest("hex") },
    });
    if (!row || row.revokedAt || row.expiresAt <= new Date())
      throw new ApiError(401, "INVALID_KEY", "Invalid or expired API key");
    await durableLimit("developer:" + row.id, 60, 60000);
    const prisma = tenantDb(row.businessId);
    const q = new URL(req.url).searchParams,
      page = paramInt(q.get("page"), 1, 10000),
      size = paramInt(q.get("size"), 25, 100);
    const [items, total] = await Promise.all([
      prisma.lead.findMany({
        where: { businessId: row.businessId, deletedAt: null },
        select: {
          id: true,
          title: true,
          stage: true,
          source: true,
          valueMinor: true,
          currencyCode: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * size,
        take: size,
      }),
      prisma.lead.count({ where: { businessId: row.businessId, deletedAt: null } }),
    ]);
    await prisma.workspaceApiKey.updateMany({
      where: { id: row.id, businessId: row.businessId, revokedAt: null },
      data: { lastUsedAt: new Date() },
    });
    const response = ok(items, 200, { page, size, total });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (e) {
    return fail(e);
  }
}
