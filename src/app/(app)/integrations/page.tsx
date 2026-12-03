import { notFound } from "next/navigation";
import { requirePageWorkspace } from "@/lib/page-workspace";
import { isDemoUser } from "@/lib/demo";
import { webhooksConfigured } from "@/lib/webhook-transport";
import { Heading } from "@/components/ui";
import DeveloperKeys from "@/components/developer-keys";
import WebhookMarketplace from "@/components/webhook-marketplace";

export default async function Page() {
  const c = await requirePageWorkspace();
  if (c.role !== "OWNER") notFound();
  const demo = isDemoUser(c.user.id);
  const [endpoints, deliveries, keys] = await Promise.all([
    c.db.webhookEndpoint.findMany({
      where: { businessId: c.businessId },
      select: {
        id: true,
        name: true,
        host: true,
        events: true,
        enabled: true,
        verifiedAt: true,
        revokedAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    c.db.webhookDelivery.findMany({
      where: { businessId: c.businessId },
      select: {
        id: true,
        endpointId: true,
        event: true,
        status: true,
        attempts: true,
        lastHttpStatus: true,
        lastError: true,
        createdAt: true,
        nextAttemptAt: true,
        completedAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    c.db.workspaceApiKey.findMany({
      where: { businessId: c.businessId },
      select: { id: true, name: true, prefix: true, expiresAt: true, revokedAt: true },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
  ]);
  return (
    <>
      <Heading
        title="Integration marketplace"
        subtitle="Connect LeadLoop to your existing tools through secured event webhooks and read-only APIs."
      />
      <WebhookMarketplace
        demo={demo}
        configured={webhooksConfigured()}
        scheduled={Boolean(process.env.CRON_SECRET && process.env.CRON_SECRET.length >= 32)}
        endpoints={endpoints.map((e) => ({
          ...e,
          verifiedAt: e.verifiedAt?.toISOString() ?? null,
          revokedAt: e.revokedAt?.toISOString() ?? null,
          createdAt: e.createdAt.toISOString(),
        }))}
        deliveries={deliveries.map((d) => ({
          ...d,
          createdAt: d.createdAt.toISOString(),
          nextAttemptAt: d.nextAttemptAt.toISOString(),
          completedAt: d.completedAt?.toISOString() ?? null,
        }))}
      />
      <DeveloperKeys
        demo={demo}
        keys={keys.map((k) => ({
          ...k,
          expiresAt: k.expiresAt.toISOString(),
          revokedAt: k.revokedAt?.toISOString() ?? null,
        }))}
      />
    </>
  );
}
