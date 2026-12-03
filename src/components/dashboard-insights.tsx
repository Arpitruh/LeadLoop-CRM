"use client";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatMoney, StagePill } from "./ui";
type FunnelRow = { stage: string; count: number };
type RevenueMonth = { month: string; value: number };
export default function DashboardInsights({
  funnel,
  revenue,
  currency,
  paid,
}: {
  funnel: FunnelRow[];
  revenue: RevenueMonth[];
  currency: string;
  paid: boolean;
}) {
  const total = funnel.reduce((s, row) => s + row.count, 0),
    max = Math.max(1, ...funnel.map((row) => row.count)),
    won = funnel.find((row) => row.stage === "WON")?.count ?? 0;
  const closed = won + (funnel.find((row) => row.stage === "LOST")?.count ?? 0);
  return (
    <div className="grid xl:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] gap-5 mt-5">
      <section className="card min-w-0 p-5">
        <div className="flex justify-between items-baseline gap-2">
          <div>
            <h2 className="heading text-lg">Pipeline funnel</h2>
            <p className="text-xs muted mt-1">Current distribution · {total} leads</p>
          </div>
          <span className="pill bg-emerald-50 text-emerald-700">
            {closed ? Math.round((won / closed) * 100) : 0}% win rate
          </span>
        </div>
        <div className="space-y-4 mt-5">
          {funnel.map((row, i) => (
            <div key={row.stage}>
              <div className="flex justify-between items-center">
                <StagePill stage={row.stage} />
                <strong>{row.count}</strong>
              </div>
              <div className="h-2 rounded-full bg-slate-100 mt-2 overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{
                    background: ["#4aa0c8", "#8e72d1", "#e1a63a", "#15a583", "#d97987"][i],
                    width: `${(row.count / max) * 100}%`,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>
      <section className="card min-w-0 p-5">
        <h2 className="heading text-lg">{paid ? "Collected revenue" : "Won opportunity value"}</h2>
        <p className="text-xs muted mt-1">Last six calendar months · {currency}</p>
        <p className="heading text-3xl mt-3">
          {formatMoney(revenue.reduce((a, r) => a + r.value, 0) * 100, currency)}
        </p>
        <div className="h-[260px] mt-3">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={revenue} margin={{ left: 0, right: 15, top: 15, bottom: 5 }}>
              <defs>
                <linearGradient id="revenue-fill" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="#16a394" stopOpacity={0.32} />
                  <stop offset="100%" stopColor="#16a394" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="var(--line)" vertical={false} strokeDasharray="4 4" />
              <XAxis
                dataKey="month"
                tick={{ fontSize: 11, fill: "var(--muted)" }}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: "var(--muted)" }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v) =>
                  new Intl.NumberFormat("en", { notation: "compact" }).format(v)
                }
              />
              <Tooltip
                contentStyle={{
                  background: "var(--surface)",
                  color: "var(--ink)",
                  borderColor: "var(--line)",
                  borderRadius: 8,
                }}
                formatter={(value) => formatMoney(Number(value) * 100, currency)}
              />
              <Area
                type="monotone"
                dataKey="value"
                name={paid ? "Collected" : "Won"}
                stroke="#179a8b"
                strokeWidth={2.5}
                fill="url(#revenue-fill)"
                animationDuration={450}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>
    </div>
  );
}
