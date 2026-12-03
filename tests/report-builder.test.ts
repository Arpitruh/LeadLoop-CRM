import { describe, it, expect } from "vitest";
import {
  buildReport,
  defaultReportFilters,
  reportBounds,
  reportCsv,
  reportFilters,
  type ReportAggregate,
  type ReportFilters,
} from "@/lib/report-builder";
import { parseCsv } from "@/lib/csv";
const filters: ReportFilters = {
  from: "2026-01-01",
  to: "2026-03-31",
  dateBasis: "created",
  groupBy: "source",
};
function row(
  section: ReportAggregate["section"],
  key: string | null,
  stage: ReportAggregate["stage"],
  currencyCode: string,
  count: number,
  valuedCount: number,
  valueMinor: number,
): ReportAggregate {
  return { section, key, stage, currencyCode, count, valuedCount, valueMinor };
}
describe("custom reports", () => {
  it("validates bounded inclusive dates and strict supported filters", () => {
    expect(reportFilters.safeParse(filters).success).toBe(true);
    for (const invalid of [
      { ...filters, from: "2026-02-30" },
      { ...filters, to: "2025-12-31" },
      { ...filters, to: "2027-01-02" },
      { ...filters, groupBy: "title" },
      { ...filters, stage: "SQL" },
      { ...filters, currency: "inr" },
      { ...filters, unknown: "value" },
    ])
      expect(reportFilters.safeParse(invalid).success).toBe(false);
    expect(reportFilters.parse({ ...filters, assignee: "", pipelineId: "" }).assignee).toBe("");
  });
  it("converts inclusive dates in the workspace timezone, including DST", () => {
    const b = reportBounds("2026-01-01", "2026-01-01", "Asia/Kolkata");
    expect(b.start.toISOString()).toBe("2025-12-31T18:30:00.000Z");
    expect(b.end.toISOString()).toBe("2026-01-01T18:30:00.000Z");
    const dst = reportBounds("2026-11-01", "2026-11-01", "America/New_York");
    expect(dst.end.getTime() - dst.start.getTime()).toBe(25 * 3600000);
    expect(defaultReportFilters("Asia/Kolkata", new Date("2025-12-31T19:00:00Z")).to).toBe(
      "2026-01-01",
    );
  });
  it("computes exact stage counts, completed win rate and currency-safe value summaries", () => {
    const facts = [
      row("overall", null, "NEW", "INR", 2, 1, 1000),
      row("overall", null, "QUOTE_SENT", "INR", 1, 1, 2000),
      row("overall", null, "WON", "USD", 1, 1, 4000),
      row("overall", null, "LOST", "USD", 2, 2, 5000),
      row("group", "CALL", "NEW", "INR", 2, 1, 1000),
      row("group", "CALL", "WON", "USD", 1, 1, 4000),
      row("month", "2026-01", "NEW", "INR", 2, 1, 1000),
    ];
    const result = buildReport(facts, filters, "Asia/Kolkata", (k) => k ?? "Unassigned");
    expect(result.summary).toMatchObject({
      leads: 6,
      open: 3,
      won: 1,
      lost: 2,
      winRate: 33,
      money: [
        { currencyCode: "INR", openMinor: 3000, weightedMinor: 1500, unvaluedOpen: 1, wonMinor: 0 },
        { currencyCode: "USD", openMinor: 0, weightedMinor: 0, wonMinor: 4000 },
      ],
    });
    expect(result.funnel.map((f) => f.count)).toEqual([2, 0, 1, 1, 2]);
    expect(result.months.map((m) => m.leads)).toEqual([2, 0, 0]);
    expect(result.groups[0].winRate).toBe(100);
  });
  it("leaves no-data rates undefined and output groups deterministic", () => {
    const result = buildReport([], filters, "UTC", () => "?");
    expect(result.summary.winRate).toBeNull();
    expect(result.summary.leads).toBe(0);
    expect(result.months).toHaveLength(3);
  });
  it("does not repeat counts across currencies in CSV and escapes formula-like labels", () => {
    const data = buildReport(
      [row("group", "x", "NEW", "USD", 2, 2, 3000), row("group", "x", "WON", "INR", 1, 1, 5000)],
      filters,
      "UTC",
      () => '=HYPERLINK("bad")',
    );
    const [header, total, ...currencyRows] = parseCsv(reportCsv(data));
    expect(total[header.indexOf("Leads")]).toBe("3");
    expect(total[header.indexOf("Group")]).toMatch(/^'=/);
    expect(currencyRows).toHaveLength(2);
    expect(currencyRows.every((r) => r[header.indexOf("Leads")] === "")).toBe(true);
  });
});
