import { useState } from "react";
import { ChevronDown, Maximize2, Minimize2, Save, Send } from "lucide-react";
import type { InboxRecord } from "@/lib/communication-inbox";
import { gmailThreadRef, replySubject } from "@/lib/communication-inbox";
import { localDateTime, wallTimeToUtc } from "@/lib/calendar";
export default function ConversationReply({
  anchor,
  draft,
  timezone,
  canSend,
  busy,
  close,
  onSave,
}: {
  anchor: InboxRecord;
  draft?: InboxRecord;
  timezone: string;
  canSend: boolean;
  busy: boolean;
  close: () => void;
  onSave: (payload: Record<string, unknown>, method: "POST" | "PATCH") => Promise<void>;
}) {
  const [subject, setSubject] = useState(draft?.subject ?? replySubject(anchor.subject));
  const [body, setBody] = useState(draft?.body ?? "");
  const [scheduled, setScheduled] = useState(
    draft?.scheduledAt ? localDateTime(draft.scheduledAt, timezone) : "",
  );
  const [expanded, setExpanded] = useState(false);
  const [error, setError] = useState("");
  const queue = canSend && anchor.channel === "EMAIL" && (!draft || draft.direction === "OUTBOUND");
  async function save(status: "DRAFT" | "LOGGED" | "QUEUED") {
    setError("");
    if (!body.trim()) return;
    const planned = scheduled ? wallTimeToUtc(scheduled, timezone) : null;
    if (scheduled && !planned) {
      setError("Choose a valid date and time in the workspace timezone.");
      return;
    }
    if (
      status === "QUEUED" &&
      !window.confirm(
        "Queue a separate email to this consenting contact? This is not an in-thread Gmail send.",
      )
    )
      return;
    await onSave(
      draft
        ? {
            id: draft.id,
            expectedUpdatedAt: draft.updatedAt,
            status,
            subject,
            body,
            scheduledAt: planned,
          }
        : {
            replyToId: anchor.id,
            leadId: anchor.leadId,
            channel: anchor.channel,
            direction: "OUTBOUND",
            status,
            subject,
            body,
            ...(planned ? { scheduledAt: planned } : {}),
          },
      draft ? "PATCH" : "POST",
    );
  }
  return (
    <section
      className={"conversation-reply" + (expanded ? " reply-expanded" : "")}
      aria-label={draft ? "Edit draft" : "Reply composer"}
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold text-sm">
          {draft
            ? "Edit draft"
            : anchor.channel === "EMAIL"
              ? "Reply / follow-up"
              : "Log a follow-up"}
        </h3>
        <div className="flex gap-1">
          <button
            className="icon-btn"
            title={expanded ? "Collapse composer" : "Expand composer"}
            aria-label={expanded ? "Collapse composer" : "Expand composer"}
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
          <button className="icon-btn" aria-label="Close reply" onClick={close}>
            <ChevronDown size={18} />
          </button>
        </div>
      </div>
      <label className="text-xs font-semibold block">
        Subject
        <input
          className="field"
          maxLength={180}
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
        />
      </label>
      <label className="reply-text-label">
        <span className="text-xs font-semibold">Reply message</span>
        <textarea
          className="field reply-text"
          maxLength={4000}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Write your reply…"
          disabled={busy}
        />
      </label>
      <div className="flex flex-wrap justify-between gap-2 items-center">
        <span className="text-xs muted">{body.length}/4,000 characters</span>
        {queue && (
          <label className="text-xs muted">
            Send at ({timezone}, optional)
            <input
              type="datetime-local"
              className="field"
              value={scheduled}
              onChange={(e) => setScheduled(e.target.value)}
            />
          </label>
        )}
      </div>
      {gmailThreadRef(anchor) && (
        <p className="muted text-xs">
          Replies are linked in LeadLoop. Email delivery uses the separate configured transport;
          native Gmail replies and file uploads are not supported.
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs text-rose-700">
          {error}
        </p>
      )}
      <div className="reply-actions">
        <button
          className="btn btn-secondary"
          disabled={busy || !body.trim()}
          onClick={() => void save("DRAFT")}
        >
          <Save size={15} /> Save draft
        </button>
        <button
          className="btn btn-secondary"
          disabled={busy || !body.trim()}
          onClick={() => void save("LOGGED")}
        >
          Log reply
        </button>
        {queue && (
          <button
            className="btn btn-primary"
            disabled={busy || !body.trim()}
            onClick={() => void save("QUEUED")}
          >
            <Send size={15} /> Queue email
          </button>
        )}
      </div>
    </section>
  );
}
