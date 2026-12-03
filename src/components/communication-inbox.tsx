"use client";
import { useState, useRef, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Mail,
  MessageSquare,
  Phone,
  CalendarDays,
  Search,
  RefreshCw,
  X,
  Reply,
  Check,
  Paperclip,
  ChevronRight,
} from "lucide-react";
import {
  type InboxPage,
  type InboxRecord,
  type InboxView,
  type CommunicationChannel,
  groupConversations,
  communicationChannels,
  gmailThreadRef,
} from "@/lib/communication-inbox";
import { Avatar, formatDate } from "@/components/ui";
import { GlassSelect } from "./glass-select";
import ConversationMessage, { messageStatus } from "./conversation-message";
import ConversationReply from "./conversation-reply";
const filters: { value: InboxView; label: string }[] = [
  { value: "all", label: "All" },
  { value: "unread", label: "Unread" },
  { value: "drafts", label: "Drafts" },
  { value: "outbound", label: "Sent / logged" },
  { value: "scheduled", label: "Queued" },
  { value: "failed", label: "Needs attention" },
];
const icons = { EMAIL: Mail, WHATSAPP: MessageSquare, CALL: Phone, MEETING: CalendarDays };
const path = "/api/v1/communications/inbox";
function mergeRows(a: InboxRecord[], b: InboxRecord[]) {
  return [...new Map([...a, ...b].map((r) => [r.id, r])).values()];
}
export default function CommunicationInbox({
  initial,
  leadFilter,
  timezone,
  canSend,
  refreshVersion,
}: {
  initial: InboxPage;
  leadFilter?: string;
  timezone: string;
  canSend: boolean;
  refreshVersion: number;
}) {
  const [list, setList] = useState(initial),
    [search, setSearch] = useState(""),
    [view, setView] = useState<InboxView>("all"),
    [channel, setChannel] = useState<CommunicationChannel | "all">("all");
  const [loading, setLoading] = useState(false),
    [listError, setListError] = useState("");
  const [anchor, setAnchor] = useState<InboxRecord | null>(null),
    [detail, setDetail] = useState<InboxPage | null>(null),
    [detailLoading, setDetailLoading] = useState(false);
  const [reply, setReply] = useState<InboxRecord | "new" | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const dialog = useRef<HTMLDialogElement>(null),
    listSequence = useRef(0),
    detailSequence = useRef(0);
  const identity = { businessId: initial.businessId, userId: initial.userId };
  const fetchPage = useCallback(
    async (params: URLSearchParams) => {
      const r = await fetch(path + "?" + params.toString(), { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error?.message || "Could not load communications");
      const p = j.data as InboxPage;
      if (p.businessId !== initial.businessId || p.userId !== initial.userId)
        throw new Error("Workspace changed. Refresh the page.");
      return p;
    },
    [initial.businessId, initial.userId],
  );
  const loadList = useCallback(
    async (cursor?: string) => {
      const seq = ++listSequence.current;
      setLoading(true);
      setListError("");
      try {
        const params = new URLSearchParams({ view });
        if (search.trim()) params.set("q", search.trim());
        if (channel !== "all") params.set("channel", channel);
        if (leadFilter) params.set("leadId", leadFilter);
        if (cursor) params.set("cursor", cursor);
        const page = await fetchPage(params);
        if (seq === listSequence.current)
          setList((old) => ({
            ...page,
            rows: cursor ? mergeRows(old.rows, page.rows) : page.rows,
          }));
      } catch (e) {
        if (seq === listSequence.current)
          setListError(e instanceof Error ? e.message : "Could not load communications");
      } finally {
        if (seq === listSequence.current) setLoading(false);
      }
    },
    [view, search, channel, leadFilter, fetchPage],
  );
  useEffect(() => {
    const sequence = listSequence;
    const timer = window.setTimeout(() => void loadList(), 200);
    return () => {
      clearTimeout(timer);
      sequence.current++;
    };
  }, [loadList, refreshVersion]);
  async function loadThread(row: InboxRecord, cursor?: string) {
    const seq = ++detailSequence.current;
    setDetailLoading(true);
    setError("");
    try {
      const p = await fetchPage(
        new URLSearchParams({ thread: row.id, ...(cursor ? { cursor } : {}) }),
      );
      if (seq === detailSequence.current)
        setDetail((old) => ({ ...p, rows: cursor && old ? mergeRows(old.rows, p.rows) : p.rows }));
    } catch (e) {
      if (seq === detailSequence.current)
        setError(e instanceof Error ? e.message : "Could not load conversation");
    } finally {
      if (seq === detailSequence.current) setDetailLoading(false);
    }
  }
  function open(row: InboxRecord) {
    setAnchor(row);
    setDetail(null);
    setReply(null);
    setNotice("");
    setError("");
    if (!dialog.current?.open) dialog.current?.showModal();
    void loadThread(row);
  }
  function close() {
    detailSequence.current++;
    setAnchor(null);
    setReply(null);
    setError("");
    setDetail(null);
  }
  async function request(url: string, method: string, payload: unknown) {
    const r = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error?.message || "Could not save communication");
    return j.data;
  }
  async function mark(ids: string[], read: boolean) {
    if (!ids.length || busy) return;
    setBusy(true);
    setError("");
    try {
      // One bounded batch at a time, including only messages currently displayed.
      for (let i = 0; i < ids.length; i += 80)
        await request(path, "PATCH", { ...identity, ids: ids.slice(i, i + 80), read });
      const apply = (p: InboxPage) => ({
        ...p,
        rows: p.rows.map((r) => (ids.includes(r.id) ? { ...r, read } : r)),
      });
      setDetail((old) => (old ? apply(old) : old));
      setList(apply);
      void loadList();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update read status");
    } finally {
      setBusy(false);
    }
  }
  async function save(payload: Record<string, unknown>, method: "POST" | "PATCH") {
    if (!anchor || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await request("/api/v1/communications", method, payload);
      setReply(null);
      setNotice(
        payload.status === "QUEUED"
          ? "Email queued. Check delivery status."
          : payload.status === "CANCELLED"
            ? "Queued message cancelled."
            : payload.status === "DRAFT"
              ? "Draft saved."
              : "Reply logged.",
      );
      await Promise.all([loadThread(anchor), loadList()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save message");
    } finally {
      setBusy(false);
    }
  }
  const groups = groupConversations(list.rows);
  const messages = [...(detail?.rows ?? [])].sort(
    (a, b) =>
      Date.parse(a.providerTimestamp ?? a.createdAt) -
        Date.parse(b.providerTimestamp ?? b.createdAt) || a.id.localeCompare(b.id),
  );
  const unread = messages.filter((r) => !r.read && r.direction === "INBOUND").map((r) => r.id);
  return (
    <section className="card conversation-inbox" aria-label="Communication inbox">
      <header className="inbox-toolbar">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="heading text-lg flex gap-2 items-center">
              <Mail size={19} /> Inbox
            </h2>
            <p className="muted text-xs">
              Messages across your accessible leads. Grouped by channel and imported email thread.
            </p>
          </div>
          <button
            className="icon-btn"
            aria-label="Refresh inbox"
            disabled={loading}
            onClick={() => void loadList()}
          >
            <RefreshCw size={17} />
          </button>
        </div>
        {leadFilter && (
          <Link
            href="/communications"
            className="text-xs font-semibold text-teal-700 flex items-center gap-1"
          >
            <ArrowLeft size={14} /> All leads
          </Link>
        )}
        <div className="inbox-filters" aria-label="Inbox filters">
          {filters.map((f) => (
            <button
              key={f.value}
              className={"btn " + (view === f.value ? "btn-primary" : "btn-secondary")}
              aria-pressed={view === f.value}
              onClick={() => setView(f.value)}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="inbox-search">
          <div className="relative flex-1 min-w-0">
            <Search className="field-icon muted" size={16} />
            <input
              className="field field-with-icon"
              aria-label="Search conversations"
              placeholder="Search conversations…"
              value={search}
              maxLength={180}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <GlassSelect
            aria-label="Filter by channel"
            className="field w-auto"
            value={channel}
            onValueChange={(v) => setChannel(v as typeof channel)}
          >
            <option value="all">All channels</option>
            {communicationChannels.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </GlassSelect>
        </div>
      </header>
      <div className="inbox-list" aria-busy={loading}>
        {listError && (
          <p role="alert" className="p-4 text-sm text-rose-700">
            {listError}
          </p>
        )}
        {loading && groups.length === 0 && (
          <div className="p-5 space-y-3" aria-label="Loading conversations">
            {[1, 2, 3].map((i) => (
              <div key={i} className="skeleton h-14 rounded-lg" />
            ))}
          </div>
        )}
        {!loading && !groups.length && !listError && (
          <div className="inbox-empty">
            <Mail size={28} />
            <h3 className="font-semibold">No conversations found</h3>
            <p className="muted text-sm">Try a different filter or compose a new message.</p>
          </div>
        )}
        {groups.map((g) => {
          const r = g.latest,
            Icon = icons[r.channel as CommunicationChannel] ?? MessageSquare;
          const meta = r.providerMetadata as { attachments?: unknown[] } | null;
          return (
            <button
              className={"inbox-row" + (g.unread ? " inbox-row-unread" : "")}
              key={g.key}
              onClick={() => open(r)}
            >
              <Avatar name={r.lead.contact.name} />
              <span className="inbox-row-main">
                <span className="flex items-center gap-2">
                  <strong className="truncate text-sm">{r.lead.contact.name}</strong>
                  {g.unread > 0 && (
                    <span className="inbox-unread-dot" aria-label="Unread messages" />
                  )}
                </span>
                <span className="font-semibold text-xs truncate">
                  {r.subject || r.lead.title} {gmailThreadRef(r) ? " · Email thread" : ""}
                </span>
                <span className="truncate text-xs muted">{r.body}</span>
              </span>
              <span className="inbox-row-meta">
                <span className="inline-flex items-center gap-1">
                  <Icon size={14} />
                  {r.channel}
                </span>
                <span className="text-xs muted">
                  {formatDate(r.providerTimestamp ?? r.createdAt, timezone)}
                </span>
                <span className="flex items-center gap-1">
                  {meta?.attachments?.length ? <Paperclip size={13} /> : null}
                  <span className="pill bg-slate-100 capitalize">{messageStatus(r)}</span>
                  {g.count > 1 && <span className="text-xs muted">{g.count}</span>}
                </span>
              </span>
              <ChevronRight size={16} className="muted shrink-0" />
            </button>
          );
        })}
      </div>
      <footer className="inbox-footer">
        <span className="muted text-xs">
          {groups.length} conversations · {list.rows.length} matching messages loaded
        </span>
        {list.nextCursor && (
          <button
            className="btn btn-secondary"
            disabled={loading}
            onClick={() => void loadList(list.nextCursor!)}
          >
            Load older messages
          </button>
        )}
      </footer>
      <dialog
        ref={dialog}
        className="conversation-dialog glass-dialog"
        aria-label="Conversation details"
        onClose={close}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        {anchor && (
          <div className={"conversation-shell" + (reply ? " has-reply" : "")}>
            <header className="communication-dialog-header">
              <div className="flex items-center gap-2 min-w-0">
                <Avatar name={anchor.lead.contact.name} />
                <div className="min-w-0">
                  <h3 className="heading text-base truncate">{anchor.lead.contact.name}</h3>
                  <p className="text-xs muted truncate">
                    {anchor.lead.title} · {anchor.channel}
                  </p>
                </div>
              </div>
              <button
                className="icon-btn"
                aria-label="Close conversation"
                disabled={busy}
                onClick={() => dialog.current?.close()}
              >
                <X size={20} />
              </button>
            </header>
            <div className="conversation-toolbar">
              <Link
                href={"/leads/" + encodeURIComponent(anchor.leadId)}
                className="btn btn-secondary text-xs"
              >
                Open lead
              </Link>
              <button
                className="btn btn-secondary text-xs"
                disabled={busy || !unread.length}
                onClick={() => void mark(unread, true)}
              >
                <Check size={14} /> Mark loaded read
              </button>
              <button
                className="btn btn-primary text-xs"
                disabled={detailLoading || busy || Boolean(reply) || !detail}
                onClick={() => setReply("new")}
              >
                <Reply size={15} /> Reply
              </button>
            </div>
            {error && (
              <p role="alert" className="text-xs text-rose-700 px-4 py-2">
                {error}
              </p>
            )}
            {notice && (
              <p role="status" className="text-xs text-teal-700 px-4 py-2">
                {notice}
              </p>
            )}
            <div
              className="conversation-history"
              aria-label="Message history"
              aria-busy={detailLoading}
            >
              {detailLoading && !detail && (
                <div className="space-y-3">
                  <div className="skeleton h-20 rounded-lg" />
                  <div className="skeleton h-20 rounded-lg" />
                </div>
              )}
              {detail?.nextCursor && (
                <button
                  className="btn btn-secondary mx-auto mb-3"
                  disabled={detailLoading}
                  onClick={() => void loadThread(anchor, detail.nextCursor!)}
                >
                  Load earlier messages
                </button>
              )}
              {messages.map((r) => (
                <ConversationMessage
                  key={r.id}
                  row={r}
                  timezone={timezone}
                  userId={identity.userId}
                  busy={busy}
                  onRead={() => void mark([r.id], !r.read)}
                  onEdit={() => setReply(r)}
                  onCancel={() => {
                    if (window.confirm("Cancel this queued email before it is claimed?"))
                      void save(
                        { id: r.id, status: "CANCELLED", expectedUpdatedAt: r.updatedAt },
                        "PATCH",
                      );
                  }}
                />
              ))}
            </div>
            {reply && (
              <ConversationReply
                key={reply === "new" ? anchor.id : reply.id + reply.updatedAt}
                anchor={reply === "new" ? anchor : reply}
                draft={reply === "new" ? undefined : reply}
                timezone={timezone}
                canSend={canSend}
                busy={busy}
                close={() => setReply(null)}
                onSave={save}
              />
            )}
          </div>
        )}
      </dialog>
    </section>
  );
}
