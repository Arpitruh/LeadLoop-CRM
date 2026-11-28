-- Reject invalid cross-tenant relationships rather than silently repairing them.
BEGIN;
CREATE UNIQUE INDEX "Contact_businessId_id_key" ON "Contact"("businessId","id");
CREATE UNIQUE INDEX "Lead_businessId_id_key" ON "Lead"("businessId","id");
CREATE UNIQUE INDEX "AutomationRule_businessId_id_key" ON "AutomationRule"("businessId","id");
CREATE UNIQUE INDEX "SalesDocument_businessId_id_key" ON "SalesDocument"("businessId","id");
ALTER TABLE "Lead" DROP CONSTRAINT "Lead_contactId_fkey",
 ADD CONSTRAINT "Lead_businessId_contactId_fkey" FOREIGN KEY ("businessId","contactId") REFERENCES "Contact"("businessId","id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LeadTask" DROP CONSTRAINT "LeadTask_leadId_fkey",
 ADD CONSTRAINT "LeadTask_businessId_leadId_fkey" FOREIGN KEY ("businessId","leadId") REFERENCES "Lead"("businessId","id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Note" DROP CONSTRAINT "Note_leadId_fkey",
 ADD CONSTRAINT "Note_businessId_leadId_fkey" FOREIGN KEY ("businessId","leadId") REFERENCES "Lead"("businessId","id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LeadEvent" DROP CONSTRAINT "LeadEvent_leadId_fkey",
 ADD CONSTRAINT "LeadEvent_businessId_leadId_fkey" FOREIGN KEY ("businessId","leadId") REFERENCES "Lead"("businessId","id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AutomationRun" DROP CONSTRAINT "AutomationRun_ruleId_fkey",
 ADD CONSTRAINT "AutomationRun_businessId_ruleId_fkey" FOREIGN KEY ("businessId","ruleId") REFERENCES "AutomationRule"("businessId","id") ON DELETE CASCADE ON UPDATE CASCADE,
 ADD CONSTRAINT "AutomationRun_businessId_leadId_fkey" FOREIGN KEY ("businessId","leadId") REFERENCES "Lead"("businessId","id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Communication" ADD CONSTRAINT "Communication_businessId_leadId_fkey" FOREIGN KEY ("businessId","leadId") REFERENCES "Lead"("businessId","id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SalesDocument" ADD CONSTRAINT "SalesDocument_businessId_leadId_fkey" FOREIGN KEY ("businessId","leadId") REFERENCES "Lead"("businessId","id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SalesPayment" DROP CONSTRAINT "SalesPayment_documentId_fkey",
 ADD CONSTRAINT "SalesPayment_businessId_documentId_fkey" FOREIGN KEY ("businessId","documentId") REFERENCES "SalesDocument"("businessId","id") ON DELETE CASCADE ON UPDATE CASCADE;
COMMIT;
