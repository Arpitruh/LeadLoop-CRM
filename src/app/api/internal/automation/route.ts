import {
  processCommunicationJobs,
  refreshCommunicationStatuses,
} from "@/lib/communication-delivery";
import { prisma } from "@/lib/prisma";
import { timingSafeEqual } from "node:crypto";
import { processPushReminders } from "@/lib/push-devices";
import { processAutomationJobs } from "@/lib/automation";
import { runMonitoredWorker, pruneApiMetrics } from "@/lib/worker-monitor";
import { fail, ok, ApiError } from "@/lib/http";
export const maxDuration = 60;
export async function GET(req: Request) {
  try {
    const key = process.env.CRON_SECRET,
      received = Buffer.from(req.headers.get("authorization") ?? ""),
      expected = Buffer.from("Bearer " + key);
    if (
      !key ||
      key.length < 32 ||
      received.length !== expected.length ||
      !timingSafeEqual(received, expected)
    )
      throw new ApiError(401, "UNAUTHORIZED", "Unauthorized");
    return ok(
      await runMonitoredWorker("automation", async () => {
        await prisma.rateBucket.deleteMany({
          where: { expiresAt: { lt: new Date(Date.now() - 86400000) } },
        });
        await pruneApiMetrics();
        return {
          automations: await processAutomationJobs(),
          communications: await processCommunicationJobs(),
          delivery: await refreshCommunicationStatuses(undefined, 10),
          push: await processPushReminders(),
        };
      }),
    );
  } catch (e) {
    return fail(e);
  }
}
