import { withApiMetrics } from "@/lib/api-metrics";
import { requireRegularUser } from "@/lib/demo";
import { requireSameOrigin } from "@/lib/origin";
import { requireWorkspace, requireOwner } from "@/lib/tenant";
import { z } from "zod";
import { fail, ok, ApiError, jsonBody } from "@/lib/http";
type Ctx = { params: Promise<{ id: string }> };
async function handleDELETE(req: Request, { params }: Ctx) {
  try {
    requireSameOrigin(req);
    const c = await requireWorkspace();
    requireRegularUser(c.user);
    requireOwner(c);
    const { id } = await params;
    if (id === c.user.id) throw new ApiError(400, "SELF_REMOVAL", "Owner cannot remove themselves");
    await c.db.$transaction(async (tx) => {
      const member = await tx.membership.findUnique({
        where: { businessId_userId: { businessId: c.businessId, userId: id } },
      });
      if (!member || member.role === "OWNER")
        throw new ApiError(404, "NOT_FOUND", "Staff member not found");
      await tx.lead.updateMany({
        where: { businessId: c.businessId, assignedToId: id },
        data: { assignedToId: null },
      });
      await tx.leadTask.updateMany({
        where: { businessId: c.businessId, assignedToId: id },
        data: { assignedToId: c.user.id },
      });
      const removedUser = await tx.user.findUniqueOrThrow({ where: { id } });
      await tx.invitation.updateMany({
        where: {
          businessId: c.businessId,
          invitedEmail: removedUser.email.toLowerCase(),
          acceptedAt: null,
        },
        data: { expiresAt: new Date(0) },
      });
      await tx.membership.delete({
        where: { businessId_userId: { businessId: c.businessId, userId: id } },
      });
      await tx.workspaceAudit.create({
        data: {
          businessId: c.businessId,
          actorId: c.user.id,
          action: "MEMBER_REMOVED",
          target: id,
        },
      });
    });
    return ok({ removed: true });
  } catch (e) {
    return fail(e);
  }
}

async function handlePATCH(req: Request, { params }: Ctx) {
  try {
    requireSameOrigin(req);
    const c = await requireWorkspace();
    requireRegularUser(c.user);
    requireOwner(c);
    const { id } = await params;
    const { role, customRoleId } = z
      .object({
        role: z.enum(["ADMIN", "MANAGER", "STAFF"]),
        customRoleId: z.string().min(1).max(100).nullable().optional(),
      })
      .refine((x) => !x.customRoleId || x.role === "STAFF", "Custom roles use the staff baseline")
      .parse(await jsonBody(req));
    await c.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Business" WHERE id=${c.businessId} FOR UPDATE`;
      if (
        customRoleId &&
        !(await tx.workspaceCustomRole.findFirst({
          where: { id: customRoleId, businessId: c.businessId },
        }))
      )
        throw new ApiError(404, "NOT_FOUND", "Custom role not found");
      const result = await tx.membership.updateMany({
        where: { businessId: c.businessId, userId: id, role: { not: "OWNER" } },
        data: { role, customRoleId: customRoleId ?? null },
      });
      if (!result.count) throw new ApiError(404, "NOT_FOUND", "Member not found");
      await tx.workspaceAudit.create({
        data: {
          businessId: c.businessId,
          actorId: c.user.id,
          action: "MEMBER_ROLE_CHANGED",
          target: id + ":" + (customRoleId ?? role),
        },
      });
    });
    return ok({ role, customRoleId: customRoleId ?? null });
  } catch (e) {
    return fail(e);
  }
}

export const DELETE = withApiMetrics("/api/v1/team/members/[id]", "DELETE", handleDELETE);
export const PATCH = withApiMetrics("/api/v1/team/members/[id]", "PATCH", handlePATCH);
