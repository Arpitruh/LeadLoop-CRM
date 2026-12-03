export const roles = ["OWNER", "ADMIN", "MANAGER", "STAFF"] as const;
export type BuiltInRole = (typeof roles)[number];
export const delegatedCapabilities = [
  "readAll",
  "assign",
  "archive",
  "editContacts",
  "importExport",
  "configure",
  "manageAutomation",
  "manageRevenue",
] as const;
export type DelegatedCapability = (typeof delegatedCapabilities)[number];
export type Capability = DelegatedCapability | "manageTeam" | "manageBilling";
export type CustomRole = { name: string; capabilities: readonly DelegatedCapability[] };
export type WorkspaceRole = BuiltInRole | CustomRole;
const matrix: Record<BuiltInRole, readonly Capability[]> = {
  OWNER: [
    "manageTeam",
    "configure",
    "readAll",
    "assign",
    "archive",
    "editContacts",
    "importExport",
    "manageBilling",
    "manageAutomation",
    "manageRevenue",
  ],
  ADMIN: [
    "configure",
    "readAll",
    "assign",
    "archive",
    "editContacts",
    "importExport",
    "manageAutomation",
    "manageRevenue",
  ],
  MANAGER: ["readAll", "assign", "editContacts", "importExport", "manageRevenue"],
  STAFF: [],
};
export function resolveRole(membership: {
  role: BuiltInRole;
  customRole?: { name: string; capabilities: string[] } | null;
}): WorkspaceRole {
  if (membership.role !== "STAFF" || !membership.customRole) return membership.role;
  const { name, capabilities } = membership.customRole;
  const safe = delegatedCapabilities.filter((c) => capabilities.includes(c));
  return { name, capabilities: safe.includes("readAll") ? safe : [] };
}
export function roleLabel(role: WorkspaceRole): string {
  return typeof role === "string" ? role : role.name;
}
export function hasCapability(role: WorkspaceRole | string, capability: Capability): boolean {
  if (typeof role === "string")
    return Object.hasOwn(matrix, role) && matrix[role as BuiltInRole].includes(capability);
  // Owner-only privileges cannot be delegated, including by malformed persisted data.
  return (
    capability !== "manageTeam" &&
    capability !== "manageBilling" &&
    role.capabilities.includes("readAll") &&
    role.capabilities.includes(capability)
  );
}
