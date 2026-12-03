import { AsyncLocalStorage } from "node:async_hooks";
type MetricContext = { businessId?: string };
export const metricContext = new AsyncLocalStorage<MetricContext>();
/** Called only after authentication and membership selection have succeeded. */
export function bindMetricWorkspace(businessId: string) {
  const current = metricContext.getStore();
  if (current && !current.businessId && !businessId.startsWith("demo-business-"))
    current.businessId = businessId;
}
