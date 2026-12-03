import { withApiMetrics } from "@/lib/api-metrics";
import { z } from "zod";
import { requireWorkspace, requireOwner } from "@/lib/tenant";
import { requireRegularUser } from "@/lib/demo";
import { requireSameOrigin } from "@/lib/origin";
import { jsonBody, ok, fail, ApiError } from "@/lib/http";
import { delegatedCapabilities, roles } from "@/lib/permissions";
const definition = z.object({
  name: z
    .string()
    .trim()
    .min(2)
    .max(60)
    .refine((n) => !roles.some((r) => r === n.toUpperCase()), "Reserved role name"),
  capabilities: z
    .array(z.enum(delegatedCapabilities))
    .max(delegatedCapabilities.length)
    .transform((c) => [...new Set(c)])
    .refine(
      (c) => c.length === 0 || c.includes("readAll"),
      "Delegated capabilities require access to all leads",
    ),
});
async function handleGET() {
  try {
    const c = await requireWorkspace();
    requireOwner(c);
    return ok(
      await c.db.workspaceCustomRole.findMany({
        where: { businessId: c.businessId },
        include: { _count: { select: { members: true } } },
        orderBy: { name: "asc" },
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
    requireOwner(c);
    requireRegularUser(c.user);
    const input = definition.parse(await jsonBody(req));
    const row = await c.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Business" WHERE id=${c.businessId} FOR UPDATE`;
      if ((await tx.workspaceCustomRole.count({ where: { businessId: c.businessId } })) >= 30)
        throw new ApiError(409, "ROLE_LIMIT", "Maximum 30 custom roles per workspace");
      if (
        await tx.workspaceCustomRole.findFirst({
          where: { businessId: c.businessId, name: { equals: input.name, mode: "insensitive" } },
        })
      )
        throw new ApiError(409, "ROLE_EXISTS", "Role name already exists");
      const role = await tx.workspaceCustomRole.create({
        data: { ...input, businessId: c.businessId },
      });
      await tx.workspaceAudit.create({
        data: {
          businessId: c.businessId,
          actorId: c.user.id,
          action: "CUSTOM_ROLE_CREATED",
          target: role.id,
        },
      });
      return role;
    });
    return ok(row, 201);
  } catch (e) {
    return fail(e);
  }
}
async function handlePATCH(req: Request) {
  try {
    requireSameOrigin(req);
    const c = await requireWorkspace();
    requireOwner(c);
    requireRegularUser(c.user);
    const body = await jsonBody(req);
    const { id } = z.object({ id: z.string().min(1).max(100) }).parse(body),
      input = definition.parse(body);
    await c.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Business" WHERE id=${c.businessId} FOR UPDATE`;
      if (
        await tx.workspaceCustomRole.findFirst({
          where: {
            businessId: c.businessId,
            id: { not: id },
            name: { equals: input.name, mode: "insensitive" },
          },
        })
      )
        throw new ApiError(409, "ROLE_EXISTS", "Role name already exists");
      const row = await tx.workspaceCustomRole.updateMany({
        where: { id, businessId: c.businessId },
        data: input,
      });
      if (!row.count) throw new ApiError(404, "NOT_FOUND", "Role not found");
      await tx.workspaceAudit.create({
        data: {
          businessId: c.businessId,
          actorId: c.user.id,
          action: "CUSTOM_ROLE_UPDATED",
          target: id,
        },
      });
    });
    return ok({ updated: true });
  } catch (e) {
    return fail(e);
  }
}
async function handleDELETE(req: Request) {
  try {
    requireSameOrigin(req);
    const c = await requireWorkspace();
    requireOwner(c);
    requireRegularUser(c.user);
    const { id } = z.object({ id: z.string().min(1).max(100) }).parse(await jsonBody(req));
    await c.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Business" WHERE id=${c.businessId} FOR UPDATE`;
      if (await tx.membership.count({ where: { businessId: c.businessId, customRoleId: id } }))
        throw new ApiError(409, "ROLE_IN_USE", "Reassign members before deleting this role");
      const row = await tx.workspaceCustomRole.deleteMany({
        where: { id, businessId: c.businessId },
      });
      if (!row.count) throw new ApiError(404, "NOT_FOUND", "Role not found");
      await tx.workspaceAudit.create({
        data: {
          businessId: c.businessId,
          actorId: c.user.id,
          action: "CUSTOM_ROLE_DELETED",
          target: id,
        },
      });
    });
    return ok({ deleted: true });
  } catch (e) {
    return fail(e);
  }
}

export const GET = withApiMetrics("/api/v1/team/roles", "GET", handleGET);
export const POST = withApiMetrics("/api/v1/team/roles", "POST", handlePOST);
export const PATCH = withApiMetrics("/api/v1/team/roles", "PATCH", handlePATCH);
export const DELETE = withApiMetrics("/api/v1/team/roles", "DELETE", handleDELETE);
