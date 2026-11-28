BEGIN;
CREATE TABLE "WorkspaceCustomRole" (
 "id" TEXT NOT NULL PRIMARY KEY,
 "businessId" TEXT NOT NULL REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "name" TEXT NOT NULL,
 "capabilities" TEXT[] NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE ("businessId", "id"),
 UNIQUE ("businessId", "name"),
 CHECK ("capabilities" <@ ARRAY['readAll','assign','archive','editContacts','importExport','configure','manageAutomation','manageRevenue']::text[]),
 CHECK (cardinality("capabilities") = 0 OR "capabilities" @> ARRAY['readAll']::text[])
);
ALTER TABLE "Membership" ADD COLUMN "customRoleId" TEXT;
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_custom_role_fkey" FOREIGN KEY ("businessId","customRoleId") REFERENCES "WorkspaceCustomRole"("businessId","id") ON DELETE NO ACTION ON UPDATE CASCADE;
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_custom_role_staff_check" CHECK ("customRoleId" IS NULL OR "role" = 'STAFF');
COMMIT;
