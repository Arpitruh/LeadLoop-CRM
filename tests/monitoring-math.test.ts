import { describe, expect, it, vi } from "vitest";
import {
  combineTotals,
  createTtlCache,
  emptyTotals,
  latencyBucket,
  percentileBucket,
  presentMetrics,
  utcHour,
} from "@/lib/monitoring-math";

describe("aggregate monitoring", () => {
  it("uses consistent UTC hours and latency boundaries", () => {
    expect(utcHour(new Date("2026-11-29T23:59:59+05:30")).toISOString()).toBe(
      "2026-11-29T18:00:00.000Z",
    );
    expect([0, 100, 101, 250, 251, 500, 501, 1000, 1001, 2500, 2501].map(latencyBucket)).toEqual([
      0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5,
    ]);
    expect(percentileBucket([95, 0, 0, 0, 0, 5], 0.95)).toBe("≤100 ms");
    expect(percentileBucket([94, 0, 0, 0, 0, 6], 0.95)).toBe(">2500 ms");
    expect(presentMetrics(emptyTotals())).toMatchObject({
      averageMs: null,
      p95: null,
      serverErrorRate: null,
    });
  });
  it("combines counts and reports weighted averages, rates and latest errors", () => {
    const a = {
      ...emptyTotals(),
      requests: 2,
      clientErrors: 1,
      totalMs: 200,
      maxMs: 120,
      histogram: [1, 1, 0, 0, 0, 0],
    };
    const b = {
      ...emptyTotals(),
      requests: 1,
      serverErrors: 1,
      totalMs: 1100,
      maxMs: 1100,
      histogram: [0, 0, 0, 0, 1, 0],
      lastServerErrorAt: "2026-11-29T00:00:00Z",
    };
    expect(presentMetrics(combineTotals(a, b))).toMatchObject({
      requests: 3,
      clientErrors: 1,
      serverErrors: 1,
      averageMs: 433,
      maxMs: 1100,
      p95: "≤2500 ms",
      serverErrorRate: 33.33,
      lastServerErrorAt: b.lastServerErrorAt,
    });
  });
  it("isolates cache keys, coalesces loads, expires, bypasses and retries failures", async () => {
    let now = 0;
    const cache = createTtlCache<number>(15, 2, () => now);
    const load = vi.fn(async () => 1);
    expect(await Promise.all([cache.get("a", load), cache.get("a", load)])).toEqual([1, 1]);
    expect(load).toHaveBeenCalledTimes(1);
    expect(await cache.get("b", async () => 2)).toBe(2);
    expect(await cache.get("a", load)).toBe(1);
    expect(load).toHaveBeenCalledTimes(1);
    expect(await cache.get("a", async () => 3, true)).toBe(3);
    now = 16;
    expect(await cache.get("a", load)).toBe(1);
    expect(load).toHaveBeenCalledTimes(2);
    await expect(
      cache.get("c", async () => {
        throw Error("failed");
      }),
    ).rejects.toThrow("failed");
    expect(await cache.get("c", async () => 4)).toBe(4);
  });
});
