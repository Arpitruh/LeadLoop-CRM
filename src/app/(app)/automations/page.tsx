import { notFound } from "next/navigation";
import { requirePageWorkspace } from "@/lib/page-workspace";
import { hasCapability } from "@/lib/permissions";
import { isDemoUser } from "@/lib/demo";
import { Heading } from "@/components/ui";
import AutomationPanel from "@/components/automation-panel";
import { readWorkflowDashboard } from "@/lib/automation-dashboard";
export default async function Page() {
  const c = await requirePageWorkspace();
  if (!hasCapability(c.role, "manageAutomation")) notFound();
  const [initial, members, tags, leads, business] = await Promise.all([
    readWorkflowDashboard(c.db, c.businessId),
    c.db.membership.findMany({
      where: { businessId: c.businessId },
      include: { user: { select: { id: true, name: true } } },
      orderBy: { createdAt: "asc" },
    }),
    c.db.tag.findMany({
      where: { businessId: c.businessId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
      take: 200,
    }),
    c.db.lead.findMany({
      where: { businessId: c.businessId, deletedAt: null },
      select: {
        id: true,
        title: true,
        contact: { select: { name: true } },
        stage: true,
        source: true,
      },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      take: 200,
    }),
    c.db.business.findUniqueOrThrow({
      where: { id: c.businessId },
      select: { timezone: true, currencyCode: true },
    }),
  ]);
  return (
    <>
      <Heading
        title="Workflow automation"
        subtitle="Connect triggers, conditions and actions; test workflows before enabling them."
      />
      <AutomationPanel
        key={c.businessId + ":" + c.user.id}
        workspaceId={c.businessId}
        userId={c.user.id}
        initial={initial}
        users={members.map((m) => m.user)}
        tags={tags}
        leads={leads.map((l) => ({
          id: l.id,
          title: l.title,
          name: l.contact.name,
          stage: l.stage,
          source: l.source,
        }))}
        currencyCode={business.currencyCode}
        timezone={business.timezone}
        demo={isDemoUser(c.user.id)}
      />
    </>
  );
}
