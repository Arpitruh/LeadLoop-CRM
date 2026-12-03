import { requirePageWorkspace } from "@/lib/page-workspace";
import { visibleLeadWhere } from "@/lib/lead-service";
import { Heading, formatMoney, stageName, sourceName } from "@/components/ui";
import AdvancedReports from "@/components/advanced-reports";
import ReportsCharts from "@/components/reports-charts";
import CustomReportBuilder from "@/components/custom-report-builder";
import { hasCapability } from "@/lib/permissions";
import { isDemoUser } from "@/lib/demo";
import { defaultReportFilters } from "@/lib/report-builder";
import { stages, sources } from "@/lib/validation";
export default async function ReportsPage() {
  const c = await requirePageWorkspace();
  const where = visibleLeadWhere(c.businessId, c.user.id, c.role);
  const [stageCounts, sourceCounts, business, wonValues, losses, pipelines, members, currencyRows] =
    await Promise.all([
      c.db.lead.groupBy({ by: ["stage"], where, _count: { _all: true } }),
      c.db.lead.groupBy({ by: ["source"], where, _count: { _all: true } }),
      c.db.business.findUniqueOrThrow({ where: { id: c.businessId } }),
      c.db.lead.groupBy({
        by: ["currencyCode"],
        where: { ...where, stage: "WON" },
        _sum: { valueMinor: true },
      }),
      c.db.lead.groupBy({
        by: ["lostReason"],
        where: { ...where, stage: "LOST" },
        _count: { _all: true },
      }),
      c.db.pipeline.findMany({
        where: { businessId: c.businessId },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
      hasCapability(c.role, "readAll")
        ? c.db.membership.findMany({
            where: { businessId: c.businessId },
            select: { userId: true, user: { select: { name: true } } },
          })
        : Promise.resolve([]),
      c.db.lead.groupBy({ by: ["currencyCode"], where }),
    ]);
  const counts = Object.fromEntries(stageCounts.map((s) => [s.stage, s._count._all]));
  const won = counts.WON || 0,
    lost = counts.LOST || 0;
  const conversion = won + lost ? Math.round((won / (won + lost)) * 100) : 0;
  return (
    <>
      <Heading
        title="Insights & reports"
        subtitle="Understand the pipeline and make every next move count."
      />
      <CustomReportBuilder
        initial={defaultReportFilters(business.timezone)}
        pipelines={pipelines}
        members={members.map((m) => ({ id: m.userId, name: m.user.name }))}
        currencies={[
          ...new Set([business.currencyCode, ...currencyRows.map((r) => r.currencyCode)]),
        ].sort()}
        timezone={business.timezone}
        readAll={hasCapability(c.role, "readAll")}
        canExport={hasCapability(c.role, "importExport") && !isDemoUser(c.user.id)}
      />
      <h2 className="heading text-xl mt-6 mb-3">All-time overview</h2>
      <div className="grid md:grid-cols-3 gap-4 mb-5">
        <div className="card p-5">
          <p className="text-xs font-bold muted">Completed win rate</p>
          <p className="heading text-3xl mt-3">{conversion}%</p>
          <p className="text-xs muted mt-2">Won ÷ (Won + Lost), all-time</p>
        </div>
        <div className="card p-5">
          <p className="text-xs font-bold muted">Closed-won revenue</p>
          <p className="heading text-3xl mt-3">
            {wonValues.length
              ? wonValues.map((v) => (
                  <span className="block break-all" key={v.currencyCode}>
                    {formatMoney(v._sum.valueMinor, v.currencyCode)}{" "}
                    <span className="text-xs muted">{v.currencyCode}</span>
                  </span>
                ))
              : formatMoney(0, business.currencyCode)}
          </p>
          <p className="text-xs muted mt-2">Won value, all-time</p>
        </div>
        <div className="card p-5">
          <p className="text-xs font-bold muted">Closed opportunities</p>
          <p className="heading text-3xl mt-3">{won + lost}</p>
          <p className="text-xs muted mt-2">
            {won} won · {lost} lost
          </p>
        </div>
      </div>
      <ReportsCharts
        stages={stages.map((s) => ({ name: stageName[s], count: counts[s] || 0 }))}
        sources={sources
          .map((s) => ({
            name: sourceName[s],
            count: sourceCounts.find((x) => x.source === s)?._count._all || 0,
          }))
          .filter((x) => x.count > 0)}
      />
      <section className="card p-6 mt-5">
        <h2 className="heading text-lg mb-4">Lost opportunities — reasons</h2>
        {losses.length ? (
          <div className="space-y-3">
            {losses.map((l, i) => (
              <div
                className="flex justify-between gap-3 text-sm border-b border-slate-100 pb-3"
                key={i}
              >
                <span>{l.lostReason || "Not recorded"}</span>
                <strong>{l._count._all}</strong>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm muted">No closed-lost leads yet.</p>
        )}
        <p className="text-[11px] muted mt-5">
          All metrics use the current workspace and current user&apos;s visible leads. Counts
          exclude archived leads.
        </p>
      </section>
      <AdvancedReports where={where} businessId={c.businessId} />
    </>
  );
}
