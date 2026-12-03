import ScrollRegion from "@/components/scroll-region";
import { hasCapability } from "@/lib/permissions";
import Link from "next/link";
import {
  ArrowRight,
  Clock3,
  UsersRound,
  Flame,
  CirclePlus,
  CheckCircle2,
  TrendingUp,
  CalendarDays,
} from "lucide-react";
import { requirePageWorkspace } from "@/lib/page-workspace";
import { dateBounds } from "@/lib/validation";
import { Heading, Empty, StagePill, formatMoney, formatDate } from "@/components/ui";
import { PipelineFunnel, RevenueTrend } from "@/components/dashboard-insights";
import DashboardLayout from "@/components/dashboard-layout";
import { stages } from "@/components/ui";
import { visibleLeadWhere } from "@/lib/lead-service";
export default async function Dashboard() {
  const c = await requirePageWorkspace(),
    business = await c.db.business.findUniqueOrThrow({ where: { id: c.businessId } });
  const now = new Date(),
    { start, end } = dateBounds(business.timezone, now);
  const leadWhere = visibleLeadWhere(c.businessId, c.user.id, c.role);
  const taskWhere = {
    businessId: c.businessId,
    status: "OPEN" as const,
    lead: {
      deletedAt: null,
      ...(!hasCapability(c.role, "readAll") ? { assignedToId: c.user.id } : {}),
    },
    ...(!hasCapability(c.role, "readAll") ? { assignedToId: c.user.id } : {}),
  };
  const [newCount, activeCount, overdue, dueToday, wonValue, followUps, recent, unassigned] =
    await Promise.all([
      c.db.lead.count({
        where: { ...leadWhere, createdAt: { gte: new Date(now.getTime() - 7 * 86400000) } },
      }),
      c.db.lead.count({
        where: { ...leadWhere, stage: { in: ["NEW", "CONTACTED", "QUOTE_SENT"] } },
      }),
      c.db.leadTask.count({ where: { ...taskWhere, dueAt: { lt: now } } }),
      c.db.leadTask.count({ where: { ...taskWhere, dueAt: { gte: start, lt: end } } }),
      c.db.lead.aggregate({ where: { ...leadWhere, stage: "WON" }, _sum: { valueMinor: true } }),
      c.db.leadTask.findMany({
        where: { ...taskWhere, dueAt: { lt: end } },
        orderBy: { dueAt: "asc" },
        take: 6,
        include: { lead: { include: { contact: true } } },
      }),
      c.db.lead.findMany({
        where: leadWhere,
        orderBy: { createdAt: "desc" },
        take: 5,
        include: { contact: true },
      }),
      hasCapability(c.role, "readAll")
        ? c.db.lead.count({
            where: { businessId: c.businessId, assignedToId: null, deletedAt: null },
          })
        : Promise.resolve(0),
    ]);
  const paid = hasCapability(c.role, "manageRevenue");
  const months = Array.from(
    { length: 6 },
    (_, i) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + i, 1)),
  );
  const [stageGroups, revenue] = await Promise.all([
    c.db.lead.groupBy({ by: ["stage"], where: leadWhere, _count: { _all: true } }),
    Promise.all(
      months.map(async (month, i) => {
        const until =
          months[i + 1] ?? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
        const range = { gte: month, lt: until };
        const value = paid
          ? (
              await c.db.salesPayment.aggregate({
                where: {
                  businessId: c.businessId,
                  createdAt: range,
                  document: { currencyCode: business.currencyCode, lead: leadWhere },
                },
                _sum: { amountMinor: true },
              })
            )._sum.amountMinor
          : (
              await c.db.lead.aggregate({
                where: {
                  ...leadWhere,
                  stage: "WON",
                  currencyCode: business.currencyCode,
                  closedAt: range,
                },
                _sum: { valueMinor: true },
              })
            )._sum.valueMinor;
        return {
          month: new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" }).format(month),
          value: (value ?? 0) / 100,
        };
      }),
    ),
  ]);
  const funnel = stages.map((stage) => ({
    stage,
    count: stageGroups.find((g) => g.stage === stage)?._count._all ?? 0,
  }));
  const metrics = [
    {
      label: "New leads · 7 days",
      value: newCount,
      icon: CirclePlus,
      shade: "bg-sky-50 text-sky-700",
      href: "/leads",
    },
    {
      label: "Active pipeline",
      value: activeCount,
      icon: TrendingUp,
      shade: "bg-teal-50 text-teal-700",
      href: "/board",
    },
    {
      label: "Overdue follow-ups",
      value: overdue,
      icon: Flame,
      shade: "bg-rose-50 text-rose-700",
      href: "/tasks",
    },
    {
      label: "Due today",
      value: dueToday,
      icon: Clock3,
      shade: "bg-amber-50 text-amber-700",
      href: "/tasks",
    },
  ];
  return (
    <>
      <Heading
        title={`Welcome back, ${c.user.name.split(" ")[0]} 👋`}
        subtitle="Here's what deserves your attention today."
        action={
          <Link href="/leads/new" className="btn btn-primary">
            <CirclePlus size={16} /> Add a new lead
          </Link>
        }
      />
      <DashboardLayout
        preferenceScope={c.businessId + ":" + c.user.id}
        widgets={{
          metrics: (
            <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {metrics.map((m) => (
                <Link
                  href={m.href}
                  key={m.label}
                  className="card p-5 hover:shadow-md transition-shadow"
                >
                  <div className="flex justify-between items-start">
                    <span
                      className={`h-10 w-10 flex items-center justify-center rounded-xl ${m.shade}`}
                    >
                      <m.icon size={19} />
                    </span>
                    <ArrowRight size={17} className="text-slate-300" />
                  </div>
                  <div className="heading text-4xl mt-5">{m.value}</div>
                  <p className="muted text-xs font-bold mt-2">{m.label}</p>
                </Link>
              ))}
            </div>
          ),
          funnel: <PipelineFunnel funnel={funnel} />,
          revenue: <RevenueTrend revenue={revenue} currency={business.currencyCode} paid={paid} />,
          followups: (
            <div className="card overflow-hidden">
              <div className="flex items-center justify-between px-6 py-5 border-b border-slate-100">
                <div>
                  <h2 className="heading text-lg">Upcoming follow-ups</h2>
                  <p className="text-xs muted mt-1">Due or overdue in your workspace</p>
                </div>
                <Link
                  href="/tasks"
                  className="text-xs text-teal-700 font-bold flex items-center gap-1"
                >
                  View all <ArrowRight size={15} />
                </Link>
              </div>
              {followUps.length ? (
                <div className="divide-y divide-slate-100">
                  {followUps.map((t) => (
                    <Link
                      href={`/leads/${t.leadId}`}
                      key={t.id}
                      className="flex items-center gap-4 px-6 py-4 hover:bg-slate-50"
                    >
                      <div className="h-10 w-10 rounded-xl bg-amber-50 flex items-center justify-center text-amber-700">
                        <CalendarDays size={17} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-sm truncate">{t.title}</p>
                        <p className="text-xs muted mt-1 truncate">
                          {t.lead.contact.name} · {t.lead.title}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-bold ${t.dueAt < now ? "text-rose-700" : "text-slate-600"}`}
                      >
                        {formatDate(t.dueAt, business.timezone)}
                      </span>
                    </Link>
                  ))}
                </div>
              ) : (
                <Empty
                  title="You're all caught up"
                  description="No follow-ups due right now. Create a task from any lead."
                />
              )}
            </div>
          ),
          snapshot: (
            <div className="card p-6">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="text-teal-600" size={20} />
                <h2 className="heading text-lg">Your sales snapshot</h2>
              </div>
              <div className="rounded-xl bg-[#e6f6f1] p-6 mt-5">
                <p className="text-xs text-teal-800 font-bold">Total value of won leads</p>
                <p className="heading text-3xl mt-2 text-teal-900">
                  {formatMoney(wonValue._sum.valueMinor, business.currencyCode)}
                </p>
                <span className="text-[11px] text-teal-700">Across all closed-won leads</span>
              </div>
              <div className="mt-6 space-y-4">
                <div className="flex justify-between text-sm">
                  <span className="muted flex gap-2 items-center">
                    <UsersRound size={16} /> Unassigned enquiries
                  </span>
                  <strong>{unassigned}</strong>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="muted flex gap-2 items-center">
                    <TrendingUp size={16} /> Active opportunities
                  </span>
                  <strong>{activeCount}</strong>
                </div>
              </div>
              <Link href="/reports" className="btn btn-secondary w-full mt-7">
                Explore reports <ArrowRight size={15} />
              </Link>
            </div>
          ),
          recent: (
            <section className="card overflow-hidden">
              <div className="flex justify-between items-center px-6 py-5 border-b border-slate-100">
                <h2 className="heading text-lg">Recently added leads</h2>
                <Link href="/leads" className="text-xs font-bold text-teal-700">
                  See all leads <ArrowRight size={15} className="inline" />
                </Link>
              </div>
              {recent.length ? (
                <ScrollRegion label="Recent leads">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Contact</th>
                        <th>Opportunity</th>
                        <th>Stage</th>
                        <th>Added</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recent.map((l) => (
                        <tr key={l.id}>
                          <td>
                            <Link href={`/leads/${l.id}`} className="font-bold hover:text-teal-700">
                              {l.contact.name}
                            </Link>
                          </td>
                          <td>{l.title}</td>
                          <td>
                            <StagePill stage={l.stage} />
                          </td>
                          <td className="muted">{formatDate(l.createdAt, business.timezone)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ScrollRegion>
              ) : (
                <Empty
                  title="No leads yet"
                  description="Add your first lead to populate your dashboard."
                  href="/leads/new"
                  label="Add a lead"
                />
              )}
            </section>
          ),
        }}
      />
    </>
  );
}
