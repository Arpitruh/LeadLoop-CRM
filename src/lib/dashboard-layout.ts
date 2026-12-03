export const dashboardWidgets = [
  { id: "metrics", label: "Key metrics", wide: true },
  { id: "funnel", label: "Pipeline funnel", wide: false },
  { id: "revenue", label: "Revenue trend", wide: false },
  { id: "followups", label: "Upcoming follow-ups", wide: false },
  { id: "snapshot", label: "Sales snapshot", wide: false },
  { id: "recent", label: "Recent leads", wide: true },
] as const;
export type WidgetId = (typeof dashboardWidgets)[number]["id"];
export type DashboardPreference = { order: WidgetId[]; hidden: WidgetId[] };
const ids: WidgetId[] = dashboardWidgets.map((widget) => widget.id);

export function normalizeDashboard(value: unknown): DashboardPreference {
  const raw = value && typeof value === "object" ? (value as Partial<DashboardPreference>) : {};
  const order = Array.isArray(raw.order)
    ? [...new Set(raw.order.filter((id) => ids.includes(id)))]
    : [];
  const hidden = ids.filter((id) => Array.isArray(raw.hidden) && raw.hidden.includes(id));
  return {
    order: [...order, ...ids.filter((id) => !order.includes(id))],
    hidden: hidden.length === ids.length ? [] : hidden,
  };
}
export function moveWidget(
  preference: DashboardPreference,
  from: WidgetId,
  to: WidgetId,
): DashboardPreference {
  const order = [...preference.order];
  const source = order.indexOf(from);
  const destination = order.indexOf(to);
  if (source < 0 || destination < 0 || source === destination) return preference;
  order.splice(source, 1);
  order.splice(destination, 0, from);
  return { ...preference, order };
}
