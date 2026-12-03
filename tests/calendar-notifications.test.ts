import { describe, expect, it } from "vitest";
import {
  calendarDays,
  dayInZone,
  localDateTime,
  navigateCalendar,
  parseCalendarFilters,
  validDay,
  wallTimeToUtc,
} from "@/lib/calendar";
import { notificationKey, notificationKind } from "@/lib/task-notifications";
import { visibleTaskWhere } from "@/lib/task-scope";

describe("calendar date and permission rules", () => {
  it("uses a Monday-start civil calendar and handles month/year boundaries", () => {
    const days = calendarDays("2026-12-03", "month");
    expect(days).toHaveLength(42);
    expect(days[0]).toBe("2026-11-30");
    expect(days.at(-1)).toBe("2027-01-10");
    expect(calendarDays("2026-12-03", "week")).toEqual(
      Array.from({ length: 7 }, (_, i) => days[i]),
    );
    expect(navigateCalendar("2026-12-31", "month", 1)).toBe("2027-01-01");
    expect(navigateCalendar("2026-01-31", "month", -1)).toBe("2025-12-01");
    expect(validDay("2026-02-29")).toBe(false);
    expect(validDay("2028-02-29")).toBe(true);
  });
  it("converts workspace-local time independently of browser and handles DST", () => {
    expect(wallTimeToUtc("2026-12-03T09:30", "Asia/Kolkata")).toBe("2026-12-03T04:00:00.000Z");
    expect(dayInZone("2026-12-02T20:00:00.000Z", "Asia/Kolkata")).toBe("2026-12-03");
    expect(localDateTime("2026-12-03T04:00:00.000Z", "Asia/Kolkata")).toBe("2026-12-03T09:30");
    expect(wallTimeToUtc("2026-03-08T02:30", "America/New_York")).toBeNull();
    expect(wallTimeToUtc("2026-11-01T01:30", "America/New_York")).toBe("2026-11-01T05:30:00.000Z");
    expect(wallTimeToUtc("2026-02-30T09:00", "UTC")).toBeNull();
  });
  it("rejects unsupported filters and prevents staff from requesting team scope", () => {
    expect(
      parseCalendarFilters(
        { date: "bad", view: "foo", scope: "team", status: "x", type: "h" },
        "2026-12-03",
        false,
      ),
    ).toEqual({ date: "2026-12-03", view: "month", scope: "mine", status: "all", type: "all" });
    expect(visibleTaskWhere({ businessId: "a", userId: "s", role: "STAFF" })).toEqual({
      businessId: "a",
      assignedToId: "s",
      lead: { businessId: "a", assignedToId: "s", deletedAt: null },
    });
    expect(visibleTaskWhere({ businessId: "a", userId: "o", role: "OWNER" }, true)).toMatchObject({
      assignedToId: "o",
      businessId: "a",
    });
  });
});
describe("task notification event revisions", () => {
  it("escalates scheduled tasks into due soon and overdue and invalidates old receipts", () => {
    const task = {
      dueAt: new Date("2026-12-03T09:30:00Z"),
      updatedAt: new Date("2026-12-01T10:00:00Z"),
    };
    const scheduled = new Date("2026-12-01T09:30:00Z"),
      soon = new Date("2026-12-02T09:30:00Z"),
      overdue = task.dueAt;
    expect(notificationKind(task.dueAt, scheduled)).toBe("scheduled");
    expect(notificationKind(task.dueAt, soon)).toBe("dueSoon");
    expect(notificationKind(task.dueAt, overdue)).toBe("overdue");
    expect(new Set([scheduled, soon, overdue].map((now) => notificationKey(task, now))).size).toBe(
      3,
    );
    expect(notificationKey({ ...task, updatedAt: soon }, overdue)).not.toBe(
      notificationKey(task, overdue),
    );
  });
});
