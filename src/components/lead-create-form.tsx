"use client";
import { GlassSelect } from "@/components/glass-select";
import { hasCapability, type WorkspaceRole } from "@/lib/permissions";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import CustomFields from "@/components/custom-fields";
import type { CustomValues, FieldView, PipelineView } from "@/lib/custom-crm";
import { sources } from "@/lib/validation";
import { sourceName } from "@/components/ui";
export default function LeadCreateForm({
  staff,
  role,
  currency,
  pipelines,
  leadFields,
  contactFields,
}: {
  pipelines: PipelineView[];
  leadFields: FieldView[];
  contactFields: FieldView[];
  staff: { userId: string; name: string }[];
  role: WorkspaceRole;
  currency: string;
}) {
  const router = useRouter();
  const [data, setData] = useState({
    name: "",
    phone: "",
    email: "",
    title: "",
    interest: "",
    source: "OTHER",
    assignedToId: "",
    value: "",
    dueAt: "",
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pipelineId, setPipelineId] = useState("");
  const [customValues, setCustomValues] = useState<CustomValues>({});
  const [contactCustomValues, setContactCustomValues] = useState<CustomValues>({});
  const set = (key: keyof typeof data, value: string) => setData((d) => ({ ...d, [key]: value }));
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const body = {
        ...data,
        pipelineId,
        customValues,
        contactCustomValues,
        source: data.source,
        valueMinor: data.value ? Math.round(Number(data.value) * 100) : undefined,
        assignedToId: data.assignedToId || undefined,
        dueAt: data.dueAt ? new Date(data.dueAt).toISOString() : undefined,
      };
      const r = await fetch("/api/v1/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const x = await r.json();
      if (!r.ok) throw new Error(x.error?.message || "Unable to create lead");
      router.push(`/leads/${x.data.id}`);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="max-w-4xl space-y-5">
      <div className="card p-4 sm:p-6 md:p-8">
        <div className="flex items-center gap-2 mb-6">
          <span className="h-8 w-8 rounded-lg bg-teal-50 text-teal-800 font-bold flex items-center justify-center">
            01
          </span>
          <h2 className="heading text-lg">Contact information</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="md:col-span-2">
            <label className="label" htmlFor="name">
              Full name *
            </label>
            <input
              id="name"
              className="field"
              required
              value={data.name}
              onChange={(e) => set("name", e.target.value)}
              placeholder="Customer or contact name"
            />
          </div>
          <div>
            <label className="label" htmlFor="phone">
              Phone number
            </label>
            <input
              id="phone"
              className="field"
              type="tel"
              value={data.phone}
              onChange={(e) => set("phone", e.target.value)}
              placeholder="+91 98765 43210"
            />
          </div>
          <div>
            <label className="label" htmlFor="email">
              Email address
            </label>
            <input
              id="email"
              type="email"
              className="field"
              value={data.email}
              onChange={(e) => set("email", e.target.value)}
              placeholder="contact@company.com"
            />
          </div>
        </div>
        <p className="text-xs muted mt-3">
          Phone or email is required. Existing contacts may be linked to a new opportunity. Custom
          contact values only apply to new contacts.
        </p>
        <div className="mt-5">
          <CustomFields
            fields={contactFields}
            values={contactCustomValues}
            onChange={setContactCustomValues}
            prefix="new-contact"
            enforceRequired={false}
          />
        </div>
      </div>
      <div className="card p-4 sm:p-6 md:p-8">
        <div className="flex items-center gap-2 mb-6">
          <span className="h-8 w-8 rounded-lg bg-teal-50 text-teal-800 font-bold flex items-center justify-center">
            02
          </span>
          <h2 className="heading text-lg">Opportunity details</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="md:col-span-2">
            <label className="label" htmlFor="title">
              Lead title *
            </label>
            <input
              id="title"
              className="field"
              required
              value={data.title}
              onChange={(e) => set("title", e.target.value)}
              placeholder="e.g. Corporate meal subscription"
            />
          </div>
          <div>
            <label className="label" htmlFor="pipeline">
              Pipeline
            </label>
            <GlassSelect
              className="field"
              id="pipeline"
              value={pipelineId}
              onValueChange={(nextValue) => setPipelineId(nextValue)}
            >
              {pipelines.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </GlassSelect>
          </div>
          <div>
            <label className="label" htmlFor="source">
              Lead source
            </label>
            <GlassSelect
              id="source"
              className="field"
              value={data.source}
              onValueChange={(nextValue) => set("source", nextValue)}
            >
              {sources.map((s) => (
                <option key={s} value={s}>
                  {sourceName[s]}
                </option>
              ))}
            </GlassSelect>
          </div>
          <div>
            <label className="label" htmlFor="value">
              Estimated value ({currency})
            </label>
            <input
              id="value"
              type="number"
              min="0"
              className="field"
              value={data.value}
              onChange={(e) => set("value", e.target.value)}
              placeholder="e.g. 15000"
            />
          </div>
          <div className="md:col-span-2">
            <label className="label" htmlFor="interest">
              Notes / interest
            </label>
            <textarea
              id="interest"
              className="field"
              rows={3}
              value={data.interest}
              onChange={(e) => set("interest", e.target.value)}
              placeholder="What is the customer looking for?"
            />
          </div>
          <div>
            <label className="label" htmlFor="assigned">
              Assign to
            </label>
            <GlassSelect
              id="assigned"
              className="field"
              value={data.assignedToId}
              onValueChange={(nextValue) => set("assignedToId", nextValue)}
              disabled={!hasCapability(role, "assign")}
            >
              <option value="">Myself by default</option>
              {staff.map((s) => (
                <option key={s.userId} value={s.userId}>
                  {s.name}
                </option>
              ))}
            </GlassSelect>
          </div>
          <div>
            <label className="label" htmlFor="due">
              First follow-up
            </label>
            <input
              id="due"
              className="field"
              type="datetime-local"
              value={data.dueAt}
              onChange={(e) => set("dueAt", e.target.value)}
            />
          </div>
        </div>
        <div className="mt-5">
          <CustomFields
            fields={leadFields}
            values={customValues}
            onChange={setCustomValues}
            prefix="new-lead"
          />
        </div>
      </div>
      {error && (
        <p role="alert" className="text-rose-700 text-sm rounded-lg bg-rose-50 p-3">
          {error}
        </p>
      )}
      <div className="flex flex-wrap justify-between gap-3">
        <Link href="/leads" className="btn btn-secondary">
          <ArrowLeft size={16} /> Cancel
        </Link>
        <button className="btn btn-primary" disabled={busy}>
          {busy ? "Creating…" : "Create lead"}
          <ArrowRight size={16} />
        </button>
      </div>
    </form>
  );
}
