import { withApiMetrics } from "@/lib/api-metrics";
import { z } from "zod";
import { requireWorkspace, requireOwner } from "@/lib/tenant";
import { requireRegularUser } from "@/lib/demo";
import { requireSameOrigin } from "@/lib/origin";
import { durableLimit } from "@/lib/durable-rate-limit";
import { syncGmailPage } from "@/lib/gmail-sync";
import { refreshCommunicationStatuses } from "@/lib/communication-delivery";
import { jsonBody, ok, fail } from "@/lib/http";
async function handlePOST(req: Request) {
  try {
    requireSameOrigin(req);
    const c = await requireWorkspace();
    requireRegularUser(c.user);
    requireOwner(c);
    const input = z
      .object({ kind: z.enum(["gmail", "delivery"]), pageToken: z.string().max(2000).optional() })
      .parse(await jsonBody(req));
    await durableLimit("communication-sync:" + c.businessId, 6, 60000);
    return ok(
      input.kind === "gmail"
        ? await syncGmailPage(c.businessId, input.pageToken)
        : await refreshCommunicationStatuses(c.businessId),
    );
  } catch (e) {
    return fail(e);
  }
}

export const POST = withApiMetrics("/api/v1/communications/sync", "POST", handlePOST);
