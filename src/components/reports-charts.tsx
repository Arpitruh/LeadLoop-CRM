"use client";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts";
const palette = ["#0f766e", "#2daaa0", "#8edacc", "#90b3d5", "#d8b878", "#bca4dd", "#ecaa9f"];
export default function ReportsCharts({
  stages,
  sources,
}: {
  stages: { name: string; count: number }[];
  sources: { name: string; count: number }[];
}) {
  return (
    <div className="grid xl:grid-cols-2 gap-5">
      <div className="card min-w-0 p-4 sm:p-5">
        <h2 className="heading text-lg mb-5">Leads by stage</h2>
        <div className="h-[270px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={stages} margin={{ top: 12, right: 12, left: -24, bottom: 16 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5eaf0" />
              <XAxis dataKey="name" fontSize={10} tickLine={false} axisLine={false} />
              <YAxis allowDecimals={false} fontSize={11} tickLine={false} axisLine={false} />
              <Tooltip />
              <Bar dataKey="count" radius={[5, 5, 0, 0]} fill="#0f766e" maxBarSize={48} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
      <div className="card min-w-0 p-4 sm:p-5">
        <h2 className="heading text-lg mb-5">Where leads come from</h2>
        <div className="h-[270px]">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={sources}
                dataKey="count"
                nameKey="name"
                innerRadius="42%"
                outerRadius="75%"
                paddingAngle={3}
              >
                {sources.map((_, i) => (
                  <Cell key={i} fill={palette[i % palette.length]} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div className="flex gap-3 flex-wrap justify-center">
          {sources.map((s, i) => (
            <span key={s.name} className="text-[11px] font-semibold text-slate-600">
              <span
                className="inline-block w-2.5 h-2.5 mr-1 rounded-full"
                style={{ background: palette[i % palette.length] }}
              />
              {s.name}: {s.count}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
