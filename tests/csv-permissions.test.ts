import { describe, it, expect } from "vitest";
import { parseCsv, encodeCsv } from "@/lib/csv";
import { hasCapability } from "@/lib/permissions";
describe("CSV", () => {
  it("handles quoted data and multiline cells", () =>
    expect(parseCsv('name,note\r\n"A, B","Line 1\nLine ""2"""')).toEqual([
      ["name", "note"],
      ["A, B", 'Line 1\nLine "2"'],
    ]));
  it("blocks formula injection and malformed CSV", () => {
    expect(encodeCsv([["=cmd", " +1", "safe"]])).toBe('"\'=cmd","\' +1","safe"');
    expect(() => parseCsv('a,b\n"unclosed')).toThrow();
  });
});
describe("role permissions", () => {
  it("separates administrative and sales privileges", () => {
    expect(hasCapability("OWNER", "manageBilling")).toBe(true);
    expect(hasCapability("ADMIN", "manageTeam")).toBe(false);
    expect(hasCapability("MANAGER", "assign")).toBe(true);
    expect(hasCapability("MANAGER", "configure")).toBe(false);
    expect(hasCapability("STAFF", "readAll")).toBe(false);
    expect(hasCapability("unexpected", "readAll")).toBe(false);
  });
});

import { resolveRole } from "@/lib/permissions";
import { canAccessLead, visibleLeadWhere } from "@/lib/policy";
describe("custom workspace roles", () => {
  it("uses validated capabilities without inheriting staff or owner-only permissions", () => {
    const role = resolveRole({
      role: "STAFF",
      customRole: {
        name: "Sales operations",
        capabilities: ["readAll", "importExport", "manageTeam", "manageBilling"],
      },
    });
    expect(hasCapability(role, "readAll")).toBe(true);
    expect(hasCapability(role, "importExport")).toBe(true);
    expect(hasCapability(role, "assign")).toBe(false);
    expect(hasCapability(role, "manageTeam")).toBe(false);
    expect(hasCapability(role, "manageBilling")).toBe(false);
    expect(visibleLeadWhere({ businessId: "a", userId: "u", role })).toEqual({
      businessId: "a",
      deletedAt: null,
    });
    expect(
      canAccessLead(
        { businessId: "a", userId: "u", role },
        { businessId: "b", assignedToId: "u", deletedAt: null },
      ),
    ).toBe(false);
  });
  it("fails closed for invalid dependent capabilities and preserves owner role", () => {
    expect(
      hasCapability(
        resolveRole({ role: "STAFF", customRole: { name: "Invalid", capabilities: ["archive"] } }),
        "archive",
      ),
    ).toBe(false);
    expect(resolveRole({ role: "OWNER", customRole: { name: "Invalid", capabilities: [] } })).toBe(
      "OWNER",
    );
  });
});
