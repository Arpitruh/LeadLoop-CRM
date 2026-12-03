import type { Prisma } from "@/generated/prisma/client";
import { ApiError } from "@/lib/http";
export function leadQuota(plan: string) {
  const raw = plan === "PRO" ? process.env.PRO_LEAD_LIMIT : process.env.FREE_LEAD_LIMIT;
  const limit = Number(raw);
  return raw && Number.isSafeInteger(limit) && limit > 0 ? limit : null;
}
export async function assertLeadQuota(tx: Prisma.TransactionClient, businessId: string) {
  const sub = await tx.workspaceSubscription.findUnique({
    where: { businessId },
    select: { plan: true, state: true },
  });
  const plan = sub && ["ACTIVE", "TRIALING"].includes(sub.state) ? sub.plan : "FREE",
    quota = leadQuota(plan);
  if (quota === null) return;
  const count = await tx.lead.count({ where: { businessId, deletedAt: null } });
  if (count >= quota) throw new ApiError(403, "PLAN_LIMIT", "Workspace lead quota reached");
}
