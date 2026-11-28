-- Additive migration: existing leads retain the original sales pipeline and status.
BEGIN;
ALTER TABLE "Contact" ADD COLUMN "customValues" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "Lead" ADD COLUMN "customValues" JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN "pipelineId" TEXT, ADD COLUMN "pipelineStageId" TEXT;
CREATE INDEX "Lead_businessId_pipelineId_pipelineStageId_idx" ON "Lead"("businessId","pipelineId","pipelineStageId");
CREATE TYPE "FieldEntity" AS ENUM ('LEAD','CONTACT');
CREATE TYPE "FieldType" AS ENUM ('TEXT','NUMBER','DATE','SELECT','CHECKBOX','CURRENCY');
CREATE TABLE "Pipeline" (
  "id" TEXT NOT NULL, "businessId" TEXT NOT NULL, "name" TEXT NOT NULL,
  "stages" JSONB NOT NULL, "revision" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "Pipeline_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Pipeline_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "Pipeline_businessId_name_key" ON "Pipeline"("businessId","name");
CREATE INDEX "Pipeline_businessId_idx" ON "Pipeline"("businessId");
CREATE TABLE "CustomField" (
  "id" TEXT NOT NULL, "businessId" TEXT NOT NULL, "entity" "FieldEntity" NOT NULL,
  "label" TEXT NOT NULL, "type" "FieldType" NOT NULL, "required" BOOLEAN NOT NULL DEFAULT false,
  "options" JSONB NOT NULL DEFAULT '[]', "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CustomField_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CustomField_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "CustomField_businessId_entity_label_key" ON "CustomField"("businessId","entity","label");
CREATE INDEX "CustomField_businessId_entity_idx" ON "CustomField"("businessId","entity");
COMMIT;
