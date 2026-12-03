export const NOTIFICATION_LIMIT = 80;
export const TASKS_CHANGED = "leadloop:tasks-changed";
export type NotificationKind = "overdue" | "dueSoon" | "scheduled";
export type TaskNotification = {
  taskId: string;
  eventKey: string;
  kind: NotificationKind;
  title: string;
  contact: string;
  dueAt: string;
  leadId: string;
  read: boolean;
};
export type NotificationInbox = {
  businessId: string;
  userId: string;
  timezone: string;
  items: TaskNotification[];
  unread: number;
  truncated: boolean;
};
export const notificationLabels: Record<NotificationKind, string> = {
  overdue: "Overdue",
  dueSoon: "Due within 24 hours",
  scheduled: "Scheduled",
};
export function notificationKind(dueAt: Date, now: Date): NotificationKind {
  const remaining = dueAt.getTime() - now.getTime();
  return remaining <= 0 ? "overdue" : remaining <= 86400000 ? "dueSoon" : "scheduled";
}
export function notificationKey(task: { dueAt: Date; updatedAt: Date }, now: Date) {
  return (
    notificationKind(task.dueAt, now) +
    ":" +
    task.dueAt.toISOString() +
    ":" +
    task.updatedAt.toISOString()
  );
}
