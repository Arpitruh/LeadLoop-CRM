import { CalendarCheck2, MessageSquare, Activity } from "lucide-react";
import { formatDate, Empty } from "./ui";
type D = Date | string;
type Note = { id: string; body: string; type: string; createdAt: D };
type Event = {
  id: string;
  action: string;
  fromValue: string | null;
  toValue: string | null;
  createdAt: D;
};
type Task = {
  id: string;
  title: string;
  status: string;
  createdAt: D;
  dueAt: D;
  completedAt?: D | null;
};
export default function RecordTimeline({
  notes,
  events,
  tasks,
  timezone,
}: {
  notes: Note[];
  events: Event[];
  tasks: Task[];
  timezone?: string;
}) {
  const items = [
    ...notes.map((n) => ({
      key: "note-" + n.id,
      label: n.type,
      body: n.body,
      date: n.createdAt,
      icon: MessageSquare,
    })),
    ...events.map((n) => ({
      key: "event-" + n.id,
      label: n.action.replaceAll("_", " "),
      body: [n.fromValue, n.toValue].filter(Boolean).join(" → "),
      date: n.createdAt,
      icon: Activity,
    })),
    ...tasks.map((t) => ({
      key: "task-" + t.id,
      label: t.status === "DONE" ? "Task completed" : "Task scheduled",
      body: `${t.title} · Due ${formatDate(t.dueAt, timezone)}`,
      date: t.completedAt ?? t.createdAt,
      icon: CalendarCheck2,
    })),
  ].sort((a, b) => +new Date(b.date) - +new Date(a.date));
  return items.length ? (
    <ol className="record-timeline">
      {items.map((item) => (
        <li key={item.key} id={item.key} className="timeline-target">
          <span className="timeline-icon">
            <item.icon size={15} />
          </span>
          <div className="min-w-0">
            <div className="flex gap-2 flex-wrap items-baseline">
              <strong className="text-xs">{item.label}</strong>
              <time className="text-xs muted">{formatDate(item.date, timezone)}</time>
            </div>
            {item.body && (
              <p className="mt-1 text-sm whitespace-pre-wrap break-words">{item.body}</p>
            )}
          </div>
        </li>
      ))}
    </ol>
  ) : (
    <Empty title="No activity yet" description="Notes, changes, and follow-ups will appear here." />
  );
}
