import { requirePageWorkspace } from "@/lib/page-workspace";
import { visibleLeadWhere } from "@/lib/lead-service";
import { getPipelines } from "@/lib/custom-crm-service";
import { Heading } from "@/components/ui";
import KanbanBoard from "@/components/kanban-board";
import Link from "next/link";
export default async function BoardPage({
  searchParams,
}: {
  searchParams: Promise<{ pipeline?: string }>;
}) {
  const c = await requirePageWorkspace(),
    p = await searchParams;
  const pipelines = await getPipelines(c.businessId);
  const pipeline = pipelines.find((x) => x.id === (p.pipeline ?? "")) ?? pipelines[0];
  const [leads, business] = await Promise.all([
    c.db.lead.findMany({
      where: {
        ...visibleLeadWhere(c.businessId, c.user.id, c.role),
        pipelineId: pipeline.id || null,
      },
      select: {
        id: true,
        title: true,
        stage: true,
        pipelineStageId: true,
        valueMinor: true,
        currencyCode: true,
        contact: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 250,
    }),
    c.db.business.findUniqueOrThrow({ where: { id: c.businessId } }),
  ]);
  return (
    <>
      <Heading
        title="Sales pipeline"
        subtitle="Move opportunities forward, one conversation at a time."
      />
      <nav aria-label="Choose pipeline" className="flex flex-wrap gap-2 mb-5">
        {pipelines.map((x) => (
          <Link
            key={x.id}
            href={x.id ? `/board?pipeline=${encodeURIComponent(x.id)}` : "/board"}
            className={`btn ${x.id === pipeline.id ? "btn-primary" : "btn-secondary"}`}
          >
            {x.name}
          </Link>
        ))}
      </nav>
      <KanbanBoard
        key={pipeline.id}
        initial={leads.map((l) => ({ ...l, stage: l.pipelineStageId ?? l.stage }))}
        pipeline={pipeline}
        currency={business.currencyCode}
      />
    </>
  );
}
