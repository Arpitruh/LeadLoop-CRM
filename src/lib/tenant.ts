import { cache } from "react";
import { bindMetricWorkspace } from "@/lib/metric-context";
import { hasCapability, resolveRole, type Capability, type WorkspaceRole } from "@/lib/permissions";
import { cookies, headers } from "next/headers";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { tenantDb, type TenantDb } from "@/lib/tenant-db";
import { ApiError } from "@/lib/http";
import type { Membership, Lead } from "@/generated/prisma/client";
import { DEMO_COOKIE, getDemoUser, isDemoUser, demoBusinessId } from "@/lib/demo";
import { limited } from "@/lib/rate-limit";
import { canAccessLead as checkLead } from "@/lib/policy";

export const getCurrentUser = cache(async function getCurrentUser() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    const demo = await getDemoUser((await cookies()).get(DEMO_COOKIE)?.value);
    if (demo) {
      if (limited(`demo-requests:${demo.id}`, 180, 60_000))
        throw new ApiError(429, "RATE_LIMITED", "Demo request limit reached; try again shortly.");
      return demo;
    }
    throw new ApiError(401, "UNAUTHENTICATED", "Sign in to continue");
  }
  if (isDemoUser(session.user.id))
    throw new ApiError(401, "UNAUTHENTICATED", "Use Try Demo to continue");
  if (!session.user.emailVerified)
    throw new ApiError(403, "UNVERIFIED", "Verify your email before continuing");
  return session.user;
});
export type Workspace = {
  user: Awaited<ReturnType<typeof getCurrentUser>>;
  membership: Membership;
  businessId: string;
  role: WorkspaceRole;
  db: TenantDb;
};
// Request-local React memoization: no session, membership or role is cached across requests.
export const getWorkspaceMemberships = cache(async (userId: string) =>
  prisma.membership.findMany({
    where: { userId, ...(isDemoUser(userId) ? { businessId: demoBusinessId(userId) } : {}) },
    include: {
      business: { select: { name: true } },
      customRole: { select: { name: true, capabilities: true } },
    },
    orderBy: { createdAt: "asc" },
  }),
);
export async function requireWorkspace(): Promise<Workspace> {
  const user = await getCurrentUser();
  const memberships = await getWorkspaceMemberships(user.id);
  if (!memberships.length)
    throw new ApiError(403, "NO_WORKSPACE", "Create or join a workspace first");
  const selected = (await cookies()).get("ll_workspace")?.value;
  const membership = memberships.find((m) => m.businessId === selected) ?? memberships[0];
  bindMetricWorkspace(membership.businessId);
  return {
    user,
    membership,
    businessId: membership.businessId,
    role: resolveRole(membership),
    db: tenantDb(membership.businessId),
  };
}
export function requireCapability(context: Workspace, capability: Capability) {
  if (!hasCapability(context.role, capability))
    throw new ApiError(403, "FORBIDDEN", "Insufficient workspace permissions");
}
export function requireOwner(context: Workspace) {
  if (context.role !== "OWNER")
    throw new ApiError(403, "FORBIDDEN", "Only workspace owners can do that");
}
export function canAccessLead(
  context: Workspace,
  lead: Pick<Lead, "assignedToId" | "businessId" | "deletedAt">,
) {
  return checkLead(
    { businessId: context.businessId, userId: context.user.id, role: context.role },
    lead,
  );
}
export function assertLeadAccess(
  context: Workspace,
  lead: Pick<Lead, "assignedToId" | "businessId" | "deletedAt"> | null,
) {
  if (!lead || !canAccessLead(context, lead))
    throw new ApiError(404, "NOT_FOUND", "Lead not found");
}
export async function assertAssignee(context: Workspace, userId: string) {
  const member = await context.db.membership.findUnique({
    where: { businessId_userId: { businessId: context.businessId, userId } },
  });
  if (!member)
    throw new ApiError(400, "INVALID_ASSIGNEE", "Assignee is not part of your workspace");
}
export function leadFilter(context: Workspace) {
  return {
    businessId: context.businessId,
    deletedAt: null,
    ...(!hasCapability(context.role, "readAll") ? { assignedToId: context.user.id } : {}),
  };
}
