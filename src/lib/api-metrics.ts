import { after } from "next/server";
import { tenantDb } from "@/lib/tenant-db";
import { metricContext } from "@/lib/metric-context";
import { latencyBucket, utcHour } from "@/lib/monitoring-math";

export async function recordApiMetric(
  businessId: string,
  route: string,
  method: string,
  status: number,
  duration: number,
  now = new Date(),
) {
  if (businessId.startsWith("demo-business-")) return;
  // Only developer-authored template labels, never a request URL, path parameter,
  // query string, principal, token, exception message, or request/response body.
  if (
    !/^\/api\/v1\/[a-z0-9/_\-\[\]]{1,120}$/.test(route) ||
    !["GET", "POST", "PATCH", "PUT", "DELETE"].includes(method)
  )
    throw Error("Invalid metric label");
  const ms = Math.min(600000, Math.max(0, Math.round(duration))),
    bucket = latencyBucket(ms);
  const clientError = status >= 400 && status < 500 ? 1 : 0,
    serverError = status >= 500 ? 1 : 0;
  const histogram = Array.from({ length: 6 }, (_, i) => (i === bucket ? 1 : 0));
  await tenantDb(businessId).$transaction(
    (tx) => tx.$executeRaw`
  INSERT INTO "ApiMetricHour" ("businessId","hour",route,method,requests,"clientErrors","serverErrors","totalMs","maxMs",le100,le250,le500,le1000,le2500,gt2500,"lastServerErrorAt")
  VALUES (${businessId},${utcHour(now)},${route},${method},1,${clientError},${serverError},${BigInt(ms)},${ms},${histogram[0]},${histogram[1]},${histogram[2]},${histogram[3]},${histogram[4]},${histogram[5]},${serverError ? now : null})
  ON CONFLICT ("businessId","hour",route,method) DO UPDATE SET
   requests="ApiMetricHour".requests+1,"clientErrors"="ApiMetricHour"."clientErrors"+EXCLUDED."clientErrors",
   "serverErrors"="ApiMetricHour"."serverErrors"+EXCLUDED."serverErrors","totalMs"="ApiMetricHour"."totalMs"+EXCLUDED."totalMs",
   "maxMs"=GREATEST("ApiMetricHour"."maxMs",EXCLUDED."maxMs"),
   le100="ApiMetricHour".le100+EXCLUDED.le100,le250="ApiMetricHour".le250+EXCLUDED.le250,le500="ApiMetricHour".le500+EXCLUDED.le500,
   le1000="ApiMetricHour".le1000+EXCLUDED.le1000,le2500="ApiMetricHour".le2500+EXCLUDED.le2500,gt2500="ApiMetricHour".gt2500+EXCLUDED.gt2500,
   "lastServerErrorAt"=GREATEST("ApiMetricHour"."lastServerErrorAt",EXCLUDED."lastServerErrorAt")
 `,
  );
}
let lastWarning = 0;
async function safelyRecord(...args: Parameters<typeof recordApiMetric>) {
  try {
    await recordApiMetric(...args);
  } catch {
    const now = Date.now();
    if (now - lastWarning > 60000) {
      lastWarning = now;
      console.warn("[monitoring] API metric persistence unavailable");
    }
  }
}
/** Best-effort measurement after response completion. Auth failures before
 * scope selection are deliberately not attributed to a workspace. */
export function withApiMetrics<A extends unknown[], R extends Response>(
  route: string,
  method: string,
  handler: (...args: A) => Promise<R>,
) {
  return (...args: A): Promise<R> =>
    metricContext.run({}, async () => {
      const started = performance.now();
      let status = 500;
      let response: R | undefined;
      try {
        response = await handler(...args);
        status = response.status;
        return response;
      } finally {
        const elapsed = Math.round(performance.now() - started);
        if (response)
          try {
            response.headers.append("Server-Timing", "app;dur=" + elapsed);
          } catch {
            /* immutable response */
          }
        const businessId = metricContext.getStore()?.businessId;
        if (businessId) {
          const finishedAt = new Date();
          const task = () => safelyRecord(businessId, route, method, status, elapsed, finishedAt);
          // Direct invocation in local integration tests has no Next request context.
          try {
            after(task);
          } catch {
            await task();
          }
        }
      }
    });
}
