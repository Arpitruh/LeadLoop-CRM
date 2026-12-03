import ScrollRegion from "@/components/scroll-region";
import { stageName } from "@/components/ui";
import type { BuiltReport, ReportMetric } from "@/lib/report-builder";
export const groupOptions = {
  source: "Lead source",
  assignee: "Team member",
  pipeline: "Pipeline",
  month: "Calendar month",
  stage: "Current stage",
};
function money(value: number, currency: string) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value / 100);
}
function ValueBreakdown({
  row,
  field,
}: {
  row: ReportMetric;
  field: "openMinor" | "weightedMinor" | "wonMinor";
}) {
  return row.money.length ? (
    <>
      {row.money.map((m) => (
        <div key={m.currencyCode} className="whitespace-nowrap">
          {money(m[field], m.currencyCode)}{" "}
          <span className="muted text-[10px]">{m.currencyCode}</span>
        </div>
      ))}
    </>
  ) : (
    <span>—</span>
  );
}
export default function CustomReportResult({ result }: { result: BuiltReport }) {
  const maxMonth = Math.max(1, ...result.months.map((m) => m.leads));
  return (
    <div className="space-y-5">
      <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs muted">
        Report period: {result.filters.from} – {result.filters.to} ·{" "}
        {result.filters.dateBasis === "created" ? "Created cohort" : "Closed cohort"} · grouped by{" "}
        {groupOptions[result.filters.groupBy]}. No archived or inaccessible leads.
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        {[
          ["Matching leads", result.summary.leads],
          ["Open pipeline", result.summary.open],
          ["Closed won / lost", result.summary.won + " / " + result.summary.lost],
          [
            "Completed win rate",
            result.summary.winRate === null ? "—" : result.summary.winRate + "%",
          ],
        ].map(([label, value]) => (
          <div key={label} className="border border-slate-200 rounded-xl p-3 min-w-0">
            <p className="muted text-xs">{label}</p>
            <p className="heading text-xl mt-1 break-words">{value}</p>
          </div>
        ))}
      </div>
      <div>
        <h3 className="heading text-lg">Revenue & forecast</h3>
        <p className="text-xs muted mt-1">
          Known deal amounts, not cash received. Weighted open value uses 20% / 40% / 65% stage
          weights, not a time-bound prediction. Closed win rate = Won ÷ (Won + Lost).
        </p>
        {result.summary.money.length === 0 && (
          <p className="text-sm muted mt-3">No deal values in this report.</p>
        )}
        {result.summary.money.map((m) => (
          <div key={m.currencyCode} className="border border-slate-200 rounded-xl p-3 mt-2 min-w-0">
            <p className="text-xs font-bold text-teal-700 mb-2">{m.currencyCode}</p>
            <div className="grid sm:grid-cols-3 gap-3">
              {[
                ["Open value", m.openMinor],
                ["Weighted open estimate", m.weightedMinor],
                ["Won value", m.wonMinor],
              ].map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <p className="text-xs muted">{label}</p>
                  <p className="heading text-lg break-all">
                    {money(Number(value), m.currencyCode)}
                  </p>
                </div>
              ))}
            </div>
            <p className="text-xs muted mt-2">
              {m.unvaluedOpen} open and {m.unvaluedWon} won leads missing value
            </p>
          </div>
        ))}
      </div>
      <div className="grid xl:grid-cols-2 gap-4">
        <section className="border border-slate-200 rounded-xl p-3 min-w-0">
          <h3 className="heading text-base">Sales funnel · current stages</h3>
          <p className="muted text-xs mt-1">
            Current distribution, not historical stage-to-stage conversion.
          </p>
          <div className="space-y-3 mt-4">
            {result.funnel.map((s) => (
              <div key={s.stage}>
                <div className="flex justify-between gap-2 text-xs">
                  <span>{stageName[s.stage]}</span>
                  <strong>{s.count}</strong>
                </div>
                <div className="h-3 rounded bg-slate-100 overflow-hidden mt-1">
                  <div
                    className={s.stage === "LOST" ? "h-full bg-rose-400" : "h-full bg-teal-600"}
                    style={{
                      width:
                        (result.summary.leads ? (100 * s.count) / result.summary.leads : 0) + "%",
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
        <section className="border border-slate-200 rounded-xl p-3 min-w-0">
          <h3 className="heading text-base">Monthly outcome trend</h3>
          <p className="muted text-xs mt-1">
            Current status of leads by{" "}
            {result.filters.dateBasis === "created" ? "creation" : "closure"} month.
          </p>
          <div className="flex gap-3 text-xs mt-2 flex-wrap">
            <span className="text-teal-700">■ Open</span>
            <span className="text-emerald-700">■ Won</span>
            <span className="text-rose-600">■ Lost</span>
          </div>
          <div className="space-y-2 mt-3">
            {result.months.map((m) => (
              <div className="flex gap-2 items-center" key={m.key}>
                <span className="text-[11px] muted shrink-0 w-14">{m.label}</span>
                <div
                  className="h-3 flex rounded overflow-hidden flex-1 bg-slate-100"
                  aria-label={
                    m.label + ": " + m.open + " open, " + m.won + " won, " + m.lost + " lost"
                  }
                >
                  <div className="bg-teal-600" style={{ width: (100 * m.open) / maxMonth + "%" }} />
                  <div
                    className="bg-emerald-400"
                    style={{ width: (100 * m.won) / maxMonth + "%" }}
                  />
                  <div className="bg-rose-400" style={{ width: (100 * m.lost) / maxMonth + "%" }} />
                </div>
                <strong className="text-xs w-8 text-right">{m.leads}</strong>
              </div>
            ))}
          </div>
        </section>
      </div>
      <div>
        <h3 className="heading text-lg">{groupOptions[result.filters.groupBy]} performance</h3>
        <p className="muted text-xs mt-1">
          Counts are group totals; value breakdowns preserve each currency. Team groups use current
          lead assignment, not the closing salesperson.
        </p>
        {result.groups.length === 0 ? (
          <p className="text-sm muted mt-3">No matching leads. Try another filter or period.</p>
        ) : (
          <ScrollRegion label="Report results" className="mt-3">
            <table className="table min-w-[760px]">
              <thead>
                <tr>
                  <th>Group</th>
                  <th>Leads</th>
                  <th>Open</th>
                  <th>Won</th>
                  <th>Lost</th>
                  <th>Win rate</th>
                  <th>Open value</th>
                  <th>Weighted</th>
                  <th>Won value</th>
                </tr>
              </thead>
              <tbody>
                {result.groups.map((g) => (
                  <tr key={g.key ?? "null-group"}>
                    <td className="font-bold max-w-48 break-words">{g.label}</td>
                    <td>{g.leads}</td>
                    <td>{g.open}</td>
                    <td>{g.won}</td>
                    <td>{g.lost}</td>
                    <td>{g.winRate === null ? "—" : g.winRate + "%"}</td>
                    <td>
                      <ValueBreakdown row={g} field="openMinor" />
                    </td>
                    <td>
                      <ValueBreakdown row={g} field="weightedMinor" />
                    </td>
                    <td>
                      <ValueBreakdown row={g} field="wonMinor" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollRegion>
        )}
      </div>
    </div>
  );
}
