"use client";
import { GlassSelect } from "@/components/glass-select";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw, Mail, MessageSquare, CheckCircle2 } from "lucide-react";
import CommunicationInbox from "./communication-inbox";
import { type InboxPage } from "@/lib/communication-inbox";
import { wallTimeToUtc } from "@/lib/calendar";
import { Plus, X } from "lucide-react";
type Lead = {
  id: string;
  title: string;
  contact: { name: string; templateConsent: boolean; hasPhone: boolean; consentEligible: boolean };
};
type Template = {
  name: string;
  language: string;
  body: string;
  parameterCount: number;
  version: string;
};
const channels = ["EMAIL", "CALL", "WHATSAPP", "MEETING"];
export default function CommunicationPanel({
  leads,
  initial,
  leadFilter,
  timezone,
  canSend,
  canWhatsApp,
  canGmail,
  canRefresh,
  canTemplates,
  canManageConsent,
}: {
  leads: Lead[];
  initial: InboxPage;
  leadFilter?: string;
  timezone: string;
  canSend: boolean;
  canWhatsApp: boolean;
  canGmail: boolean;
  canRefresh: boolean;
  canTemplates: boolean;
  canManageConsent: boolean;
}) {
  const [leadId, setLead] = useState(
      leads.find((l) => l.id === leadFilter)?.id ?? leads[0]?.id ?? "",
    ),
    [channel, setChannel] = useState("EMAIL"),
    [direction, setDirection] = useState("OUTBOUND"),
    [subject, setSubject] = useState(""),
    [body, setBody] = useState(""),
    [status, setStatus] = useState("LOGGED"),
    [schedule, setSchedule] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [nextPage, setNextPage] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const router = useRouter(),
    retry = useRef<{ key: string; id: string } | null>(null);
  const [templates, setTemplates] = useState<Template[]>([]),
    [catalogLoaded, setCatalogLoaded] = useState(false),
    [templateKey, setTemplateKey] = useState(""),
    [parameters, setParameters] = useState<string[]>([]),
    [consentSource, setConsentSource] = useState("");
  const selectedLead = leads.find((l) => l.id === leadId),
    selectedTemplate = templates.find((t) => t.name + ":" + t.language === templateKey);
  const templateMode = status === "SEND_TEMPLATE";
  const canQueue = canSend && channel === "EMAIL" && direction === "OUTBOUND";
  const canReply = canWhatsApp && channel === "WHATSAPP" && direction === "OUTBOUND";
  async function run(path: string, data: unknown, method = "POST") {
    const response = await fetch(path, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    const json = await response.json();
    if (!response.ok) throw Error(json.error?.message || "Unable to complete request");
    return json.data;
  }
  async function loadTemplates() {
    await act(async () => {
      const response = await fetch("/api/v1/communications/whatsapp/templates", {
        cache: "no-store",
      });
      const json = await response.json();
      if (!response.ok) throw Error(json.error?.message || "Unable to load templates");
      setTemplates(json.data);
      setCatalogLoaded(true);
      setTemplateKey("");
      setParameters([]);
    });
  }
  function chooseTemplate(key: string) {
    setTemplateKey(key);
    const t = templates.find((x) => x.name + ":" + x.language === key);
    setParameters(Array.from({ length: t?.parameterCount ?? 0 }, () => ""));
  }
  async function setOptIn(optedIn: boolean) {
    if (!selectedLead) return;
    if (
      optedIn &&
      !window.confirm(
        "Confirm that this contact explicitly opted in to WhatsApp messages at their current phone number.",
      )
    )
      return;
    await act(async () => {
      await run("/api/v1/communications/whatsapp/consent", {
        leadId,
        optedIn,
        ...(optedIn ? { source: consentSource } : {}),
      });
      setConsentSource("");
      setMessage(optedIn ? "WhatsApp opt-in recorded." : "WhatsApp opt-in revoked.");
    });
  }
  async function act(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await work();
      setRefreshVersion((v) => v + 1);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to complete request");
    } finally {
      setBusy(false);
    }
  }
  function changeChannel(value: string) {
    setChannel(value);
    setStatus("LOGGED");
  }
  function changeDirection(value: string) {
    setDirection(value);
    setStatus("LOGGED");
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (
      (status === "QUEUED" || status === "SEND_WHATSAPP" || templateMode) &&
      !window.confirm("Send this message to the selected consenting contact?")
    )
      return;
    await act(async () => {
      if (status === "SEND_WHATSAPP" || templateMode) {
        if (
          templateMode &&
          (!selectedTemplate || !selectedLead?.contact.templateConsent || !canTemplates)
        )
          throw Error("Choose an approved template and consenting contact");
        const payload = templateMode
          ? {
              leadId,
              template: {
                name: selectedTemplate!.name,
                language: selectedTemplate!.language,
                version: selectedTemplate!.version,
                parameters,
              },
            }
          : { leadId, body };
        const key = JSON.stringify(payload);
        if (retry.current?.key !== key) retry.current = { key, id: crypto.randomUUID() };
        const result = await run("/api/v1/communications/whatsapp", {
          ...payload,
          requestId: retry.current.id,
        });
        setMessage(
          result.status === "UNKNOWN"
            ? "Message outcome is unconfirmed. Check the timeline before attempting another send."
            : `WhatsApp status: ${result.status}`,
        );
        retry.current = null;
      } else {
        const plannedAt = schedule ? wallTimeToUtc(schedule, timezone) : undefined;
        if (schedule && !plannedAt) throw Error("Choose a valid time in the workspace time zone.");
        await run("/api/v1/communications", {
          leadId,
          channel,
          direction,
          subject,
          body,
          status,
          scheduledAt: plannedAt,
        });
        setMessage(
          status === "QUEUED"
            ? "Email queued; delivery status will be refreshed."
            : "Communication saved.",
        );
      }
      setBody("");
      setSubject("");
      setSchedule("");
      if (templateMode) chooseTemplate("");
      dialog.current?.close();
    });
  }
  function sync(kind: "gmail" | "delivery", more = false) {
    void act(async () => {
      const result = await run("/api/v1/communications/sync", {
        kind,
        ...(more && nextPage ? { pageToken: nextPage } : {}),
      });
      if (kind === "gmail") {
        setNextPage(result.nextPageToken);
        setMessage(
          `Gmail: ${result.imported} imported, ${result.skipped} skipped (duplicates or unmatched leads).`,
        );
      } else setMessage(`Delivery: ${result.checked} checked, ${result.updated} updated.`);
    });
  }
  return (
    <div className="space-y-5">
      <div className="flex justify-end">
        <button className="btn btn-primary" onClick={() => dialog.current?.showModal()}>
          <Plus size={16} /> Compose message
        </button>
      </div>
      <CommunicationInbox
        initial={initial}
        leadFilter={leadFilter}
        timezone={timezone}
        canSend={canSend}
        refreshVersion={refreshVersion}
      />
      <details className="card p-3">
        <summary className="cursor-pointer text-sm font-semibold">
          Connected channels &amp; delivery
        </summary>
        <section className="grid gap-3 md:grid-cols-3 mt-3">
          <div className="card p-4">
            <div className="flex items-center gap-2 font-semibold">
              <Mail size={18} className="text-teal-700" /> Email delivery
            </div>
            <p className="muted text-xs mt-2">
              {canSend ? "Notification transport configured" : "Manual logging available"}
            </p>
            {canRefresh && (
              <button
                className="btn btn-secondary mt-3"
                disabled={busy}
                onClick={() => sync("delivery")}
              >
                <RefreshCw size={15} /> Refresh statuses
              </button>
            )}
          </div>
          <div className="card p-4">
            <div className="flex items-center gap-2 font-semibold">
              <MessageSquare size={18} className="text-teal-700" /> WhatsApp Business
            </div>
            <p className="muted text-xs mt-2">
              {canWhatsApp
                ? "Cloud API connected. 24-hour replies and approved utility templates when configured."
                : "Manual logging; Cloud API not configured"}
            </p>
          </div>
          <div className="card p-4">
            <div className="flex items-center gap-2 font-semibold">
              <CheckCircle2 size={18} className="text-teal-700" /> Gmail inbox
            </div>
            <p className="muted text-xs mt-2">
              {canGmail
                ? "Sync labeled inbound text, email threads and attachment names to matching leads."
                : "Owner-managed Gmail sync is not available."}
            </p>
            {canGmail && (
              <div className="flex flex-wrap gap-2 mt-3">
                <button className="btn btn-secondary" disabled={busy} onClick={() => sync("gmail")}>
                  Sync latest
                </button>
                {nextPage && (
                  <button
                    className="btn btn-secondary"
                    disabled={busy}
                    onClick={() => sync("gmail", true)}
                  >
                    Next page
                  </button>
                )}
              </div>
            )}
          </div>
        </section>
      </details>
      {message && (
        <p role="status" className="rounded-lg bg-teal-50 text-teal-800 p-3 text-sm">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-lg bg-rose-50 text-rose-700 p-3 text-sm">
          {error}
        </p>
      )}
      <dialog
        className="communication-compose glass-dialog"
        ref={dialog}
        aria-labelledby="compose-title"
      >
        <div className="communication-dialog-header">
          <h2 className="heading text-lg" id="compose-title">
            Compose message
          </h2>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close composer"
            onClick={() => dialog.current?.close()}
          >
            <X size={20} />
          </button>
        </div>
        <section className="p-5">
          <h3 className="heading text-sm">Log a conversation or send a message</h3>
          <p className="muted text-xs mt-2">
            Save manual conversations, drafts, consent-checked email or WhatsApp replies. Only
            configured transports can send.
          </p>
          {error && (
            <p role="alert" className="text-sm text-rose-700 mt-2">
              {error}
            </p>
          )}
          <form className="grid sm:grid-cols-2 gap-3 mt-4" onSubmit={submit}>
            <label className="text-sm font-bold">
              Lead
              <GlassSelect
                className="field"
                required
                value={leadId}
                disabled={busy}
                onValueChange={(nextValue) => {
                  setLead(nextValue);
                  setConsentSource("");
                }}
              >
                <option value="">Select a lead</option>
                {leads.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.contact.name} · {l.title}
                  </option>
                ))}
              </GlassSelect>
            </label>
            <label className="text-sm font-bold">
              Channel
              <GlassSelect
                className="field"
                disabled={busy}
                value={channel}
                onValueChange={(nextValue) => changeChannel(nextValue)}
              >
                {channels.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </GlassSelect>
            </label>
            <label className="text-sm font-bold">
              Direction
              <GlassSelect
                className="field"
                value={direction}
                disabled={busy}
                onValueChange={(nextValue) => changeDirection(nextValue)}
              >
                <option>OUTBOUND</option>
                <option>INBOUND</option>
              </GlassSelect>
            </label>
            <label className="text-sm font-bold">
              Status
              <GlassSelect
                className="field"
                value={status}
                disabled={busy}
                onValueChange={(nextValue) => setStatus(nextValue)}
              >
                <option value="LOGGED">Logged</option>
                <option value="DRAFT">Draft</option>
                {canQueue && <option value="QUEUED">Queue email for delivery</option>}
                {canReply && <option value="SEND_WHATSAPP">Send WhatsApp reply</option>}
                {canReply && canTemplates && (
                  <option value="SEND_TEMPLATE">Send approved WhatsApp template</option>
                )}
              </GlassSelect>
            </label>
            {status !== "SEND_WHATSAPP" && !templateMode && (
              <>
                <label className="text-sm font-bold">
                  Subject
                  <input
                    className="field"
                    value={subject}
                    maxLength={180}
                    disabled={busy}
                    onChange={(e) => setSubject(e.target.value)}
                  />
                </label>
                <label className="text-sm font-bold">
                  Planned time ({timezone})
                  <input
                    className="field"
                    type="datetime-local"
                    value={schedule}
                    disabled={busy}
                    onChange={(e) => setSchedule(e.target.value)}
                  />
                </label>
              </>
            )}
            {status === "SEND_WHATSAPP" && (
              <p className="text-xs muted sm:col-span-2">
                A verified inbound message in the last 24 hours and contact consent are required.
                Outside this window use an approved utility template with explicit opt-in.
              </p>
            )}
            {templateMode && (
              <div className="sm:col-span-2 space-y-3 rounded-lg border p-4">
                <p className="text-sm font-semibold">Approved utility template</p>
                <p className="muted text-xs">
                  Only body-only positional utility templates verified by Meta are shown. A separate
                  WhatsApp opt-in is required.
                </p>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busy}
                  onClick={() => void loadTemplates()}
                >
                  {catalogLoaded ? "Refresh templates" : "Load approved templates"}
                </button>
                {catalogLoaded && !templates.length && (
                  <p className="muted text-sm">No supported approved templates found.</p>
                )}
                {templates.length > 0 && (
                  <label className="block text-sm font-bold">
                    Template
                    <GlassSelect
                      className="field"
                      required
                      value={templateKey}
                      disabled={busy}
                      onValueChange={(nextValue) => chooseTemplate(nextValue)}
                    >
                      <option value="">Choose template</option>
                      {templates.map((t) => (
                        <option key={t.name + ":" + t.language} value={t.name + ":" + t.language}>
                          {t.name} · {t.language}
                        </option>
                      ))}
                    </GlassSelect>
                  </label>
                )}
                {selectedTemplate && (
                  <>
                    <div className="grid sm:grid-cols-2 gap-2">
                      {parameters.map((p, i) => (
                        <label key={i} className="text-sm font-bold">
                          Parameter {i + 1}
                          <input
                            className="field"
                            required
                            maxLength={200}
                            value={p}
                            disabled={busy}
                            onChange={(e) =>
                              setParameters((old) =>
                                old.map((x, n) => (n === i ? e.target.value : x)),
                              )
                            }
                          />
                        </label>
                      ))}
                    </div>
                    <p className="whitespace-pre-wrap break-words rounded-lg bg-teal-50 p-3 text-sm">
                      {selectedTemplate.body.replace(
                        /\{\{(\d+)\}\}/g,
                        (_, n) => parameters[Number(n) - 1] || "[" + n + "]",
                      )}
                    </p>
                  </>
                )}
                <p className="text-xs font-semibold">
                  {selectedLead?.contact.templateConsent
                    ? "WhatsApp opt-in recorded"
                    : "WhatsApp opt-in missing — sending blocked"}
                </p>
              </div>
            )}
            {!templateMode && (
              <label className="text-sm font-bold sm:col-span-2">
                Message / notes
                <textarea
                  className="field communication-body-field"
                  required
                  rows={6}
                  maxLength={4000}
                  value={body}
                  disabled={busy}
                  onChange={(e) => setBody(e.target.value)}
                />
              </label>
            )}
            <button
              className="btn btn-primary"
              disabled={
                busy ||
                !leadId ||
                (templateMode &&
                  (!selectedLead?.contact.templateConsent ||
                    !selectedTemplate ||
                    parameters.some((p) => !p.trim())))
              }
            >
              {busy
                ? "Working…"
                : templateMode
                  ? "Send template"
                  : status === "SEND_WHATSAPP"
                    ? "Send reply"
                    : "Save communication"}
            </button>
          </form>
          {canManageConsent && selectedLead?.contact.hasPhone && (
            <div className="mt-5 border-t pt-4 space-y-2">
              <h3 className="font-semibold text-sm">WhatsApp contact permission</h3>
              <p className="muted text-xs">
                Owner-only: record a customer&apos;s explicit opt-in, not implied consent. Phone
                changes and opt-outs revoke it.
              </p>
              {selectedLead.contact.templateConsent ? (
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busy}
                  onClick={() => void setOptIn(false)}
                >
                  Revoke WhatsApp opt-in
                </button>
              ) : (
                <>
                  <label className="text-sm block">
                    Opt-in evidence / source
                    <input
                      className="field"
                      value={consentSource}
                      maxLength={160}
                      disabled={busy || !selectedLead.contact.consentEligible}
                      onChange={(e) => setConsentSource(e.target.value)}
                      placeholder="e.g. Signed form dated 28 Nov"
                    />
                  </label>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={
                      busy ||
                      !selectedLead.contact.consentEligible ||
                      consentSource.trim().length < 5
                    }
                    onClick={() => void setOptIn(true)}
                  >
                    Record explicit opt-in
                  </button>
                </>
              )}
            </div>
          )}
        </section>
      </dialog>
    </div>
  );
}
