BEGIN;
CREATE TABLE "SalesPayment" (
 "id" TEXT NOT NULL PRIMARY KEY,
 "businessId" TEXT NOT NULL REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "documentId" TEXT NOT NULL REFERENCES "SalesDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "amountMinor" INTEGER NOT NULL,
 "reference" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "SalesPayment_businessId_reference_key" ON "SalesPayment"("businessId","reference");
CREATE INDEX "SalesPayment_businessId_documentId_idx" ON "SalesPayment"("businessId","documentId");
COMMIT;
