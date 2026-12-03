import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";

export const workerNames = ["automation", "webhooks"] as const;
type WorkerName = (typeof workerNames)[number];
export async function runMonitoredWorker<T>(name: WorkerName, run: () => Promise<T>) {
  const runId = randomUUID(),
    startedAt = new Date(),
    started = performance.now();
  try {
    await prisma.workerHeartbeat.upsert({
      where: { name },
      create: { name, runId, startedAt, status: "RUNNING" },
      update: { runId, startedAt, status: "RUNNING", finishedAt: null, durationMs: null },
    });
  } catch {
    console.warn("[monitoring] Worker heartbeat unavailable");
  }
  let success = false;
  try {
    const result = await run();
    success = true;
    return result;
  } finally {
    const now = new Date();
    try {
      await prisma.workerHeartbeat.updateMany({
        where: { name, runId },
        data: {
          status: success ? "COMPLETED" : "FAILED",
          finishedAt: now,
          durationMs: Math.min(2147483647, Math.round(performance.now() - started)),
          ...(success ? { lastSuccessfulAt: now } : {}),
        },
      });
    } catch {
      console.warn("[monitoring] Worker heartbeat completion unavailable");
    }
  }
}
export async function pruneApiMetrics(now = new Date()) {
  try {
    await prisma.apiMetricHour.deleteMany({
      where: { hour: { lt: new Date(now.getTime() - 30 * 86400000) } },
    });
  } catch {
    console.warn("[monitoring] Metric retention cleanup unavailable");
  }
}
/** Only coarse service status is returned, never another tenant's job count,
 * identifiers, request data or heartbeat run ID. Caller enforces owner access. */
export async function readWorkerHeartbeats() {
  return prisma.workerHeartbeat.findMany({
    where: { name: { in: [...workerNames] } },
    select: {
      name: true,
      status: true,
      startedAt: true,
      finishedAt: true,
      lastSuccessfulAt: true,
      durationMs: true,
    },
  });
}
