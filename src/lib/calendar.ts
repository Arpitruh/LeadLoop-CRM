export const calendarViews = ["month", "week", "agenda"] as const;
export type CalendarView = (typeof calendarViews)[number];
export const taskTypes = ["CALL", "EMAIL", "WHATSAPP", "VISIT", "OTHER"] as const;
export type CalendarTaskType = (typeof taskTypes)[number];
export type CalendarStatus = "all" | "open" | "done";
export type CalendarScope = "mine" | "team";
export type CalendarFilters = {
  date: string;
  view: CalendarView;
  scope: CalendarScope;
  status: CalendarStatus;
  type: CalendarTaskType | "all";
};
export type CalendarTask = {
  id: string;
  title: string;
  leadId: string;
  leadTitle: string;
  contactName: string;
  assignee: string;
  type: CalendarTaskType;
  status: "OPEN" | "DONE";
  dueAt: string;
};
export const taskTypeNames: Record<CalendarTaskType, string> = {
  CALL: "Call",
  EMAIL: "Email",
  WHATSAPP: "WhatsApp",
  VISIT: "Visit",
  OTHER: "Other",
};
const DAY = 86400000;
export function validDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  if (value < "1970-01-01" || value > "2099-12-31") return false;
  const date = new Date(value + "T00:00:00Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
export function shiftDay(day: string, amount: number) {
  return new Date(new Date(day + "T00:00:00Z").getTime() + amount * DAY).toISOString().slice(0, 10);
}
export function startWeek(day: string) {
  return shiftDay(day, -((new Date(day + "T00:00:00Z").getUTCDay() + 6) % 7));
}
export function calendarDays(date: string, view: CalendarView) {
  const first =
    view === "month"
      ? startWeek(date.slice(0, 7) + "-01")
      : view === "week"
        ? startWeek(date)
        : date;
  const count = view === "month" ? 42 : view === "week" ? 7 : 30;
  return Array.from({ length: count }, (_, i) => shiftDay(first, i));
}
export function navigateCalendar(date: string, view: CalendarView, direction: -1 | 1) {
  if (view === "month") {
    const value = new Date(date + "T00:00:00Z");
    value.setUTCDate(1);
    value.setUTCMonth(value.getUTCMonth() + direction);
    const target = value.toISOString().slice(0, 10);
    return validDay(target) ? target : date;
  }
  const target = shiftDay(date, direction * (view === "week" ? 7 : 30));
  return validDay(target) ? target : date;
}
function wallParts(date: Date, timezone: string) {
  return Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
}
export function localDateTime(date: Date | string, timezone: string) {
  const p = wallParts(new Date(date), timezone);
  return p.year + "-" + p.month + "-" + p.day + "T" + p.hour + ":" + p.minute;
}
export function dayInZone(date: Date | string, timezone: string) {
  return localDateTime(date, timezone).slice(0, 10);
}
/** Resolve a wall time in the WORKSPACE timezone, not the browser timezone.
 * Reject nonexistent DST times; choose the earlier instant for repeated times. */
export function wallTimeToUtc(value: string, timezone: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) || !validDay(value.slice(0, 10))) return null;
  const desired = Date.parse(value + "Z");
  if (!Number.isFinite(desired)) return null;
  const offsets = new Set<number>();
  for (const hours of [-36, -12, 0, 12, 36]) {
    const time = desired + hours * 3600000;
    const p = wallParts(new Date(time), timezone);
    offsets.add(Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - time);
  }
  const candidates = [...offsets]
    .map((offset) => desired - offset)
    .filter((ms) => localDateTime(new Date(ms), timezone) === value)
    .sort((a, b) => a - b);
  return candidates.length ? new Date(candidates[0]).toISOString() : null;
}
export function dayLabel(day: string, options: Intl.DateTimeFormatOptions = { dateStyle: "full" }) {
  return new Intl.DateTimeFormat("en-IN", { ...options, timeZone: "UTC" }).format(
    new Date(day + "T00:00:00Z"),
  );
}
export function timeLabel(date: string, timezone: string) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: timezone,
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(date));
}
export function calendarHref(filters: CalendarFilters, extra?: { task: string }) {
  return "/calendar?" + new URLSearchParams({ ...filters, ...extra }).toString();
}
export function parseCalendarFilters(
  params: Record<string, unknown>,
  today: string,
  readAll: boolean,
): CalendarFilters {
  return {
    date: validDay(params.date) ? params.date : today,
    view: calendarViews.includes(params.view as CalendarView)
      ? (params.view as CalendarView)
      : "month",
    scope: readAll && params.scope === "team" ? "team" : "mine",
    status: params.status === "open" || params.status === "done" ? params.status : "all",
    type: taskTypes.includes(params.type as CalendarTaskType)
      ? (params.type as CalendarTaskType)
      : "all",
  };
}
