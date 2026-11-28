import {requireWorkspace} from "@/lib/tenant";
import {isDemoUser} from "@/lib/demo";
import {Heading} from "@/components/ui";
import IntelligencePanel from "@/components/intelligence-panel";
export default async function Page(){const c=await requireWorkspace();const b=await c.db.business.findUniqueOrThrow({where:{id:c.businessId}});return <><Heading title="CRM intelligence" subtitle="Identify late follow-ups, valuable deals and actionable pipeline trends."/><IntelligencePanel currency={b.currencyCode} aiEnabled={Boolean(process.env.OPENAI_API_KEY&&process.env.OPENAI_MODEL&&!isDemoUser(c.user.id))}/></>}
