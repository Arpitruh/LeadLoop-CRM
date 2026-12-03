import { describe, it, expect } from "vitest";
import { DEMO_COUNTS, demoFixtures } from "@/lib/demo-fixtures";
describe("deterministic demo data", () => {
  it("matches the requested counts and links all records", () => {
    const data = demoFixtures();
    expect(data.companies).toHaveLength(50);
    expect(data.contacts).toHaveLength(200);
    expect(data.leads).toHaveLength(150);
    expect(new Set(data.contacts.map((c) => c.email)).size).toBe(200);
    expect(data.contacts.every((c) => data.companies[c.companyIndex])).toBe(true);
    expect(data.leads.every((l) => data.contacts[l.contactIndex])).toBe(true);
    expect(DEMO_COUNTS.events + DEMO_COUNTS.tasks + DEMO_COUNTS.notes).toBeGreaterThan(300);
    expect(DEMO_COUNTS.payments).toBe(20);
  });
  it("reproduces the same fixture and distributes across pipeline stages", () => {
    expect(demoFixtures()).toEqual(demoFixtures());
    expect(demoFixtures(1)).not.toEqual(demoFixtures(2));
    for (const [s, count] of Object.entries({
      NEW: 45,
      CONTACTED: 35,
      QUOTE_SENT: 30,
      WON: 25,
      LOST: 15,
    }))
      expect(demoFixtures().leads.filter((l) => l.stage === s)).toHaveLength(count);
  });
});
