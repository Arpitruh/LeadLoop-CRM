import {requireWorkspace,requireCapability} from "@/lib/tenant";
import {ok,fail} from "@/lib/http";
export async function GET(){try{const c=await requireWorkspace();requireCapability(c,"manageTeam");return ok(await c.db.workspaceAudit.findMany({where:{businessId:c.businessId},orderBy:{createdAt:"desc"},take:200}));}catch(e){return fail(e);}}
