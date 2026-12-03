import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { hasCapability } from "@/lib/permissions";
import { requirePageWorkspace } from "@/lib/page-workspace";
import { Heading } from "@/components/ui";
import TasksList from "@/components/tasks-list";
export default async function TasksPage() {
  const c = await requirePageWorkspace();
  const [tasks, business] = await Promise.all([
    c.db.leadTask.findMany({
      where: {
        businessId: c.businessId,
        lead: {
          deletedAt: null,
          ...(!hasCapability(c.role, "readAll") ? { assignedToId: c.user.id } : {}),
        },
        ...(!hasCapability(c.role, "readAll") ? { assignedToId: c.user.id } : {}),
      },
      include: { lead: { select: { title: true, contact: { select: { name: true } } } } },
      orderBy: { dueAt: "asc" },
      take: 250,
    }),
    c.db.business.findUniqueOrThrow({ where: { id: c.businessId } }),
  ]);
  return (
    <>
      <Heading
        title="Follow-up tasks"
        subtitle="Stay close to every customer, without letting deadlines slip."
        action={
          <Link className="btn btn-secondary" href="/calendar">
            <CalendarDays size={16} /> Calendar view
          </Link>
        }
      />
      <TasksList initial={tasks} timezone={business.timezone} />
    </>
  );
}
