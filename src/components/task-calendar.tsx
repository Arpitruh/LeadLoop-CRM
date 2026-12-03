"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CirclePlus,
  Clock3,
  CheckCircle2,
  CalendarClock,
} from "lucide-react";
import {
  calendarHref,
  calendarViews,
  dayInZone,
  dayLabel,
  navigateCalendar,
  taskTypes,
  taskTypeNames,
  timeLabel,
  type CalendarFilters,
  type CalendarTask,
} from "@/lib/calendar";
import { GlassSelect } from "./glass-select";
import CalendarTaskEditor from "./calendar-task-editor";
import { useHydrated } from "@/lib/ui-preferences";

function taskTone(task: CalendarTask, now: string) {
  return task.status === "DONE" ? "done" : task.dueAt <= now ? "overdue" : task.type.toLowerCase();
}
function CalendarTaskRow({
  task,
  timezone,
  now,
  onOpen,
}: {
  task: CalendarTask;
  timezone: string;
  now: string;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      className="calendar-agenda-task"
      data-tone={taskTone(task, now)}
      onClick={onOpen}
    >
      <span className="calendar-task-dot" />
      <span className="calendar-task-time">{timeLabel(task.dueAt, timezone)}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-sm truncate">{task.title}</span>
        <span className="block muted text-xs truncate mt-1">
          {task.contactName} · {task.assignee}
        </span>
      </span>
      <span className="calendar-task-type text-xs">
        {task.status === "DONE" ? (
          <CheckCircle2 size={15} />
        ) : taskTone(task, now) === "overdue" ? (
          <Clock3 size={15} />
        ) : null}{" "}
        {task.status === "DONE"
          ? "Completed"
          : taskTone(task, now) === "overdue"
            ? "Overdue"
            : taskTypeNames[task.type]}
      </span>
    </button>
  );
}
function DateGrid({
  days,
  filters,
  today,
  selected,
  byDay,
  timezone,
  now,
  select,
  open,
}: {
  days: string[];
  filters: CalendarFilters;
  today: string;
  selected: string;
  byDay: Map<string, CalendarTask[]>;
  timezone: string;
  now: string;
  select: (day: string) => void;
  open: (task: CalendarTask) => void;
}) {
  return (
    <div className={`calendar-grid calendar-grid-${filters.view}`}>
      {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
        <div key={day} className="calendar-weekday">
          {day}
        </div>
      ))}
      {days.map((day) => {
        const tasks = byDay.get(day) ?? [];
        const outside = filters.view === "month" && !day.startsWith(filters.date.slice(0, 7));
        const shown = filters.view === "month" ? tasks.slice(0, 2) : tasks.slice(0, 8);
        return (
          <div
            key={day}
            className="calendar-day"
            data-outside={outside}
            data-selected={selected === day}
            data-today={day === today}
          >
            <button
              type="button"
              className="calendar-day-label"
              aria-label={`${dayLabel(day)}, ${tasks.length} follow-ups`}
              aria-pressed={selected === day}
              aria-current={day === today ? "date" : undefined}
              onClick={() => select(day)}
            >
              <span>{Number(day.slice(-2))}</span>
              {tasks.length > 0 && <span className="calendar-day-count">{tasks.length}</span>}
            </button>
            <div className="calendar-day-events">
              {shown.map((task) => (
                <button
                  type="button"
                  className="calendar-event"
                  key={task.id}
                  data-tone={taskTone(task, now)}
                  title={`${timeLabel(task.dueAt, timezone)} · ${task.title}`}
                  onClick={() => open(task)}
                >
                  <span className="calendar-task-dot" />
                  <span className="truncate">{task.title}</span>
                </button>
              ))}
              {tasks.length > shown.length && (
                <button className="calendar-more" type="button" onClick={() => select(day)}>
                  +{tasks.length - shown.length} more
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function TaskCalendar({
  filters,
  days,
  tasks,
  today,
  now,
  timezone,
  userId,
  canViewTeam,
  truncated,
  initialTask,
}: {
  filters: CalendarFilters;
  days: string[];
  tasks: CalendarTask[];
  today: string;
  now: string;
  timezone: string;
  userId: string;
  canViewTeam: boolean;
  truncated: boolean;
  initialTask?: string;
}) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [selectedDay, setSelectedDay] = useState(filters.date);
  const [editor, setEditor] = useState<{ taskId?: string } | null>(() =>
    initialTask ? { taskId: initialTask } : null,
  );
  const byDay = new Map<string, CalendarTask[]>();
  for (const task of tasks) {
    const day = dayInZone(task.dueAt, timezone);
    const list = byDay.get(day) ?? [];
    list.push(task);
    byDay.set(day, list);
  }
  const selected = byDay.get(selectedDay) ?? [];
  const editingTask = editor?.taskId ? tasks.find((task) => task.id === editor.taskId) : undefined;
  const href = (update: Partial<CalendarFilters>) => calendarHref({ ...filters, ...update });
  const change = (update: Partial<CalendarFilters>) => router.push(href(update), { scroll: false });
  function closeEditor() {
    setEditor(null);
    if (initialTask) router.replace(href({}), { scroll: false });
  }
  function open(task: CalendarTask) {
    setSelectedDay(dayInZone(task.dueAt, timezone));
    setEditor({ taskId: task.id });
  }
  function saved(result: {
    id: string;
    dueAt: string;
    status: "OPEN" | "DONE";
    type: CalendarTask["type"];
  }) {
    const actualDay = dayInZone(result.dueAt, timezone);
    setEditor(null);
    const updatedFilters: Partial<CalendarFilters> = {};
    if (!days.includes(actualDay)) updatedFilters.date = actualDay;
    else setSelectedDay(actualDay);
    if (filters.status !== "all" && filters.status !== (result.status === "DONE" ? "done" : "open"))
      updatedFilters.status = "all";
    if (filters.type !== "all" && filters.type !== result.type) updatedFilters.type = "all";
    if (Object.keys(updatedFilters).length || initialTask)
      router.push(href(updatedFilters), { scroll: false });
    else router.refresh();
  }
  const title =
    filters.view === "month"
      ? dayLabel(filters.date, { month: "long", year: "numeric" })
      : `${dayLabel(days[0], { month: "short", day: "numeric" })} – ${dayLabel(days.at(-1)!, { month: "short", day: "numeric", year: "numeric" })}`;
  return (
    <div className="calendar-page">
      <div className="calendar-toolbar card">
        <div className="calendar-toolbar-top">
          <div className="flex gap-2 items-center min-w-0">
            <Link
              href={href({ date: navigateCalendar(filters.date, filters.view, -1) })}
              scroll={false}
              className="icon-btn"
              aria-label="Previous period"
            >
              <ChevronLeft size={20} />
            </Link>
            <Link
              href={href({ date: navigateCalendar(filters.date, filters.view, 1) })}
              scroll={false}
              className="icon-btn"
              aria-label="Next period"
            >
              <ChevronRight size={20} />
            </Link>
            <Link href={href({ date: today })} scroll={false} className="btn btn-secondary">
              Today
            </Link>
            <h2 className="heading calendar-period">{title}</h2>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!hydrated}
            onClick={() => setEditor({})}
          >
            <CirclePlus size={16} /> New follow-up
          </button>
        </div>
        <div className="calendar-toolbar-bottom">
          <div className="calendar-views" aria-label="Calendar view">
            {calendarViews.map((view) => (
              <Link
                key={view}
                href={href({ view })}
                scroll={false}
                className={`btn ${view === filters.view ? "btn-primary" : "btn-secondary"}`}
                aria-current={view === filters.view ? "page" : undefined}
              >
                {view === "month" ? "Month" : view === "week" ? "Week" : "Agenda"}
              </Link>
            ))}
          </div>
          <div className="calendar-filters">
            {canViewTeam && (
              <GlassSelect
                aria-label="Calendar scope"
                value={filters.scope}
                onValueChange={(value) => change({ scope: value as CalendarFilters["scope"] })}
              >
                <option value="mine">My tasks</option>
                <option value="team">Team tasks</option>
              </GlassSelect>
            )}
            <GlassSelect
              aria-label="Filter calendar status"
              value={filters.status}
              onValueChange={(value) => change({ status: value as CalendarFilters["status"] })}
            >
              <option value="all">All statuses</option>
              <option value="open">Open</option>
              <option value="done">Completed</option>
            </GlassSelect>
            <GlassSelect
              aria-label="Filter calendar type"
              value={filters.type}
              onValueChange={(value) => change({ type: value as CalendarFilters["type"] })}
            >
              <option value="all">All types</option>
              {taskTypes.map((t) => (
                <option key={t} value={t}>
                  {taskTypeNames[t]}
                </option>
              ))}
            </GlassSelect>
          </div>
        </div>
      </div>
      <div className="calendar-summary">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="calendar-legend">
            <span className="calendar-task-dot" data-tone="call" />
            Call
          </span>
          <span className="calendar-legend">
            <span className="calendar-task-dot" data-tone="email" />
            Email
          </span>
          <span className="calendar-legend">
            <span className="calendar-task-dot" data-tone="whatsapp" />
            WhatsApp
          </span>
          <span className="calendar-legend">
            <span className="calendar-task-dot" data-tone="visit" />
            Visit
          </span>
          <span className="calendar-legend">
            <span className="calendar-task-dot" data-tone="overdue" />
            Overdue
          </span>
          <span className="calendar-legend">
            <span className="calendar-task-dot" data-tone="done" />
            Completed
          </span>
        </div>
        <span className="muted text-xs">
          {timezone} · {tasks.length} follow-ups{truncated ? "+" : ""}
        </span>
      </div>
      {truncated && (
        <p role="status" className="text-sm muted p-3 mb-3 card">
          Showing the first 1,000 tasks. Narrow the range or filters for more detail.
        </p>
      )}
      {filters.view === "agenda" ? (
        <section className="card calendar-agenda-list" aria-label="Calendar agenda">
          {days
            .filter((day) => byDay.has(day))
            .map((day) => (
              <div key={day}>
                <h3 className="calendar-agenda-date">
                  {dayLabel(day)}{" "}
                  {day === today && <span className="pill bg-teal-50 text-teal-700">Today</span>}
                </h3>
                {byDay.get(day)!.map((task) => (
                  <CalendarTaskRow
                    key={task.id}
                    task={task}
                    timezone={timezone}
                    now={now}
                    onOpen={() => open(task)}
                  />
                ))}
              </div>
            ))}
          {!tasks.length && (
            <div className="calendar-empty">
              <CalendarClock size={32} />
              <h3 className="heading text-base">No follow-ups in this period</h3>
              <p className="muted text-sm">Try a different time range or schedule a follow-up.</p>
            </div>
          )}
        </section>
      ) : (
        <div className="calendar-content">
          <div className="card calendar-grid-card">
            <DateGrid
              days={days}
              filters={filters}
              today={today}
              selected={selectedDay}
              byDay={byDay}
              timezone={timezone}
              now={now}
              select={setSelectedDay}
              open={open}
            />
          </div>
          <section className="card calendar-day-agenda" aria-label="Selected day agenda">
            <header className="calendar-agenda-header">
              <div className="min-w-0">
                <p className="small-section">Selected day</p>
                <h3 className="heading text-lg mt-1">
                  {dayLabel(selectedDay, { weekday: "short", month: "long", day: "numeric" })}
                </h3>
                <p className="muted text-xs mt-1">{selected.length} follow-ups</p>
              </div>
              <button
                type="button"
                className="icon-btn"
                aria-label="Add follow-up for selected day"
                disabled={!hydrated}
                onClick={() => setEditor({})}
              >
                <CirclePlus size={20} />
              </button>
            </header>
            {selected.length ? (
              selected.map((task) => (
                <CalendarTaskRow
                  key={task.id}
                  task={task}
                  timezone={timezone}
                  now={now}
                  onOpen={() => open(task)}
                />
              ))
            ) : (
              <div className="calendar-empty">
                <CalendarDays size={29} />
                <p className="heading text-sm">No tasks scheduled</p>
                <p className="muted text-xs">Choose a day or add a follow-up.</p>
              </div>
            )}
          </section>
        </div>
      )}
      {editor && (!editor.taskId || editingTask) && (
        <CalendarTaskEditor
          key={editingTask?.id ?? "new"}
          task={editingTask}
          day={selectedDay}
          timezone={timezone}
          userId={userId}
          close={closeEditor}
          saved={saved}
        />
      )}
    </div>
  );
}
