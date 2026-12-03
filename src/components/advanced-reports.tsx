import ScrollRegion from "@/components/scroll-region";
import { tenantDb } from "@/lib/tenant-db";
import type { Prisma } from "@/generated/prisma/client";
import { formatMoney, sourceName } from "@/components/ui";
import { forecastPipeline } from "@/lib/sales-assistant";

type Row = {
  stage: string;
  currencyCode: string;
  _count: { _all: number };
  _sum: { valueMinor: number | null };
};
function totals(rows: Row[]) {
  const won = rows.filter((r) => r.stage === "WON"),
    lost = rows.filter((r) => r.stage === "LOST");
  const wonCount = won.reduce((n, r) => n + r._count._all, 0),
    lostCount = lost.reduce((n, r) => n + r._count._all, 0);
  return {
    leads: rows.reduce((n, r) => n + r._count._all, 0),
    won: wonCount,
    rate: wonCount + lostCount ? Math.round((wonCount / (wonCount + lostCount)) * 100) : null,
    wonValues: won.map((r) => ({
      currencyCode: r.currencyCode,
      valueMinor: r._sum.valueMinor ?? 0,
    })),
  };
}
function Values({ values }: { values: { currencyCode: string; valueMinor: number }[] }) {
  return values.length ? (
    <>
      {values.map((v) => (
        <div className="whitespace-nowrap" key={v.currencyCode}>
          {formatMoney(v.valueMinor, v.currencyCode)}{" "}
          <span className="text-xs muted">{v.currencyCode}</span>
        </div>
      ))}
    </>
  ) : (
    <>—</>
  );
}
export default async function AdvancedReports({
  where,
  businessId,
}: {
  where: Prisma.LeadWhereInput;
  businessId: string;
}) {
  const prisma = tenantDb(businessId);
  const now = new Date(),
    week = new Date(now.getTime() - 7 * 86400000),
    month = new Date(now.getTime() - 30 * 86400000);
  const [sources, owners, stages, old, stalled, finished, members] = await Promise.all([
    prisma.lead.groupBy({
      by: ["source", "stage", "currencyCode"],
      where,
      _count: { _all: true },
      _sum: { valueMinor: true },
    }),
    prisma.lead.groupBy({
      by: ["assignedToId", "stage", "currencyCode"],
      where,
      _count: { _all: true },
      _sum: { valueMinor: true },
    }),
    prisma.lead.groupBy({
      by: ["stage", "currencyCode"],
      where,
      _sum: { valueMinor: true },
      _count: { _all: true, valueMinor: true },
    }),
    prisma.lead.count({
      where: { ...where, stage: { notIn: ["WON", "LOST"] }, createdAt: { lt: month } },
    }),
    prisma.lead.count({
      where: { ...where, stage: { notIn: ["WON", "LOST"] }, updatedAt: { lt: week } },
    }),
    prisma.lead.findMany({
      where: { ...where, closedAt: { not: null }, stage: { in: ["WON", "LOST"] } },
      select: { createdAt: true, closedAt: true },
      take: 10000,
      orderBy: { closedAt: "desc" },
    }),
    prisma.membership.findMany({
      where: { businessId },
      include: { user: { select: { name: true } } },
    }),
  ]);
  const forecast = forecastPipeline(stages);
  const duration = finished.length
    ? finished.reduce(
        (sum, x) => sum + Math.max(0, (x.closedAt!.getTime() - x.createdAt.getTime()) / 86400000),
        0,
      ) / finished.length
    : null;
  return (
    <div className="space-y-5 mt-5">
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="card p-5 min-w-0">
          <p className="muted text-xs">Weighted open pipeline</p>
          <div className="heading text-xl mt-2">
            <Values
              values={forecast.map((f) => ({
                currencyCode: f.currencyCode,
                valueMinor: f.weightedMinor,
              }))}
            />
          </div>
          <p className="muted text-xs mt-2">
            Illustrative 20% / 40% / 65% stage weights; per currency.
          </p>
        </div>
        {[
          ["Older than 30 days", old, "Open opportunities"],
          ["Inactive for 7 days", stalled, "Lead unchanged for at least a week"],
          [
            "Average sales cycle",
            duration === null ? "—" : duration.toFixed(1) + " days",
            "Up to 10,000 most recent closed deals",
          ],
        ].map(([label, v, sub]) => (
          <div className="card p-5" key={label}>
            <p className="muted text-xs">{label}</p>
            <p className="heading text-xl mt-2">{v}</p>
            <p className="muted text-xs mt-2">{sub}</p>
          </div>
        ))}
      </div>
      <section className="card p-5">
        <h2 className="heading text-lg mb-4">Source performance</h2>
        <ScrollRegion label="Source performance">
          <table className="table">
            <thead>
              <tr>
                <th>Source</th>
                <th>Leads</th>
                <th>Won</th>
                <th>Win rate</th>
                <th>Won value</th>
              </tr>
            </thead>
            <tbody>
              {[...new Set(sources.map((s) => s.source))].map((source) => {
                const g = totals(sources.filter((s) => s.source === source));
                return (
                  <tr key={source}>
                    <td>{sourceName[source]}</td>
                    <td>{g.leads}</td>
                    <td>{g.won}</td>
                    <td>{g.rate === null ? "—" : g.rate + "%"}</td>
                    <td>
                      <Values values={g.wonValues} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </ScrollRegion>
      </section>
      <section className="card p-5">
        <h2 className="heading text-lg mb-4">Team performance</h2>
        <ScrollRegion label="Team performance">
          <table className="table">
            <thead>
              <tr>
                <th>Teammate</th>
                <th>Leads</th>
                <th>Won</th>
                <th>Won value</th>
              </tr>
            </thead>
            <tbody>
              {[...new Set(owners.map((o) => o.assignedToId))].map((id) => {
                const g = totals(owners.filter((o) => o.assignedToId === id));
                return (
                  <tr key={id ?? "unassigned"}>
                    <td>
                      {id
                        ? (members.find((m) => m.userId === id)?.user.name ?? "Former member")
                        : "Unassigned"}
                    </td>
                    <td>{g.leads}</td>
                    <td>{g.won}</td>
                    <td>
                      <Values values={g.wonValues} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </ScrollRegion>
        <p className="text-xs muted mt-3">Current assignments, scoped to accessible leads.</p>
      </section>
    </div>
  );
}
