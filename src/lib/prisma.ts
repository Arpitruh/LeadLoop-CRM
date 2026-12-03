import { SerialPrismaPg } from "@/lib/postgres-adapter";
import { PrismaClient } from "@/generated/prisma/client";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required");
const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  tenantPool?: PrismaClient;
};
export const prisma =
  globalForPrisma.prisma ?? new PrismaClient({ adapter: new SerialPrismaPg(databaseUrl) });
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
// Optional separately provisioned, non-owner login. Both paths still require
// SET LOCAL ROLE; no failed tenant request can fall back to the owner client.
const tenantUrl = process.env.TENANT_DATABASE_URL;
export const tenantPool = tenantUrl
  ? (globalForPrisma.tenantPool ?? new PrismaClient({ adapter: new SerialPrismaPg(tenantUrl) }))
  : prisma;
if (tenantUrl && process.env.NODE_ENV !== "production") globalForPrisma.tenantPool = tenantPool;
