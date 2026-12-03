import { Prisma } from "@/generated/prisma/client";
import type { TenantDb } from "@/lib/tenant-db";
import type { PolicyContext } from "@/lib/policy";
import { visibleTaskWhere } from "@/lib/task-scope";
import {
  NOTIFICATION_LIMIT,
  notificationKey,
  notificationKind,
  type NotificationInbox,
  type TaskNotification,
} from "@/lib/task-notifications";
import { ApiError } from "@/lib/api-error";

async function readInbox(
  tx: Prisma.TransactionClient,
  context: PolicyContext,
  now: Date,
): Promise<NotificationInbox> {
  const { businessId, userId } = context;
  const business = await tx.business.findUniqueOrThrow({
    where: { id: businessId },
    select: { timezone: true },
  });
  // Current, assigned, accessible tasks only. Archived/complete/reassigned tasks
  // disappear without copying CRM content into a separate notification ledger.
  const tasks = await tx.leadTask.findMany({
    where: { ...visibleTaskWhere(context, true), status: "OPEN" },
    orderBy: [{ dueAt: "asc" }, { id: "asc" }],
    take: NOTIFICATION_LIMIT + 1,
    select: {
      id: true,
      title: true,
      leadId: true,
      dueAt: true,
      updatedAt: true,
      lead: { select: { contact: { select: { name: true } } } },
      notificationReceipts: { where: { businessId, userId }, select: { eventKey: true } },
    },
  });
  const items: TaskNotification[] = tasks.slice(0, NOTIFICATION_LIMIT).map((task) => {
    const eventKey = notificationKey(task, now);
    return {
      taskId: task.id,
      eventKey,
      kind: notificationKind(task.dueAt, now),
      title: task.title,
      contact: task.lead.contact.name,
      dueAt: task.dueAt.toISOString(),
      leadId: task.leadId,
      read: task.notificationReceipts.some((receipt) => receipt.eventKey === eventKey),
    };
  });
  return {
    businessId,
    userId,
    timezone: business.timezone,
    items,
    unread: items.filter((item) => !item.read).length,
    truncated: tasks.length > NOTIFICATION_LIMIT,
  };
}
export function getNotifications(db: TenantDb, context: PolicyContext, now = new Date()) {
  return db.$transaction((tx) => readInbox(tx, context, now));
}
export async function setNotificationRead(
  db: TenantDb,
  context: PolicyContext,
  entries: { taskId: string; eventKey: string }[],
  read: boolean,
  now = new Date(),
) {
  return db.$transaction(async (tx) => {
    const current = await readInbox(tx, context, now);
    const keys = new Map(current.items.map((item) => [item.taskId, item.eventKey]));
    // A deadline or assignment may have changed since rendering. Never write
    // a receipt for a different event or a task the principal cannot see.
    if (entries.some((entry) => keys.get(entry.taskId) !== entry.eventKey))
      throw new ApiError(
        409,
        "STALE_NOTIFICATIONS",
        "Notifications changed. Refresh and try again.",
      );
    const unique = [...new Map(entries.map((entry) => [entry.taskId, entry])).values()];
    if (read) {
      await tx.$executeRaw(Prisma.sql`INSERT INTO "TaskNotificationReceipt" ("businessId","userId","taskId","eventKey","readAt")
        VALUES ${Prisma.join(unique.map((entry) => Prisma.sql`(${context.businessId},${context.userId},${entry.taskId},${entry.eventKey},${now})`))}
        ON CONFLICT ("businessId","userId","taskId") DO UPDATE SET "eventKey"=EXCLUDED."eventKey","readAt"=EXCLUDED."readAt"`);
    } else {
      await tx.taskNotificationReceipt.deleteMany({
        where: {
          businessId: context.businessId,
          userId: context.userId,
          OR: unique.map((entry) => ({ taskId: entry.taskId, eventKey: entry.eventKey })),
        },
      });
    }
    return readInbox(tx, context, now);
  });
}
