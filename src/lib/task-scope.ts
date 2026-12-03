import { hasCapability } from "./permissions";
import { visibleLeadWhere, type PolicyContext } from "./policy";

export function visibleTaskWhere(context: PolicyContext, own = false) {
  return {
    businessId: context.businessId,
    lead: visibleLeadWhere(context),
    ...(own || !hasCapability(context.role, "readAll") ? { assignedToId: context.userId } : {}),
  };
}
