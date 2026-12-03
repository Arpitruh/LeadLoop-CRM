import "dotenv/config";
import { prisma } from "../src/lib/prisma";
import { seedWorkspaceRecords } from "../src/lib/seed-workspace";
async function main() {
  const businessId = process.env.SEED_WORKSPACE_ID;
  if (!businessId)
    throw new Error("Set SEED_WORKSPACE_ID explicitly to an empty development workspace.");
  if (process.env.NODE_ENV === "production")
    throw new Error("Manual sample seeding is disabled in production.");
  const owner = await prisma.membership.findFirstOrThrow({ where: { businessId, role: "OWNER" } });
  await prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${businessId}))::text`;
      const [leads, contacts, companies] = await Promise.all([
        tx.lead.count({ where: { businessId } }),
        tx.contact.count({ where: { businessId } }),
        tx.company.count({ where: { businessId } }),
      ]);
      if (leads || contacts || companies)
        throw new Error("Workspace must be empty; no existing records were modified.");
      await seedWorkspaceRecords(tx, businessId, owner.userId);
    },
    { timeout: 30000 },
  );
  console.log(
    "Created 50 companies, 200 contacts, 150 leads, 480 notes/tasks/events and 20 sample payments.",
  );
}
main().finally(() => prisma.$disconnect());
