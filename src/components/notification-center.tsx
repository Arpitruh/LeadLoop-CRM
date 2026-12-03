"use client";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Bell,
  CalendarDays,
  CheckCheck,
  Check,
  CircleAlert,
  Clock3,
  MailOpen,
  RefreshCw,
  X,
} from "lucide-react";
import { dayInZone, calendarHref, timeLabel } from "@/lib/calendar";
import {
  TASKS_CHANGED,
  notificationLabels,
  type NotificationInbox,
  type TaskNotification,
} from "@/lib/task-notifications";
import { useHydrated } from "@/lib/ui-preferences";
import { formatDate } from "./ui";

export default function NotificationCenter({
  businessId,
  userId,
}: {
  businessId: string;
  userId: string;
}) {
  const [inbox, setInbox] = useState<NotificationInbox | null>(null);
  const [opened, setOpened] = useState(false);
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  const inFlight = useRef<AbortController | null>(null);
  const writing = useRef(false);
  const hydrated = useHydrated();
  const unreadDescription = useId();
  const matches = useCallback(
    (data: NotificationInbox) => data.businessId === businessId && data.userId === userId,
    [businessId, userId],
  );
  const refresh = useCallback(async () => {
    if (writing.current || !navigator.onLine || document.visibilityState === "hidden") return;
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    try {
      const response = await fetch("/api/v1/notifications", {
        cache: "no-store",
        signal: controller.signal,
      });
      const json = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok) throw new Error(json.error?.message ?? "Notifications could not be loaded");
      if (!matches(json.data)) {
        setInbox(null);
        setError("Workspace changed. Refresh to continue.");
        return;
      }
      setInbox(json.data);
      setError("");
    } catch (cause) {
      if (!controller.signal.aborted) {
        setInbox(null);
        setError(cause instanceof Error ? cause.message : "Notifications could not be loaded");
      }
    }
  }, [matches]);
  useEffect(() => {
    const initial = window.setTimeout(() => void refresh(), 0);
    const interval = window.setInterval(() => void refresh(), 90000);
    const update = () => void refresh();
    window.addEventListener("focus", update);
    window.addEventListener("online", update);
    window.addEventListener(TASKS_CHANGED, update);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(interval);
      inFlight.current?.abort();
      window.removeEventListener("focus", update);
      window.removeEventListener("online", update);
      window.removeEventListener(TASKS_CHANGED, update);
      document.removeEventListener("visibilitychange", update);
    };
  }, [refresh]);
  useLayoutEffect(() => {
    if (opened && ref.current && !ref.current.open) ref.current.showModal();
  }, [opened]);
  async function mark(items: TaskNotification[], read: boolean) {
    if (!items.length || writing.current) return;
    writing.current = true;
    inFlight.current?.abort();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/v1/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessId,
          userId,
          read,
          entries: items.map(({ taskId, eventKey }) => ({ taskId, eventKey })),
        }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error?.message ?? "Unable to update notifications");
      if (!matches(json.data)) {
        setInbox(null);
        throw new Error("Workspace changed. Refresh to continue.");
      }
      setInbox(json.data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to update notifications");
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }
  const rows = (inbox?.items ?? []).filter((item) => !onlyUnread || !item.read);
  const unread = inbox?.unread ?? 0;
  return (
    <>
      <button
        type="button"
        className="icon-btn notification-trigger"
        aria-label="Notifications"
        aria-describedby={unreadDescription}
        title="Notifications"
        disabled={!hydrated}
        onClick={() => {
          setOpened(true);
          void refresh();
        }}
      >
        <Bell size={19} />
        <span id={unreadDescription} className="sr-only">
          {unread ? `${unread} unread follow-up notifications` : "No unread notifications"}
        </span>
        {unread > 0 && (
          <span className="notification-badge" aria-hidden="true">
            {unread}
            {inbox?.truncated ? "+" : ""}
          </span>
        )}
      </button>
      <dialog
        ref={ref}
        className="glass-dialog notification-dialog"
        aria-label="Notification center"
        onClose={() => setOpened(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) ref.current?.close();
        }}
      >
        {opened && (
          <>
            <header className="notification-heading">
              <div className="min-w-0">
                <h2 className="heading text-xl">Notifications</h2>
                <p className="muted text-xs mt-1">
                  {inbox ? `${unread} unread · Your follow-ups` : "Your follow-ups"}
                </p>
              </div>
              <button
                type="button"
                className="icon-btn"
                aria-label="Refresh notifications"
                disabled={busy}
                onClick={() => void refresh()}
              >
                <RefreshCw size={16} />
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close notifications"
                onClick={() => ref.current?.close()}
              >
                <X size={19} />
              </button>
            </header>
            <div className="notification-toolbar">
              <div className="flex gap-1">
                <button
                  className={`btn ${!onlyUnread ? "btn-primary" : "btn-secondary"}`}
                  aria-pressed={!onlyUnread}
                  onClick={() => setOnlyUnread(false)}
                >
                  All
                </button>
                <button
                  className={`btn ${onlyUnread ? "btn-primary" : "btn-secondary"}`}
                  aria-pressed={onlyUnread}
                  onClick={() => setOnlyUnread(true)}
                >
                  Unread
                </button>
              </div>
              <button
                className="btn btn-secondary"
                disabled={!unread || busy}
                onClick={() =>
                  void mark(
                    inbox!.items.filter((item) => !item.read),
                    true,
                  )
                }
              >
                <CheckCheck size={15} /> Mark all read
              </button>
            </div>
            <div className="notification-scroll" aria-busy={busy || (!inbox && !error)}>
              {error && (
                <p role="alert" className="text-rose-700 text-xs p-4">
                  {error}{" "}
                  <button
                    type="button"
                    className="font-semibold underline"
                    onClick={() => void refresh()}
                  >
                    Retry
                  </button>
                </p>
              )}
              {!inbox && !error && (
                <div className="p-4 space-y-3" role="status">
                  <span className="sr-only">Loading notifications</span>
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="h-16 rounded-xl bg-slate-100 animate-pulse" />
                  ))}
                </div>
              )}
              {inbox && rows.length === 0 && (
                <div className="notification-empty">
                  <MailOpen size={30} />
                  <p className="heading text-base">
                    {onlyUnread ? "You're all caught up" : "No follow-ups to show"}
                  </p>
                  <p className="muted text-xs">
                    New and upcoming tasks assigned to you appear here.
                  </p>
                </div>
              )}
              {inbox &&
                rows.map((item) => {
                  const Icon =
                    item.kind === "overdue"
                      ? CircleAlert
                      : item.kind === "dueSoon"
                        ? Clock3
                        : CalendarDays;
                  const href = calendarHref(
                    {
                      date: dayInZone(item.dueAt, inbox.timezone),
                      view: "month",
                      scope: "mine",
                      status: "all",
                      type: "all",
                    },
                    { task: item.taskId },
                  );
                  return (
                    <article key={item.taskId} className="notification-row" data-read={item.read}>
                      <span className={`notification-icon notification-${item.kind}`}>
                        <Icon size={17} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="notification-category">
                          <span className={`notification-${item.kind}`}>
                            {notificationLabels[item.kind]}
                          </span>
                          {!item.read && <span className="unread-dot" aria-label="Unread" />}
                        </p>
                        <Link
                          href={href}
                          className="notification-link"
                          onClick={() => ref.current?.close()}
                        >
                          {item.title}
                        </Link>
                        <p className="muted text-xs truncate mt-1">{item.contact}</p>
                        <p className="muted text-xs mt-1">
                          {formatDate(item.dueAt, inbox.timezone)} ·{" "}
                          {timeLabel(item.dueAt, inbox.timezone)}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="icon-btn shrink-0"
                        aria-label={`${item.read ? "Mark unread" : "Mark read"}: ${item.title}`}
                        title={item.read ? "Mark unread" : "Mark read"}
                        disabled={busy}
                        onClick={() => void mark([item], !item.read)}
                      >
                        {item.read ? <MailOpen size={16} /> : <Check size={16} />}
                      </button>
                    </article>
                  );
                })}
              {inbox?.truncated && (
                <p className="p-3 muted text-xs">
                  Showing the first 80 open follow-ups by due date. View all dates in Calendar.
                </p>
              )}
            </div>
            <footer className="notification-footer">
              <Link
                href="/calendar"
                className="btn btn-secondary"
                onClick={() => ref.current?.close()}
              >
                <CalendarDays size={15} /> Calendar
              </Link>
              <Link
                href="/mobile"
                className="btn btn-secondary"
                onClick={() => ref.current?.close()}
              >
                Push settings
              </Link>
            </footer>
          </>
        )}
      </dialog>
    </>
  );
}
