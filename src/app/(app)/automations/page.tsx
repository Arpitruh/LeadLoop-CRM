import { notFound } from "next/navigation";
import { requirePageWorkspace } from "@/lib/page-workspace";
import { hasCapability } from "@/lib/permissions";
import { isDemoUser } from "@/lib/demo";
import { Heading } from "@/components/ui";
import AutomationPanel from "@/components/automation-panel";
export default async function Page() {
  const c = await requirePageWorkspace();
  if (!hasCapability(c.role, "manageAutomation")) notFound();
  const [rules, runs, members] = await Promise.all([
    c.db.automationRule.findMany({
      where: { businessId: c.businessId },
      orderBy: { createdAt: "desc" },
    }),
    c.db.automationRun.findMany({
      where: { businessId: c.businessId },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { rule: { select: { name: true } } },
    }),
    c.db.membership.findMany({
      where: { businessId: c.businessId },
      include: { user: { select: { id: true, name: true } } },
    }),
  ]);
  return (
    <>
      <Heading
        title="Workflow automation"
        subtitle="Build rules, schedule follow-ups and inspect executions."
      />
      <AutomationPanel
        rules={rules}
        runs={runs.map((r) => ({ ...r, runAt: r.runAt.toISOString() }))}
        users={members.map((m) => m.user)}
        demo={isDemoUser(c.user.id)}
      />
    </>
  );
}
