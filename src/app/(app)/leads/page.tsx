import { GlassSelect } from "@/components/glass-select";
import { hasCapability } from "@/lib/permissions";
import CsvImport from "@/components/csv-import";
import { isDemoUser } from "@/lib/demo";
import Link from "next/link";
import { Search, Plus, ChevronLeft, ChevronRight, Filter } from "lucide-react";
import { requirePageWorkspace } from "@/lib/page-workspace";
import { getFields, getPipelines, customFilter } from "@/lib/custom-crm-service";
import { visibleLeadWhere } from "@/lib/lead-service";
import { Heading, Empty, sourceName } from "@/components/ui";
import LeadGrid from "@/components/lead-grid";
import SavedViews from "@/components/saved-views";
import type { Prisma, Stage, LeadSource } from "@/generated/prisma/client";
import { stages, sources } from "@/lib/validation";
export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    stage?: string;
    source?: string;
    page?: string;
    assignee?: string;
    pipeline?: string;
    field?: string;
    fieldValue?: string;
  }>;
}) {
  const c = await requirePageWorkspace(),
    p = await searchParams;
  const business = await c.db.business.findUniqueOrThrow({ where: { id: c.businessId } });
  const page = Math.max(1, Math.min(100000, Number(p.page) || 1)),
    size = 25;
  const q = (p.q || "").slice(0, 100);
  const [pipelines, leadFields, contactFields] = await Promise.all([
    getPipelines(c.businessId),
    getFields(c.businessId, "LEAD"),
    getFields(c.businessId, "CONTACT"),
  ]);
  const fields = [...leadFields, ...contactFields];
  const selectedPipeline =
    p.pipeline === "standard" ? "" : pipelines.find((x) => x.id === p.pipeline)?.id;
  let fieldFilter: Prisma.LeadWhereInput = {},
    filterError = "";
  try {
    fieldFilter = customFilter(fields, p.field, p.fieldValue);
  } catch (e) {
    filterError = e instanceof Error ? e.message : "Invalid filter";
  }
  const where: Prisma.LeadWhereInput = {
    ...visibleLeadWhere(c.businessId, c.user.id, c.role),
    ...(p.pipeline && selectedPipeline !== undefined
      ? { pipelineId: selectedPipeline || null }
      : {}),
    ...fieldFilter,
    ...(p.stage && stages.includes(p.stage as Stage) ? { stage: p.stage as Stage } : {}),
    ...(p.source && sources.includes(p.source as LeadSource)
      ? { source: p.source as LeadSource }
      : {}),
    ...(hasCapability(c.role, "assign") && p.assignee
      ? { assignedToId: p.assignee === "unassigned" ? null : p.assignee }
      : {}),
    ...(q
      ? {
          OR: [
            { title: { contains: q, mode: "insensitive" } },
            { contact: { name: { contains: q, mode: "insensitive" } } },
            { contact: { phoneE164: { contains: q } } },
          ],
        }
      : {}),
  };
  const [leads, total, staff, views] = await Promise.all([
    c.db.lead.findMany({
      where,
      include: {
        contact: { include: { company: { select: { name: true } } } },
        tags: { include: { tag: { select: { name: true } } } },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * size,
      take: size,
    }),
    c.db.lead.count({ where }),
    c.db.membership.findMany({
      where: { businessId: c.businessId },
      include: { user: { select: { name: true } } },
    }),
    c.db.savedView.findMany({
      where: { businessId: c.businessId, userId: c.user.id },
      orderBy: { position: "asc" },
    }),
  ]);
  const query = (n: number) => {
    const s = new URLSearchParams();
    if (q) s.set("q", q);
    if (p.stage) s.set("stage", p.stage);
    if (p.source) s.set("source", p.source);
    if (p.assignee) s.set("assignee", p.assignee);
    if (p.pipeline) s.set("pipeline", p.pipeline);
    if (p.field) s.set("field", p.field);
    if (p.fieldValue) s.set("fieldValue", p.fieldValue);
    s.set("page", String(n));
    return `/leads?${s}`;
  };
  const filters = Object.fromEntries(
    Object.entries(p).filter(
      ([key, value]) => key !== "page" && typeof value === "string" && value.length > 0,
    ),
  ) as Record<string, string>;
  return (
    <>
      <Heading
        title="All leads"
        subtitle="Every conversation, opportunity, and next action in one place."
        action={
          <Link href="/leads/new" className="btn btn-primary">
            <Plus size={16} /> New lead
          </Link>
        }
      />
      {hasCapability(c.role, "importExport") && !isDemoUser(c.user.id) && (
        <CsvImport pipelines={pipelines} fields={leadFields} contacts={contactFields} />
      )}
      <SavedViews
        key={c.businessId + "-" + c.user.id}
        initial={views.map((v) => ({
          id: v.id,
          name: v.name,
          filters: v.filters as Record<string, string>,
        }))}
        filters={filters}
      />
      <div className="card p-4 mb-5">
        <form
          action="/leads"
          className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,150px)_minmax(0,150px)_minmax(0,150px)_auto] gap-3 items-end"
        >
          <div className="sm:col-span-2 xl:col-span-1 min-w-0">
            <label className="label" htmlFor="q">
              Search leads
            </label>
            <div className="relative">
              <Search size={17} aria-hidden="true" className="field-icon text-slate-400" />
              <input
                className="field field-with-icon"
                id="q"
                name="q"
                placeholder="Name, phone, opportunity..."
                defaultValue={q}
              />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="stage">
              Stage
            </label>
            <GlassSelect
              className="field"
              key={`stage-${p.stage ?? ""}`}
              id="stage"
              name="stage"
              defaultValue={p.stage || ""}
            >
              <option value="">All stages</option>
              {stages.map((s) => (
                <option key={s} value={s}>
                  {s.replaceAll("_", " ")}
                </option>
              ))}
            </GlassSelect>
          </div>
          <div>
            <label className="label" htmlFor="source">
              Source
            </label>
            <GlassSelect
              className="field"
              key={`source-${p.source ?? ""}`}
              id="source"
              name="source"
              defaultValue={p.source || ""}
            >
              <option value="">All sources</option>
              {sources.map((s) => (
                <option key={s} value={s}>
                  {sourceName[s]}
                </option>
              ))}
            </GlassSelect>
          </div>
          {hasCapability(c.role, "assign") ? (
            <div>
              <label className="label" htmlFor="assignee">
                Assigned to
              </label>
              <GlassSelect
                className="field"
                key={`assignee-${p.assignee ?? ""}`}
                id="assignee"
                name="assignee"
                defaultValue={p.assignee || ""}
              >
                <option value="">Anyone</option>
                <option value="unassigned">Unassigned</option>
                {staff.map((s) => (
                  <option key={s.userId} value={s.userId}>
                    {s.user.name}
                  </option>
                ))}
              </GlassSelect>
            </div>
          ) : (
            <span />
          )}
          <div>
            <label className="label" htmlFor="pipeline-filter">
              Pipeline
            </label>
            <GlassSelect
              className="field"
              key={`pipeline-filter-${p.pipeline ?? ""}`}
              id="pipeline-filter"
              name="pipeline"
              defaultValue={p.pipeline ?? ""}
            >
              <option value="">All pipelines</option>
              {pipelines.map((x) => (
                <option key={x.id} value={x.id || "standard"}>
                  {x.name}
                </option>
              ))}
            </GlassSelect>
          </div>
          {fields.length > 0 && (
            <>
              <div>
                <label className="label" htmlFor="field-filter">
                  Custom field
                </label>
                <GlassSelect
                  className="field"
                  name="field"
                  key={`field-filter-${p.field ?? ""}`}
                  id="field-filter"
                  defaultValue={p.field ?? ""}
                >
                  <option value="">Any field</option>
                  {fields.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.entity}: {f.label}
                    </option>
                  ))}
                </GlassSelect>
              </div>
              <div>
                <label className="label" htmlFor="field-value">
                  Exact value
                </label>
                <input
                  className="field"
                  id="field-value"
                  name="fieldValue"
                  placeholder="Text, date, number, true/false"
                  defaultValue={p.fieldValue ?? ""}
                />
              </div>
            </>
          )}
          <button className="btn btn-secondary min-h-[44px]">
            <Filter size={15} /> Apply
          </button>
        </form>
        {filterError && (
          <p role="alert" className="text-sm text-rose-700 mt-3">
            {filterError}
          </p>
        )}
      </div>
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <p className="font-bold text-sm">{total} leads</p>
          <p className="text-xs muted">
            Page {page} of {Math.max(1, Math.ceil(total / size))}
          </p>
        </div>
        {leads.length ? (
          <LeadGrid
            key={c.businessId + c.user.id + query(page)}
            preferenceScope={c.businessId + ":" + c.user.id}
            rows={leads}
            currency={business.currencyCode}
            timezone={business.timezone}
            pipelines={pipelines}
            staff={staff.map((s) => ({ id: s.userId, name: s.user.name }))}
            canAssign={hasCapability(c.role, "assign")}
            canArchive={hasCapability(c.role, "archive")}
          />
        ) : (
          <Empty
            title="No leads found"
            description="Try clearing filters or add a new enquiry."
            href="/leads/new"
            label="Add your first lead"
          />
        )}
        <div className="flex justify-between p-5 border-t border-slate-100">
          <Link
            aria-disabled={page === 1}
            className={`btn btn-secondary ${page === 1 ? "pointer-events-none opacity-40" : ""}`}
            href={query(Math.max(1, page - 1))}
          >
            <ChevronLeft size={16} /> Previous
          </Link>
          <Link
            aria-disabled={page * size >= total}
            className={`btn btn-secondary ${page * size >= total ? "pointer-events-none opacity-40" : ""}`}
            href={query(page + 1)}
          >
            Next <ChevronRight size={16} />
          </Link>
        </div>
      </div>
    </>
  );
}
