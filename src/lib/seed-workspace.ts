import type { Prisma } from "@/generated/prisma/client";
import { DEMO_COUNTS, demoFixtures } from "./demo-fixtures";
export async function seedWorkspaceRecords(
  tx: Prisma.TransactionClient,
  businessId: string,
  userId: string,
  now = new Date(),
  custom?: { priority: string; segment: string; pipeline: string },
) {
  const fixture = demoFixtures();
  const day = 86400000;
  const date = (offset: number) => new Date(now.getTime() + offset * day);
  const companyId = (i: number) => `${businessId}-company-${i}`;
  const contactId = (i: number) => `${businessId}-contact-${i}`;
  const leadId = (i: number) => `${businessId}-lead-${i}`;
  const partnerStages = {
    NEW: "discovery",
    CONTACTED: "discussion",
    QUOTE_SENT: "proposal",
    WON: "signed",
    LOST: "declined",
  };
  await tx.company.createMany({
    data: fixture.companies.map((c, i) => ({ ...c, id: companyId(i), businessId })),
  });
  await tx.contact.createMany({
    data: fixture.contacts.map(({ companyIndex, ...c }, i) => ({
      ...c,
      id: contactId(i),
      businessId,
      companyId: companyId(companyIndex),
      consentAt: i % 5 === 0 ? now : null,
      ...(custom
        ? { customValues: { [custom.segment]: i % 2 === 0 ? "Agency" : "Small business" } }
        : {}),
    })),
  });
  await tx.lead.createMany({
    data: fixture.leads.map(({ contactIndex, ageDays, ...l }, i) => ({
      ...l,
      id: leadId(i),
      businessId,
      contactId: contactId(contactIndex),
      assignedToId: i % 5 === 0 ? null : userId,
      createdById: userId,
      createdAt: date(-ageDays),
      updatedAt: date(-ageDays / 2),
      closedAt: l.stage === "WON" || l.stage === "LOST" ? date(-Math.floor(ageDays / 2)) : null,
      lostReason: l.stage === "LOST" ? "Budget or timeline changed" : null,
      interest: "Fictional opportunity for the sample workspace.",
      ...(custom
        ? {
            customValues: { [custom.priority]: i % 3 === 0 ? "High" : "Normal" },
            ...(i % 3 === 2
              ? { pipelineId: custom.pipeline, pipelineStageId: partnerStages[l.stage] }
              : {}),
          }
        : {}),
    })),
  });
  await tx.leadTask.createMany({
    data: Array.from({ length: DEMO_COUNTS.tasks }, (_, i) => ({
      businessId,
      leadId: leadId(i),
      assignedToId: userId,
      title: i % 2 === 0 ? "Schedule discovery call" : "Confirm proposal and next steps",
      type: i % 2 === 0 ? "CALL" : "EMAIL",
      createdAt: date(-Math.min(fixture.leads[i].ageDays, 3)),
      dueAt: date((i % 21) - 10),
      status: i % 4 === 0 ? "DONE" : "OPEN",
      completedAt: i % 4 === 0 ? date(-Math.min(fixture.leads[i].ageDays, 1)) : null,
    })),
  });
  await tx.note.createMany({
    data: Array.from({ length: DEMO_COUNTS.notes }, (_, i) => ({
      businessId,
      leadId: leadId(i % fixture.leads.length),
      authorId: userId,
      body: `Sample interaction: discussed requirements and milestones for ${fixture.leads[i % fixture.leads.length].title}.`,
      type: "NOTE",
      createdAt: date(-Math.min(fixture.leads[i % fixture.leads.length].ageDays, i % 14)),
    })),
  });
  await tx.leadEvent.createMany({
    data: fixture.leads.map((l, i) => ({
      businessId,
      leadId: leadId(i),
      actorId: userId,
      action: "CREATED",
      toValue: l.stage,
      createdAt: date(-l.ageDays),
    })),
  });
  const tags = ["High priority", "Enterprise", "Inbound", "Partner", "Renewal"];
  await tx.tag.createMany({
    data: tags.map((name, i) => ({ id: `${businessId}-tag-${i}`, businessId, name })),
  });
  await tx.leadTag.createMany({
    data: fixture.leads.map((_, i) => ({
      leadId: leadId(i),
      tagId: `${businessId}-tag-${i % tags.length}`,
    })),
  });
  const product = await tx.product.create({
    data: { businessId, name: "Design & discovery package", unitPriceMinor: 2500000 },
  });
  await tx.salesDocument.createMany({
    data: Array.from({ length: DEMO_COUNTS.payments + 2 }, (_, i) => ({
      id: `${businessId}-document-${i}`,
      businessId,
      leadId: leadId(i),
      kind: i === 0 ? "QUOTE" : "INVOICE",
      number: i === 0 ? "QUOTE-DEMO-001" : `INVOICE-DEMO-${String(i).padStart(3, "0")}`,
      currencyCode: "INR",
      items: [
        {
          productId: product.id,
          name: product.name,
          quantity: 1,
          unitPriceMinor: product.unitPriceMinor,
        },
      ],
      totalMinor: product.unitPriceMinor,
      paidMinor: i >= 2 ? product.unitPriceMinor : 0,
      state: i >= 2 ? "PAID" : "ISSUED",
      createdAt: date(-i * 7),
    })),
  });
  await tx.salesPayment.createMany({
    data: Array.from({ length: DEMO_COUNTS.payments }, (_, i) => ({
      businessId,
      documentId: `${businessId}-document-${i + 2}`,
      amountMinor: product.unitPriceMinor,
      reference: `DEMO-PAY-${i + 1}`,
      createdAt: date(-(i + 2) * 7),
    })),
  });
}
