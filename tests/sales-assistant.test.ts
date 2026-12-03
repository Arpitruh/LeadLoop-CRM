import { describe, it, expect } from "vitest";
import {
  assessLead,
  forecastPipeline,
  followUpDraft,
  summarizeConversation,
} from "@/lib/sales-assistant";

const now = new Date("2026-11-29T10:00:00Z");
const lead = {
  stage: "QUOTE_SENT" as const,
  valueMinor: 100000,
  updatedAt: now,
  contact: { doNotContact: false, consentAt: now },
  hasOverdueTask: false,
  openTasks: 1,
  lastInboundAt: now,
};
describe("sales assistant heuristics", () => {
  it("explains every score and clamps the result", () => {
    const result = assessLead(lead, now);
    expect(result.score).toBe(100);
    expect(result.factors.reduce((s, f) => s + f.points, 0)).toBe(100);
    expect(result.action).toContain("recent reply");
    const overdue = assessLead({ ...lead, hasOverdueTask: true }, now);
    expect(overdue.score).toBe(90);
    expect(overdue.action).toContain("overdue");
  });
  it("does not recommend outreach when consent is missing or revoked or lead is closed", () => {
    for (const blocked of [
      { ...lead, contact: { doNotContact: true, consentAt: now } },
      { ...lead, contact: { doNotContact: false, consentAt: null } },
      { ...lead, stage: "WON" as const },
      { ...lead, stage: "LOST" as const },
    ]) {
      const result = assessLead(blocked, now);
      expect(result.canContact).toBe(false);
      expect(followUpDraft(blocked.stage, result)).toBeNull();
    }
    expect(assessLead({ ...lead, stage: "WON" }, now).score).toBeNull();
  });
  it("treats old or future inbound timestamps as non-recent", () => {
    const old = new Date(now.getTime() - 8 * 86400000);
    const result = assessLead({ ...lead, updatedAt: old, lastInboundAt: old, openTasks: 0 }, now);
    expect(result.recentInbound).toBe(false);
    expect(result.stale).toBe(true);
    expect(result.score).toBe(65);
    expect(
      assessLead({ ...lead, lastInboundAt: new Date(now.getTime() + 1000) }, now).recentInbound,
    ).toBe(false);
    expect(followUpDraft("QUOTE_SENT", result)).toContain("proposal");
  });
  it("keeps currencies separate, excludes lost deals and reports unknown values", () => {
    const groups = [
      {
        stage: "NEW",
        currencyCode: "INR",
        _count: { _all: 2, valueMinor: 1 },
        _sum: { valueMinor: 1000 },
      },
      {
        stage: "QUOTE_SENT",
        currencyCode: "INR",
        _count: { _all: 1, valueMinor: 1 },
        _sum: { valueMinor: 2000 },
      },
      {
        stage: "WON",
        currencyCode: "INR",
        _count: { _all: 1, valueMinor: 1 },
        _sum: { valueMinor: 5000 },
      },
      {
        stage: "LOST",
        currencyCode: "INR",
        _count: { _all: 1, valueMinor: 1 },
        _sum: { valueMinor: 9000 },
      },
      {
        stage: "CONTACTED",
        currencyCode: "USD",
        _count: { _all: 1, valueMinor: 1 },
        _sum: { valueMinor: 1000 },
      },
    ] as const;
    expect(forecastPipeline([...groups])).toEqual([
      {
        currencyCode: "INR",
        openCount: 3,
        unvaluedCount: 1,
        openMinor: 3000,
        weightedMinor: 1500,
        wonMinor: 5000,
      },
      {
        currencyCode: "USD",
        openCount: 1,
        unvaluedCount: 0,
        openMinor: 1000,
        weightedMinor: 400,
        wonMinor: 0,
      },
    ]);
    expect(forecastPipeline([])).toEqual([]);
  });
  it("summarizes real counts and truncates content without inventing sentiment", () => {
    const result = summarizeConversation([
      {
        channel: "EMAIL",
        direction: "INBOUND",
        status: "RECEIVED",
        createdAt: now,
        subject: null,
        body: "a".repeat(1000),
      },
      {
        channel: "CALL",
        direction: "OUTBOUND",
        status: "LOGGED",
        createdAt: now,
        subject: "Meeting",
        body: "Discussed next steps",
      },
    ]);
    expect(result).toMatchObject({
      count: 2,
      inbound: 1,
      outbound: 1,
      channels: ["EMAIL", "CALL"],
    });
    expect(result.latest[0].excerpt).toHaveLength(240);
    expect(result.latest[1].excerpt).toBe("Meeting — Discussed next steps");
  });
});
