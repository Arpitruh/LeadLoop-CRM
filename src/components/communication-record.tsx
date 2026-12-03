"use client";
type ProviderMetadata = {
  kind?: string;
  bodySource?: string;
  name?: string;
  language?: string;
  attachments?: { name: string; mimeType: string; size: number }[];
};
export type RecordView = {
  id: string;
  leadId: string;
  channel: string;
  direction: string;
  subject: string | null;
  body: string;
  status: string;
  provider: string | null;
  providerThreadId: string | null;
  providerMetadata: unknown;
  createdAt: string;
  providerTimestamp: string | null;
  scheduledAt: string | null;
  lead: { title: string };
};
const statusColors: Record<string, string> = {
  RECEIVED: "bg-blue-50 text-blue-700",
  SENT: "bg-teal-50 text-teal-800",
  DELIVERED: "bg-emerald-50 text-emerald-700",
  READ: "bg-emerald-100 text-emerald-800",
  UNKNOWN: "bg-amber-50 text-amber-800",
  FAILED: "bg-rose-50 text-rose-700",
  CANCELLED: "bg-slate-100 text-slate-700",
};
function displayStatus(record: RecordView) {
  if (record.status === "SENT" && record.provider === "NOTIFICATION_SERVICE")
    return "Sent to mail provider";
  if (record.status === "ACCEPTED") return "Provider accepted";
  if (record.status === "UNKNOWN") return "Unconfirmed";
  return record.status.replaceAll("_", " ");
}
export default function CommunicationRecord({
  record: r,
  busy,
  openThread,
  markLogged,
}: {
  record: RecordView;
  busy: boolean;
  openThread: (leadId: string, id: string) => void;
  markLogged: (id: string) => void;
}) {
  const meta = r.providerMetadata as ProviderMetadata | null;
  return (
    <article className="border-b py-4">
      <div className="flex flex-wrap justify-between gap-3">
        <p className="font-bold">
          {r.subject || r.channel} · {r.direction}
        </p>
        <span className={"pill " + (statusColors[r.status] ?? "bg-slate-100")}>
          {displayStatus(r)}
        </span>
      </div>
      <p className="muted text-xs mt-1">
        {r.lead.title} · {new Date(r.providerTimestamp ?? r.createdAt).toLocaleString()}
        {r.provider ? " · " + r.provider.replaceAll("_", " ") : ""}
      </p>
      <p className="whitespace-pre-wrap break-words text-sm mt-2">{r.body}</p>
      {r.provider === "GMAIL" && meta?.kind === "gmail" && (
        <div className="mt-2 space-y-1">
          <p className="muted text-xs">
            {meta.bodySource === "plain_text"
              ? "Plain-text email (up to 4,000 characters)"
              : "Email preview"}
          </p>
          {meta.attachments?.map((a, i) => (
            <p key={i} className="text-xs break-words text-slate-600">
              Attachment: {a.name} · {Math.ceil(a.size / 1024)} KB
            </p>
          ))}
          {r.providerThreadId && (
            <button
              className="btn btn-secondary mt-2"
              onClick={() => {
                openThread(r.leadId, r.providerThreadId!);
              }}
            >
              View email thread
            </button>
          )}
        </div>
      )}
      {meta?.kind === "whatsapp_template" && (
        <p className="muted text-xs mt-2">
          Template: {meta.name} · {meta.language}
        </p>
      )}
      {r.scheduledAt && (
        <p className="muted text-xs">Planned: {new Date(r.scheduledAt).toLocaleString()}</p>
      )}
      {r.status === "DRAFT" && (
        <button className="btn btn-secondary mt-2" disabled={busy} onClick={() => markLogged(r.id)}>
          Mark logged
        </button>
      )}
    </article>
  );
}
