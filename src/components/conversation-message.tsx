import {
  ArrowDownLeft,
  ArrowUpRight,
  Paperclip,
  Pencil,
  Check,
  Circle,
  XCircle,
} from "lucide-react";
import type { InboxRecord } from "@/lib/communication-inbox";
const formatDate = (date: string, timezone: string) =>
  new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: timezone,
  }).format(new Date(date));
const colors: Record<string, string> = {
  RECEIVED: "bg-blue-50 text-blue-700",
  SENT: "bg-teal-50 text-teal-800",
  DELIVERED: "bg-emerald-50 text-emerald-700",
  READ: "bg-emerald-50 text-emerald-700",
  UNKNOWN: "bg-amber-50 text-amber-800",
  FAILED: "bg-rose-50 text-rose-700",
  CANCELLED: "bg-slate-100 text-slate-700",
  DRAFT: "bg-amber-50 text-amber-800",
  QUEUED: "bg-violet-50 text-violet-700",
};
export function messageStatus(row: InboxRecord) {
  if (row.status === "SENT" && row.provider === "NOTIFICATION_SERVICE") return "Sent to provider";
  if (row.status === "ACCEPTED") return "Provider accepted";
  if (row.status === "UNKNOWN") return "Unconfirmed";
  return row.status.replaceAll("_", " ").toLowerCase();
}
export default function ConversationMessage({
  row,
  timezone,
  userId,
  busy,
  onRead,
  onEdit,
  onCancel,
}: {
  row: InboxRecord;
  timezone: string;
  userId: string;
  busy: boolean;
  onRead: () => void;
  onEdit: () => void;
  onCancel: () => void;
}) {
  const meta = row.providerMetadata as {
    kind?: string;
    bodySource?: string;
    attachments?: { name: string; size: number }[];
    name?: string;
    language?: string;
  } | null;
  const inbound = row.direction === "INBOUND";
  return (
    <article
      className={`conversation-message ${inbound ? "message-incoming" : "message-outgoing"}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-xs muted">
            {inbound ? <ArrowDownLeft size={15} /> : <ArrowUpRight size={15} />}{" "}
            {inbound ? row.lead.contact.name : "Workspace"} ·{" "}
            {formatDate(row.providerTimestamp ?? row.createdAt, timezone)}
          </p>
          {row.subject && <h4 className="font-semibold text-sm mt-1 break-words">{row.subject}</h4>}
        </div>
        <span className={"pill shrink-0 capitalize " + (colors[row.status] ?? "bg-slate-100")}>
          {messageStatus(row)}
        </span>
      </div>
      <p className="whitespace-pre-wrap break-words text-sm mt-3">{row.body}</p>
      {row.provider === "GMAIL" && meta?.kind === "gmail" && (
        <div className="mt-3">
          <p className="text-xs muted">
            {meta.bodySource === "plain_text"
              ? "Imported plain text (up to 4,000 characters)"
              : "Imported email preview"}
          </p>
          {Array.isArray(meta.attachments) && meta.attachments.length > 0 && (
            <div className="message-attachments" aria-label="Attachment summaries">
              {meta.attachments.map((a, i) => (
                <span className="message-attachment" key={i}>
                  <Paperclip size={14} />
                  <span>Attachment: {a.name}</span>
                  <small className="muted">{Math.ceil(a.size / 1024)} KB</small>
                </span>
              ))}
              <p className="text-xs muted w-full">
                Attachment names only · files are not downloaded.
              </p>
            </div>
          )}
        </div>
      )}
      {meta?.kind === "whatsapp_template" && (
        <p className="text-xs muted mt-2">
          Template: {meta.name} · {meta.language}
        </p>
      )}
      {row.linkedThreadId && (
        <p className="text-xs muted mt-2">Linked CRM reply · not sent in the Gmail thread.</p>
      )}
      {row.scheduledAt && (
        <p className="text-xs muted mt-2">Planned: {formatDate(row.scheduledAt, timezone)}</p>
      )}
      <div className="flex flex-wrap gap-2 mt-3">
        {inbound && (
          <button className="btn btn-secondary text-xs" disabled={busy} onClick={onRead}>
            {row.read ? <Circle size={13} /> : <Check size={13} />}{" "}
            {row.read ? "Mark unread" : "Mark read"}
          </button>
        )}
        {row.status === "DRAFT" && row.actorId === userId && (
          <button className="btn btn-secondary text-xs" disabled={busy} onClick={onEdit}>
            <Pencil size={13} /> Edit draft
          </button>
        )}
        {row.status === "QUEUED" && row.actorId === userId && (
          <button className="btn btn-secondary text-xs" disabled={busy} onClick={onCancel}>
            <XCircle size={13} /> Cancel queued email
          </button>
        )}
      </div>
    </article>
  );
}
