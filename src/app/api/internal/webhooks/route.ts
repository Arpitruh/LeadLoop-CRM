import { timingSafeEqual } from "node:crypto";
import { runMonitoredWorker } from "@/lib/worker-monitor";
import { processWebhookJobs } from "@/lib/webhook-delivery";
import { ApiError, fail, ok } from "@/lib/http";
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
    return ok(await runMonitoredWorker("webhooks", () => processWebhookJobs({ limit: 12 })));
  } catch (e) {
    return fail(e);
  }
}
