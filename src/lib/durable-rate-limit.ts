import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/http";
/** Atomic fixed-window limiter shared by every application instance. Keys are hashed. */
export async function durableLimit(key: string, max: number, windowMs: number) {
  const bucket = createHash("sha256").update(key).digest("hex");
  const expires = new Date(Date.now() + windowMs);
  const rows = await prisma.$queryRaw<
    { count: number }[]
  >`INSERT INTO "RateBucket" ("key","count","expiresAt") VALUES (${bucket},1,${expires}) ON CONFLICT ("key") DO UPDATE SET "count"=CASE WHEN "RateBucket"."expiresAt"<=NOW() THEN 1 ELSE LEAST("RateBucket"."count",2147483646)+1 END,"expiresAt"=CASE WHEN "RateBucket"."expiresAt"<=NOW() THEN EXCLUDED."expiresAt" ELSE "RateBucket"."expiresAt" END RETURNING "count"`;
  if (rows[0].count > max) throw new ApiError(429, "RATE_LIMITED", "Please retry later");
}
