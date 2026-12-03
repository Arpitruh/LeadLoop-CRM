export const latencyBounds = [100, 250, 500, 1000, 2500] as const;
export function latencyBucket(ms: number) {
  const index = latencyBounds.findIndex((n) => ms <= n);
  return index < 0 ? 5 : index;
}
export function utcHour(date: Date) {
  return new Date(Math.floor(date.getTime() / 3600000) * 3600000);
}
export function percentileBucket(histogram: number[], percentile: number) {
  const count = histogram.reduce((s, n) => s + n, 0);
  if (!count) return null;
  const target = Math.ceil(count * percentile);
  let cumulative = 0;
  for (let i = 0; i < histogram.length; i++) {
    cumulative += histogram[i];
    if (cumulative >= target) return i === 5 ? ">2500 ms" : "≤" + latencyBounds[i] + " ms";
  }
  return null;
}
export type MetricTotals = {
  requests: number;
  clientErrors: number;
  serverErrors: number;
  totalMs: number;
  maxMs: number;
  histogram: number[];
  lastServerErrorAt: string | null;
};
export const emptyTotals = (): MetricTotals => ({
  requests: 0,
  clientErrors: 0,
  serverErrors: 0,
  totalMs: 0,
  maxMs: 0,
  histogram: [0, 0, 0, 0, 0, 0],
  lastServerErrorAt: null,
});
export function combineTotals(a: MetricTotals, b: MetricTotals): MetricTotals {
  return {
    requests: a.requests + b.requests,
    clientErrors: a.clientErrors + b.clientErrors,
    serverErrors: a.serverErrors + b.serverErrors,
    totalMs: a.totalMs + b.totalMs,
    maxMs: Math.max(a.maxMs, b.maxMs),
    histogram: a.histogram.map((v, i) => v + (b.histogram[i] ?? 0)),
    lastServerErrorAt:
      [a.lastServerErrorAt, b.lastServerErrorAt]
        .filter((s): s is string => !!s)
        .sort()
        .at(-1) ?? null,
  };
}
export function presentMetrics(total: MetricTotals) {
  return {
    ...total,
    averageMs: total.requests ? Math.round(total.totalMs / total.requests) : null,
    p95: percentileBucket(total.histogram, 0.95),
    serverErrorRate: total.requests
      ? Math.round((total.serverErrors / total.requests) * 10000) / 100
      : null,
  };
}
/** Bounded per-instance TTL cache. Callers authenticate before looking up any
 * workspace key; this intentionally does not cache authorization decisions. */
export function createTtlCache<T>(ttlMs: number, maxEntries: number, clock = () => Date.now()) {
  const entries = new Map<string, { expires: number; value: Promise<T>; pending: boolean }>();
  return {
    async get(key: string, loader: () => Promise<T>, fresh = false) {
      const existing = entries.get(key);
      if (existing && (existing.pending || (!fresh && existing.expires > clock())))
        return existing.value;
      if (existing) entries.delete(key);
      for (const [k, entry] of entries)
        if (!entry.pending && entry.expires <= clock()) entries.delete(k);
      while (entries.size >= maxEntries) {
        const first = entries.keys().next().value;
        if (first === undefined) break;
        entries.delete(first);
      }
      const entry = {
        expires: clock() + ttlMs,
        value: Promise.resolve().then(loader),
        pending: true,
      };
      entries.set(key, entry);
      try {
        const result = await entry.value;
        entry.pending = false;
        entry.expires = clock() + ttlMs;
        return result;
      } catch (error) {
        if (entries.get(key) === entry) entries.delete(key);
        throw error;
      }
    },
  };
}
