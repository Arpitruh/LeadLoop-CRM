import { requirePageWorkspace } from "@/lib/page-workspace";
import { isDemoUser } from "@/lib/demo";
import { Heading } from "@/components/ui";
import IntelligencePanel from "@/components/intelligence-panel";
import SalesAssistantPanel from "@/components/sales-assistant-panel";
export default async function Page() {
  const c = await requirePageWorkspace();
  const b = await c.db.business.findUniqueOrThrow({ where: { id: c.businessId } });
  const aiEnabled = Boolean(
    process.env.OPENAI_API_KEY && process.env.OPENAI_MODEL && !isDemoUser(c.user.id),
  );
  return (
    <>
      <Heading
        title="CRM intelligence"
        subtitle="Identify late follow-ups, valuable deals and actionable pipeline trends."
      />
      <div className="space-y-5">
        <SalesAssistantPanel aiEnabled={aiEnabled} />
        <IntelligencePanel currency={b.currencyCode} aiEnabled={aiEnabled} />
      </div>
    </>
  );
}
