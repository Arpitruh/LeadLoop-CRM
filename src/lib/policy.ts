import { hasCapability, type WorkspaceRole } from "@/lib/permissions";
// Pure, testable authorization predicates. All DB callers must still scope by businessId.
export type PolicyContext = { businessId: string; role: WorkspaceRole; userId: string };
export type PolicyLead = {
  businessId: string;
  assignedToId: string | null;
  deletedAt: Date | null;
};
export function canAccessLead(c: PolicyContext, lead: PolicyLead) {
  return (
    lead.businessId === c.businessId &&
    lead.deletedAt === null &&
    (hasCapability(c.role, "readAll") || lead.assignedToId === c.userId)
  );
}
export function visibleLeadWhere(c: PolicyContext) {
  return {
    businessId: c.businessId,
    deletedAt: null,
    ...(!hasCapability(c.role, "readAll") ? { assignedToId: c.userId } : {}),
  };
}
