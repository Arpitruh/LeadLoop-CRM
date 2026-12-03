import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { ApiError } from "@/lib/api-error";
import type { Workspace } from "@/lib/tenant";
import { hasCapability, resolveRole } from "@/lib/permissions";
import {
  endpointHash,
  openSubscription,
  pushConfig,
  sealSubscription,
  sendReminder,
  type PushSender,
} from "@/lib/push-transport";
import type { PushSubscription } from "web-push";

/** A system-only registration, never a general privileged tenant data path. */
export async function pushActor(c: Workspace) {
  const authSession = await auth.api.getSession({ headers: await headers() });
  if (!authSession || authSession.user.id !== c.user.id)
    throw new ApiError(401, "UNAUTHENTICATED", "Sign in to continue");
  return { sessionId: authSession.session.id, userId: c.user.id, businessId: c.businessId };
}
type Actor = { sessionId: string; userId: string; businessId: string };
const context = (hash: string, sessionId: string) => JSON.stringify([hash, sessionId]);
export async function deviceStatus(actor: Actor, endpoint: string) {
  return Boolean(
    await prisma.pushDevice.findFirst({
      where: { endpointHash: endpointHash(endpoint), ...actor },
      select: { endpointHash: true },
    }),
  );
}
export async function registerDevice(actor: Actor, subscription: PushSubscription) {
  const config = pushConfig();
  if (!config)
    throw new ApiError(503, "PUSH_NOT_CONFIGURED", "Push notifications are not configured");
  const hash = endpointHash(subscription.endpoint),
    subscriptionCipher = sealSubscription(subscription, context(hash, actor.sessionId), config.key);
  // The endpoint is unique globally. Never transfer a registration from
  // another login session. A new browser subscription is required.
  try {
    await prisma.$transaction(async (tx) => {
      // Serialize per-session registrations to enforce the device cap without a race.
      const session = await tx.$queryRaw<
        { id: string }[]
      >`SELECT id FROM "session" WHERE id=${actor.sessionId} AND "userId"=${actor.userId} AND "expiresAt"> (NOW() AT TIME ZONE 'UTC') FOR UPDATE`;
      if (!session.length) throw new ApiError(401, "UNAUTHENTICATED", "Sign in to continue");
      const existing = await tx.pushDevice.updateMany({
        where: { endpointHash: hash, sessionId: actor.sessionId, userId: actor.userId },
        data: { businessId: actor.businessId, subscriptionCipher },
      });
      if (existing.count) return;
      if ((await tx.pushDevice.count({ where: { sessionId: actor.sessionId } })) >= 5)
        throw new ApiError(429, "DEVICE_LIMIT", "Remove an existing device first");
      await tx.pushDevice.create({ data: { endpointHash: hash, subscriptionCipher, ...actor } });
    });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002")
      throw new ApiError(
        409,
        "DEVICE_ALREADY_REGISTERED",
        "Remove the browser subscription and enable reminders again",
      );
    throw error;
  }
}
export async function unregisterDevice(actor: Actor, endpoint: string) {
  // Same session may revoke its device after a workspace change.
  await prisma.pushDevice.deleteMany({
    where: {
      endpointHash: endpointHash(endpoint),
      sessionId: actor.sessionId,
      userId: actor.userId,
    },
  });
}
export async function processPushReminders(now = new Date(), send: PushSender = sendReminder) {
  const config = pushConfig();
  if (!config) return { configured: false, checked: 0, sent: 0, failed: 0 };
  await prisma.pushDevice.deleteMany({ where: { session: { expiresAt: { lte: now } } } });
  const candidates = await prisma.pushDevice.findMany({
    where: { nextCheckAt: { lte: now } },
    orderBy: [{ nextCheckAt: "asc" }, { endpointHash: "asc" }],
    take: 20,
    select: { endpointHash: true, nextCheckAt: true },
  });
  let checked = 0,
    sent = 0,
    failed = 0;
  // At-most-one attempt per device per day, across concurrent cron runs.
  // Failures retry on a later daily run, not immediately.
  for (let i = 0; i < candidates.length; i += 5)
    await Promise.all(
      candidates.slice(i, i + 5).map(async (candidate) => {
        const next = new Date(now.getTime() + 23 * 3600000);
        const claim = await prisma.pushDevice.updateMany({
          where: { endpointHash: candidate.endpointHash, nextCheckAt: candidate.nextCheckAt },
          data: { nextCheckAt: next },
        });
        if (!claim.count) return;
        checked++;
        try {
          const device = await prisma.pushDevice.findUnique({
            where: { endpointHash: candidate.endpointHash },
            include: {
              session: { select: { userId: true, expiresAt: true } },
              membership: { include: { customRole: true } },
            },
          });
          if (
            !device ||
            device.session.userId !== device.userId ||
            device.session.expiresAt <= now ||
            !device.membership
          )
            return;
          const role = resolveRole(device.membership);
          const due = await prisma.leadTask.findFirst({
            where: {
              businessId: device.businessId,
              assignedToId: device.userId,
              status: "OPEN",
              dueAt: { lte: now },
              lead: {
                businessId: device.businessId,
                deletedAt: null,
                ...(!hasCapability(role, "readAll") ? { assignedToId: device.userId } : {}),
              },
            },
            select: { id: true },
          });
          if (!due) return;
          const subscription = openSubscription(
            device.subscriptionCipher,
            context(device.endpointHash, device.sessionId),
            config.key,
          );
          const status = await send(subscription);
          if (status >= 200 && status < 300) sent++;
          else if (status === 404 || status === 410)
            await prisma.pushDevice.deleteMany({
              where: {
                endpointHash: device.endpointHash,
                sessionId: device.sessionId,
                subscriptionCipher: device.subscriptionCipher,
              },
            });
          else failed++;
        } catch {
          failed++;
        }
      }),
    );
  return { configured: true, checked, sent, failed };
}
