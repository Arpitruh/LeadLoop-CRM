import { z } from "zod";
import { stages, sources, localMidnightUtc } from "@/lib/validation";
import { stageWeights } from "@/lib/sales-assistant";
import { encodeCsv } from "@/lib/csv";
export const reportFilters = z
  .object({
    from: z.iso.date(),
    to: z.iso.date(),
    dateBasis: z.enum(["created", "closed"]).default("created"),
    groupBy: z.enum(["source", "assignee", "pipeline", "month", "stage"]).default("source"),
    source: z.enum(sources).optional(),
    stage: z.enum(stages).optional(),
    pipelineId: z.string().max(100).optional(),
    assignee: z.string().max(200).optional(),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    const days = (Date.parse(v.to) - Date.parse(v.from)) / 86400000;
    if (v.from < "1900-01-01" || v.to > "9998-12-31" || days < 0 || days > 365)
      ctx.addIssue({
        code: "custom",
        message: "Choose a date range of up to 366 calendar days",
        path: ["to"],
      });
  });
export type ReportFilters = z.infer<typeof reportFilters>;
export function reportBounds(from: string, to: string, timezone: string) {
  const [y, m, d] = from.split("-").map(Number),
    [ey, em, ed] = to.split("-").map(Number);
  const next = new Date(Date.UTC(ey, em - 1, ed + 1));
  return {
    start: localMidnightUtc(y, m, d, timezone),
    end: localMidnightUtc(
      next.getUTCFullYear(),
      next.getUTCMonth() + 1,
      next.getUTCDate(),
      timezone,
    ),
  };
}
export function defaultReportFilters(timezone: string, now = new Date()): ReportFilters {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  const to = parts.year + "-" + parts.month + "-" + parts.day;
  const from = new Date(Date.parse(to) - 89 * 86400000).toISOString().slice(0, 10);
  return { from, to, dateBasis: "created", groupBy: "source" };
}
type Stage = keyof typeof stageWeights;
export type ReportAggregate = {
  section: "overall" | "group" | "month";
  key: string | null;
  stage: Stage;
  currencyCode: string;
  count: number;
  valuedCount: number;
  valueMinor: number;
};
export type MoneyMetrics = {
  currencyCode: string;
  openMinor: number;
  weightedMinor: number;
  wonMinor: number;
  unvaluedOpen: number;
  unvaluedWon: number;
};
export type ReportMetric = {
  key: string | null;
  label: string;
  leads: number;
  open: number;
  won: number;
  lost: number;
  winRate: number | null;
  money: MoneyMetrics[];
};
function aggregate(rows: ReportAggregate[], key: string | null, label: string): ReportMetric {
  let leads = 0,
    won = 0,
    lost = 0;
  const currencies = new Map<string, MoneyMetrics>();
  for (const r of rows) {
    leads += r.count;
    if (r.stage === "WON") won += r.count;
    if (r.stage === "LOST") lost += r.count;
    const m = currencies.get(r.currencyCode) ?? {
      currencyCode: r.currencyCode,
      openMinor: 0,
      weightedMinor: 0,
      wonMinor: 0,
      unvaluedOpen: 0,
      unvaluedWon: 0,
    };
    if (r.stage === "WON") {
      m.wonMinor += r.valueMinor;
      m.unvaluedWon += r.count - r.valuedCount;
    } else if (r.stage !== "LOST") {
      m.openMinor += r.valueMinor;
      m.weightedMinor += (r.valueMinor * stageWeights[r.stage]) / 100;
      m.unvaluedOpen += r.count - r.valuedCount;
    }
    currencies.set(r.currencyCode, m);
  }
  return {
    key,
    label,
    leads,
    open: leads - won - lost,
    won,
    lost,
    winRate: won + lost ? Math.round((100 * won) / (won + lost)) : null,
    money: [...currencies.values()]
      .sort((a, b) => a.currencyCode.localeCompare(b.currencyCode))
      .map((m) => ({ ...m, weightedMinor: Math.round(m.weightedMinor) })),
  };
}
function grouped(rows: ReportAggregate[], section: ReportAggregate["section"]) {
  const groups = new Map<string | null, ReportAggregate[]>();
  for (const r of rows)
    if (r.section === section) {
      const current = groups.get(r.key) ?? [];
      current.push(r);
      groups.set(r.key, current);
    }
  return groups;
}
export function buildReport(
  rows: ReportAggregate[],
  filters: ReportFilters,
  timezone: string,
  label: (key: string | null) => string,
) {
  const overall = rows.filter((r) => r.section === "overall");
  const summary = aggregate(overall, null, "Total");
  const funnel = stages.map((stage) => ({
    stage,
    count: overall.filter((r) => r.stage === stage).reduce((s, r) => s + r.count, 0),
  }));
  const groups = [...grouped(rows, "group")]
    .map(([key, group]) => aggregate(group, key, label(key)))
    .sort((a, b) =>
      filters.groupBy === "month"
        ? a.label.localeCompare(b.label)
        : b.leads - a.leads || a.label.localeCompare(b.label),
    );
  const monthly = grouped(rows, "month"),
    months: ReportMetric[] = [];
  const first = new Date(filters.from.slice(0, 7) + "-01T00:00:00Z"),
    last = filters.to.slice(0, 7);
  for (
    let cursor = first;
    cursor.toISOString().slice(0, 7) <= last;
    cursor = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1))
  ) {
    const month = cursor.toISOString().slice(0, 7);
    months.push(aggregate(monthly.get(month) ?? [], month, month));
  }
  return { filters, timezone, summary, funnel, groups, months };
}
export type BuiltReport = ReturnType<typeof buildReport>;
export function reportCsv(report: BuiltReport) {
  const rows: unknown[][] = [
    [
      "From (inclusive)",
      "To (inclusive)",
      "Timezone",
      "Date basis",
      "Grouping",
      "Row type",
      "Group",
      "Group ID",
      "Leads",
      "Open",
      "Won",
      "Lost",
      "Completed win rate (%)",
      "Currency",
      "Open value (minor units)",
      "Weighted open value (minor units)",
      "Won value (minor units)",
      "Open missing values",
      "Won missing values",
      "Source filter",
      "Stage filter",
      "Pipeline filter",
      "Assignee filter",
      "Currency filter",
    ],
  ];
  const f = report.filters;
  const prefix = [f.from, f.to, report.timezone, f.dateBasis, f.groupBy];
  const suffix = [
    f.source ?? "All",
    f.stage ?? "All",
    f.pipelineId === undefined ? "All" : f.pipelineId || "Standard sales",
    f.assignee === undefined ? "All" : f.assignee || "Unassigned",
    f.currency ?? "All",
  ];
  for (const g of report.groups) {
    // Counts appear once per group, never duplicated by currency.
    rows.push([
      ...prefix,
      "Group totals",
      g.label,
      g.key,
      g.leads,
      g.open,
      g.won,
      g.lost,
      g.winRate,
      null,
      null,
      null,
      null,
      null,
      null,
      ...suffix,
    ]);
    for (const m of g.money)
      rows.push([
        ...prefix,
        "Currency values",
        g.label,
        g.key,
        null,
        null,
        null,
        null,
        null,
        m.currencyCode,
        m.openMinor,
        m.weightedMinor,
        m.wonMinor,
        m.unvaluedOpen,
        m.unvaluedWon,
        ...suffix,
      ]);
  }
  return encodeCsv(rows);
}
