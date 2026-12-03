import Link from "next/link";
import { ListChecks } from "lucide-react";
import { requirePageWorkspace } from "@/lib/page-workspace";
import { hasCapability } from "@/lib/permissions";
import { visibleTaskWhere } from "@/lib/task-scope";
import {
  calendarDays,
  dayInZone,
  parseCalendarFilters,
  shiftDay,
  type CalendarTask,
} from "@/lib/calendar";
import { localMidnightUtc } from "@/lib/validation";
import { Heading } from "@/components/ui";
import TaskCalendar from "@/components/task-calendar";

function midnight(day: string, timezone: string) {
  const [year, month, date] = day.split("-").map(Number);
  return localMidnightUtc(year, month, date, timezone);
}

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const c = await requirePageWorkspace();
  const business = await c.db.business.findUniqueOrThrow({
    where: { id: c.businessId },
    select: { timezone: true },
  });
  const now = new Date();
  const today = dayInZone(now, business.timezone);
  const params = await searchParams;
  const readAll = hasCapability(c.role, "readAll");
  const filters = parseCalendarFilters(params, today, readAll);
  const days = calendarDays(filters.date, filters.view);
  const rows = await c.db.leadTask.findMany({
    where: {
      ...visibleTaskWhere(
        { businessId: c.businessId, userId: c.user.id, role: c.role },
        filters.scope === "mine",
      ),
      dueAt: {
        gte: midnight(days[0], business.timezone),
        lt: midnight(shiftDay(days.at(-1)!, 1), business.timezone),
      },
      ...(filters.status === "open"
        ? { status: "OPEN" as const }
        : filters.status === "done"
          ? { status: "DONE" as const }
          : {}),
      ...(filters.type !== "all" ? { type: filters.type } : {}),
    },
    orderBy: [{ dueAt: "asc" }, { id: "asc" }],
    take: 1001,
    select: {
      id: true,
      title: true,
      leadId: true,
      type: true,
      status: true,
      dueAt: true,
      assignedToId: true,
      lead: { select: { title: true, contact: { select: { name: true } } } },
    },
  });
  const assignees =
    readAll && filters.scope === "team"
      ? await c.db.membership.findMany({
          where: {
            businessId: c.businessId,
            userId: { in: [...new Set(rows.map((t) => t.assignedToId))] },
          },
          select: { userId: true, user: { select: { name: true } } },
        })
      : [];
  const names = new Map(assignees.map((m) => [m.userId, m.user.name]));
  names.set(c.user.id, c.user.name);
  const tasks: CalendarTask[] = rows.slice(0, 1000).map((task) => ({
    id: task.id,
    title: task.title,
    leadId: task.leadId,
    leadTitle: task.lead.title,
    contactName: task.lead.contact.name,
    assignee: names.get(task.assignedToId) ?? "Former member",
    type: task.type,
    status: task.status,
    dueAt: task.dueAt.toISOString(),
  }));
  const initialTask =
    typeof params.task === "string" && tasks.some((t) => t.id === params.task)
      ? params.task
      : undefined;
  return (
    <>
      <Heading
        title="Calendar"
        subtitle="Plan conversations, manage deadlines and keep every follow-up moving."
        action={
          <Link href="/tasks" className="btn btn-secondary">
            <ListChecks size={16} /> Task list
          </Link>
        }
      />
      <TaskCalendar
        key={JSON.stringify(filters) + ":" + (initialTask ?? "")}
        filters={filters}
        days={days}
        tasks={tasks}
        today={today}
        now={now.toISOString()}
        timezone={business.timezone}
        userId={c.user.id}
        canViewTeam={readAll}
        truncated={rows.length > 1000}
        initialTask={initialTask}
      />
    </>
  );
}
