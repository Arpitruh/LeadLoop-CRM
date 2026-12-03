import { requireWorkspace } from "@/lib/tenant";
import { requireRegularUser } from "@/lib/demo";
import { requireSameOrigin } from "@/lib/origin";
import { durableLimit } from "@/lib/durable-rate-limit";
import { jsonBody, ok, fail, ApiError } from "@/lib/http";
import { endpointSchema, pushConfig, subscriptionSchema } from "@/lib/push-transport";
import { deviceStatus, pushActor, registerDevice, unregisterDevice } from "@/lib/push-devices";
import { z } from "zod";
const actions = z.discriminatedUnion("action", [
  z.object({ action: z.literal("status"), endpoint: endpointSchema }),
  z.object({ action: z.literal("enable"), subscription: subscriptionSchema }),
  z.object({ action: z.literal("disable"), endpoint: endpointSchema }),
]);
export async function GET() {
  try {
    const c = await requireWorkspace();
    requireRegularUser(c.user);
    const config = pushConfig();
    const response = ok({
      configured: !!config,
      publicKey: config?.publicKey ?? null,
      scheduled: (process.env.CRON_SECRET?.length ?? 0) >= 32,
    });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (e) {
    return fail(e);
  }
}
export async function POST(req: Request) {
  try {
    requireSameOrigin(req);
    const c = await requireWorkspace();
    requireRegularUser(c.user);
    const actor = await pushActor(c);
    await durableLimit("push-device:" + c.user.id, 30, 60000);
    const input = actions.parse(await jsonBody(req));
    if (input.action === "status")
      return ok({ enabled: await deviceStatus(actor, input.endpoint) });
    if (input.action === "enable") {
      if ((process.env.CRON_SECRET?.length ?? 0) < 32)
        throw new ApiError(503, "PUSH_NOT_CONFIGURED", "Reminder scheduler is not configured");
      await registerDevice(actor, input.subscription);
      return ok({ enabled: true });
    }
    await unregisterDevice(actor, input.endpoint);
    return ok({ enabled: false });
  } catch (e) {
    return fail(e);
  }
}
