import { hasCapability } from "@/lib/permissions";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Phone, Mail, CalendarDays, UserRound, Clock3 } from "lucide-react";
import { canAccessLead } from "@/lib/tenant";
import { requirePageWorkspace } from "@/lib/page-workspace";
import { StagePill, formatDate, formatMoney, sourceName, Avatar } from "@/components/ui";
import { getPipelines, getFields } from "@/lib/custom-crm-service";
import { readValues } from "@/lib/custom-crm";
import LeadDetailActions from "@/components/lead-detail-actions";
import RecordTimeline from "@/components/record-timeline";
import ContactEdit from "@/components/contact-edit";
export default async function LeadPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ note?: string }>;
}) {
  const c = await requirePageWorkspace(),
    { id } = await params;
  const lead = await c.db.lead.findFirst({
    where: { id, businessId: c.businessId, deletedAt: null },
    include: {
      contact: true,
      notes: { orderBy: { createdAt: "desc" }, take: 50 },
      events: { orderBy: { createdAt: "desc" }, take: 50 },
      tasks: {
        where: !hasCapability(c.role, "readAll") ? { assignedToId: c.user.id } : {},
        orderBy: { dueAt: "asc" },
      },
    },
  });
  if (!lead || !canAccessLead(c, lead)) notFound();
  const noteId = (await searchParams).note;
  const focusedNote =
    typeof noteId === "string" && !lead.notes.some((n) => n.id === noteId)
      ? await c.db.note.findFirst({
          where: { id: noteId.slice(0, 200), leadId: id, businessId: c.businessId },
        })
      : null;
  const [business, staff] = await Promise.all([
    c.db.business.findUniqueOrThrow({ where: { id: c.businessId } }),
    c.db.membership.findMany({
      where: { businessId: c.businessId },
      include: { user: { select: { name: true } } },
    }),
  ]);
  const [pipelines, leadFields, contactFields] = await Promise.all([
    getPipelines(c.businessId),
    getFields(c.businessId, "LEAD"),
    getFields(c.businessId, "CONTACT"),
  ]);
  const pipeline = pipelines.find((p) => p.id === (lead.pipelineId ?? "")) ?? pipelines[0];
  const stageLabel = pipeline.stages.find(
    (s) => s.id === (lead.pipelineStageId ?? lead.stage),
  )?.label;
  const staffById = Object.fromEntries(staff.map((s) => [s.userId, s.user.name]));
  // A staff member can access the lead, but tasks delegated to another person
  // must not appear in their follow-up worklist or lead detail.
  const visibleTasks = hasCapability(c.role, "readAll")
    ? lead.tasks
    : lead.tasks.filter((t) => t.assignedToId === c.user.id);
  return (
    <>
      <Link
        href="/leads"
        className="inline-flex gap-2 items-center text-xs font-bold text-slate-600 hover:text-teal-700 mb-5"
      >
        <ArrowLeft size={15} /> Back to leads
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-7">
        <div>
          <div className="flex gap-3 items-center mb-2">
            <h1 className="heading text-3xl">{lead.contact.name}</h1>
            <StagePill stage={lead.stage} />
            {lead.pipelineId && (
              <span className="pill bg-teal-50 text-teal-800">
                {pipeline.name} · {stageLabel}
              </span>
            )}
          </div>
          <p className="muted text-sm">
            {lead.title} · Added {formatDate(lead.createdAt, business.timezone)}
          </p>
        </div>
        <span className="pill bg-slate-100 text-slate-700">{sourceName[lead.source]}</span>
      </div>
      <div className="grid xl:grid-cols-[minmax(0,1.6fr)_minmax(290px,1fr)] gap-5">
        <div className="space-y-5">
          <div className="card p-6">
            <h2 className="heading text-lg mb-5">Contact & opportunity</h2>
            <div className="flex gap-3 items-center mb-5">
              <Avatar name={lead.contact.name} />
              <div>
                <p className="font-bold text-sm">{lead.contact.name}</p>
                <p className="text-xs muted">Contact details</p>
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-5">
              <div className="flex gap-3">
                <Phone size={16} className="text-slate-400 mt-1" />
                <div>
                  <p className="label">Phone</p>
                  <p className="text-sm">{lead.contact.phoneE164 || "Not provided"}</p>
                </div>
              </div>
              <div className="flex gap-3">
                <Mail size={16} className="text-slate-400 mt-1" />
                <div>
                  <p className="label">Email</p>
                  <p className="text-sm break-all">{lead.contact.email || "Not provided"}</p>
                </div>
              </div>
              <div className="flex gap-3">
                <UserRound size={16} className="text-slate-400 mt-1" />
                <div>
                  <p className="label">Assigned to</p>
                  <p className="text-sm">
                    {lead.assignedToId
                      ? staffById[lead.assignedToId] || "Former member"
                      : "Unassigned"}
                  </p>
                </div>
              </div>
              <div className="flex gap-3">
                <CalendarDays size={16} className="text-slate-400 mt-1" />
                <div>
                  <p className="label">Estimated value</p>
                  <p className="text-sm font-bold">
                    {lead.valueMinor === null
                      ? "Not set"
                      : formatMoney(lead.valueMinor, business.currencyCode)}
                  </p>
                </div>
              </div>
            </div>
            {contactFields.length > 0 && (
              <div className="grid sm:grid-cols-2 gap-4 mt-5">
                {contactFields.map((f) => (
                  <div key={f.id}>
                    <p className="label">{f.label}</p>
                    <p className="text-sm">
                      {String(readValues(lead.contact.customValues)[f.id] ?? "—")}
                    </p>
                  </div>
                ))}
              </div>
            )}
            {lead.interest && (
              <div className="bg-slate-50 rounded-xl p-4 text-sm mt-5">
                <p className="label mb-2">Interest / context</p>
                {lead.interest}
              </div>
            )}
            {lead.lostReason && (
              <p className="text-sm text-rose-700 mt-4">Lost reason: {lead.lostReason}</p>
            )}
          </div>
          <section className="card p-6">
            <h2 className="heading text-lg mb-5">
              Follow-up tasks <span className="text-sm muted">({visibleTasks.length})</span>
            </h2>
            {visibleTasks.length ? (
              <div className="space-y-3">
                {visibleTasks.map((t) => (
                  <div
                    className="flex gap-3 items-start border border-slate-100 rounded-xl p-4"
                    key={t.id}
                  >
                    <Clock3
                      size={17}
                      className={t.status === "DONE" ? "text-teal-600" : "text-amber-600"}
                    />
                    <div className="flex-1">
                      <p className="font-semibold text-sm">{t.title}</p>
                      <p className="text-xs muted mt-1">
                        {formatDate(t.dueAt, business.timezone)} ·{" "}
                        {t.status === "DONE" ? "Completed" : "Open"}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm muted">No tasks scheduled yet. Add one using the panel.</p>
            )}
          </section>
          <section className="card p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
              <h2 className="heading text-lg">Record timeline</h2>
              <Link
                href={"/communications?lead=" + encodeURIComponent(lead.id)}
                className="btn btn-secondary text-xs"
              >
                <Mail size={15} /> Conversations
              </Link>
            </div>
            <RecordTimeline
              notes={focusedNote ? [...lead.notes, focusedNote] : lead.notes}
              events={lead.events}
              tasks={visibleTasks}
              timezone={business.timezone}
            />
          </section>
        </div>
        <div className="space-y-5">
          <LeadDetailActions
            pipelines={pipelines}
            fields={leadFields}
            customValues={readValues(lead.customValues)}
            lead={{
              id: lead.id,
              title: lead.title,
              stage: lead.stage,
              pipelineId: lead.pipelineId,
              pipelineStageId: lead.pipelineStageId,
              interest: lead.interest,
              assignedToId: lead.assignedToId,
              valueMinor: lead.valueMinor,
            }}
            role={c.role}
            currencyCode={business.currencyCode}
            timezone={business.timezone}
            staff={staff.map((s) => ({ userId: s.userId, name: s.user.name }))}
          />
          {hasCapability(c.role, "editContacts") && (
            <ContactEdit
              contact={lead.contact}
              fields={contactFields}
              initialValues={readValues(lead.contact.customValues)}
            />
          )}
        </div>
      </div>
    </>
  );
}
