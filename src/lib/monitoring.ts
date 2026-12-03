import type { Workspace } from "@/lib/tenant";
import { ApiError } from "@/lib/api-error";
import {
  combineTotals,
  createTtlCache,
  emptyTotals,
  presentMetrics,
  utcHour,
  type MetricTotals,
} from "@/lib/monitoring-math";
import { readWorkerHeartbeats, workerNames } from "@/lib/worker-monitor";
import { webhooksConfigured } from "@/lib/webhook-transport";

const sums = {
  requests: true,
  clientErrors: true,
  serverErrors: true,
  totalMs: true,
  le100: true,
  le250: true,
  le500: true,
  le1000: true,
  le2500: true,
  gt2500: true,
} as const;
type Sums = {
  requests: number | null;
  clientErrors: number | null;
  serverErrors: number | null;
  totalMs: bigint | null;
  le100: number | null;
  le250: number | null;
  le500: number | null;
  le1000: number | null;
  le2500: number | null;
  gt2500: number | null;
};
type Aggregate = { _sum: Sums; _max: { maxMs: number | null; lastServerErrorAt: Date | null } };
function totals(row: Aggregate): MetricTotals {
  const s = row._sum;
  return {
    requests: s.requests ?? 0,
    clientErrors: s.clientErrors ?? 0,
    serverErrors: s.serverErrors ?? 0,
    totalMs: Number(s.totalMs ?? 0),
    maxMs: row._max.maxMs ?? 0,
    histogram: [
      s.le100 ?? 0,
      s.le250 ?? 0,
      s.le500 ?? 0,
      s.le1000 ?? 0,
      s.le2500 ?? 0,
      s.gt2500 ?? 0,
    ],
    lastServerErrorAt: row._max.lastServerErrorAt?.toISOString() ?? null,
  };
}
type QueueRow = {
  queue: string;
  outstanding: number;
  due: number;
  running: number;
  failed: number;
  oldestDueAt: Date | null;
};
async function readSnapshot(c: Workspace, hours: 24 | 168) {
  const now = new Date(),
    from = utcHour(new Date(now.getTime() - (hours - 1) * 3600000)),
    to = utcHour(now);
  const probeStart = performance.now();
  await c.db.$transaction((tx) => tx.$queryRaw`SELECT 1`);
  const dbMs = Math.round(performance.now() - probeStart);
  const [data, heartbeats] = await Promise.all([
    c.db.$transaction(
      async (tx) => {
        const where = { businessId: c.businessId, hour: { gte: from, lte: to } };
        const routes = await tx.apiMetricHour.groupBy({
          by: ["route", "method"],
          where,
          _sum: sums,
          _max: { maxMs: true, lastServerErrorAt: true },
        });
        const hourly = await tx.apiMetricHour.groupBy({
          by: ["hour"],
          where,
          _sum: sums,
          _max: { maxMs: true, lastServerErrorAt: true },
        });
        // One fixed SQL aggregation, explicit workspace predicate in every branch.
        const queues = await tx.$queryRaw<QueueRow[]>`
    SELECT 'Automations' AS queue,
     (count(*) FILTER (WHERE state='PENDING'))::int AS outstanding,
     (count(*) FILTER (WHERE state='PENDING' AND "runAt"<=(${now.toISOString()}::timestamptz AT TIME ZONE 'UTC')))::int AS due,
     0::int AS running,(count(*) FILTER (WHERE state='FAILED'))::int AS failed,
     min("runAt") FILTER (WHERE state='PENDING' AND "runAt"<=(${now.toISOString()}::timestamptz AT TIME ZONE 'UTC')) AS "oldestDueAt"
    FROM "AutomationRun" WHERE "businessId"=${c.businessId}
    UNION ALL
    SELECT 'Email delivery',
     (count(*) FILTER (WHERE status IN ('QUEUED','SENDING')))::int,
     (count(*) FILTER (WHERE (status='QUEUED' OR (status='SENDING' AND "leaseExpiresAt"<=(${now.toISOString()}::timestamptz AT TIME ZONE 'UTC'))) AND "nextAttemptAt"<=(${now.toISOString()}::timestamptz AT TIME ZONE 'UTC')))::int,
     (count(*) FILTER (WHERE status='SENDING' AND "leaseExpiresAt">(${now.toISOString()}::timestamptz AT TIME ZONE 'UTC')))::int,
     (count(*) FILTER (WHERE status IN ('FAILED','UNKNOWN')))::int,
     min("nextAttemptAt") FILTER (WHERE (status='QUEUED' OR (status='SENDING' AND "leaseExpiresAt"<=(${now.toISOString()}::timestamptz AT TIME ZONE 'UTC'))) AND "nextAttemptAt"<=(${now.toISOString()}::timestamptz AT TIME ZONE 'UTC'))
    FROM "Communication" WHERE "businessId"=${c.businessId} AND channel='EMAIL'
    UNION ALL
    SELECT 'Webhooks',
     (count(*) FILTER (WHERE status IN ('PENDING','SENDING')))::int,
     (count(*) FILTER (WHERE (status='PENDING' OR (status='SENDING' AND "leaseExpiresAt"<=(${now.toISOString()}::timestamptz AT TIME ZONE 'UTC'))) AND "nextAttemptAt"<=(${now.toISOString()}::timestamptz AT TIME ZONE 'UTC')))::int,
     (count(*) FILTER (WHERE status='SENDING' AND "leaseExpiresAt">(${now.toISOString()}::timestamptz AT TIME ZONE 'UTC')))::int,
     (count(*) FILTER (WHERE status='FAILED'))::int,
     min("nextAttemptAt") FILTER (WHERE (status='PENDING' OR (status='SENDING' AND "leaseExpiresAt"<=(${now.toISOString()}::timestamptz AT TIME ZONE 'UTC'))) AND "nextAttemptAt"<=(${now.toISOString()}::timestamptz AT TIME ZONE 'UTC'))
    FROM "WebhookDelivery" WHERE "businessId"=${c.businessId}
   `;
        return { routes, hourly, queues };
      },
      { isolationLevel: "RepeatableRead" },
    ),
    c.businessId.startsWith("demo-business-")
      ? Promise.resolve([])
      : readWorkerHeartbeats().catch(() => []),
  ]);
  const summary = presentMetrics(
    data.routes.reduce((acc, r) => combineTotals(acc, totals(r)), emptyTotals()),
  );
  const routes = data.routes
    .map((r) => ({ route: r.route, method: r.method, ...presentMetrics(totals(r)) }))
    .sort(
      (a, b) =>
        b.requests - a.requests ||
        a.route.localeCompare(b.route) ||
        a.method.localeCompare(b.method),
    );
  const timeMap = new Map(data.hourly.map((r) => [r.hour.toISOString(), totals(r)]));
  const trendMap = new Map<string, MetricTotals>();
  for (let i = 0; i < hours; i++) {
    const iso = new Date(from.getTime() + i * 3600000).toISOString(),
      label = hours === 24 ? iso.slice(0, 13) + ":00Z" : iso.slice(0, 10);
    trendMap.set(
      label,
      combineTotals(trendMap.get(label) ?? emptyTotals(), timeMap.get(iso) ?? emptyTotals()),
    );
  }
  const demo = c.businessId.startsWith("demo-business-"),
    cron = !!process.env.CRON_SECRET && process.env.CRON_SECRET.length >= 32;
  const workers = workerNames.map((name) => {
    const configured = demo || Boolean(cron && (name !== "webhooks" || webhooksConfigured()));
    const h = heartbeats.find((x) => x.name === name);
    const sample = demo ? new Date(now.getTime() - 3600000) : null;
    const startedAt = sample ?? h?.startedAt ?? null,
      finishedAt = sample ?? h?.finishedAt ?? null,
      lastSuccessfulAt = sample ?? h?.lastSuccessfulAt ?? null;
    const status = demo ? "COMPLETED" : (h?.status ?? "NO_RUN");
    const stale =
      !!startedAt &&
      (status === "RUNNING"
        ? now.getTime() - startedAt.getTime() > 10 * 60000
        : now.getTime() - startedAt.getTime() > 48 * 3600000);
    return {
      name,
      configured,
      status,
      stale,
      startedAt: startedAt?.toISOString() ?? null,
      finishedAt: finishedAt?.toISOString() ?? null,
      lastSuccessfulAt: lastSuccessfulAt?.toISOString() ?? null,
      durationMs: demo ? 1200 : (h?.durationMs ?? null),
    };
  });
  return {
    generatedAt: now.toISOString(),
    from: from.toISOString(),
    hours,
    demo,
    dbMs,
    summary,
    routes,
    trend: [...trendMap].map(([label, t]) => ({
      label,
      requests: t.requests,
      serverErrors: t.serverErrors,
      clientErrors: t.clientErrors,
    })),
    queues: data.queues.map((q) => ({
      ...q,
      oldestDueAt: q.oldestDueAt?.toISOString() ?? null,
      oldestDueMinutes: q.oldestDueAt
        ? Math.max(0, Math.floor((now.getTime() - q.oldestDueAt.getTime()) / 60000))
        : null,
    })),
    workers,
  };
}
export type MonitoringSnapshot = Awaited<ReturnType<typeof readSnapshot>>;
const cache = createTtlCache<MonitoringSnapshot>(15000, 128);
export function getMonitoringSnapshot(c: Workspace, hours: 24 | 168, fresh = false) {
  if (c.role !== "OWNER")
    throw new ApiError(403, "FORBIDDEN", "Only workspace owners can see operational monitoring");
  // Authorization is checked before any cache access; key includes tenant and range.
  return cache.get(JSON.stringify([c.businessId, hours]), () => readSnapshot(c, hours), fresh);
}
