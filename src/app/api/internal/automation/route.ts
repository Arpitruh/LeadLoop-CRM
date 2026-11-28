import {processCommunicationJobs,refreshCommunicationStatuses} from "@/lib/communication-delivery";
import {prisma} from "@/lib/prisma";
import { timingSafeEqual } from "node:crypto";
import { processAutomationJobs } from "@/lib/automation";
import { fail,ok,ApiError } from "@/lib/http";
export async function GET(req:Request){
 try{const key=process.env.CRON_SECRET;const received=req.headers.get("authorization")??"";const expected="Bearer "+key;if(!key||key.length<32||received.length!==expected.length||!timingSafeEqual(Buffer.from(received),Buffer.from(expected)))throw new ApiError(401,"UNAUTHORIZED","Unauthorized");await prisma.rateBucket.deleteMany({where:{expiresAt:{lt:new Date(Date.now()-86400000)}}});return ok({automations:await processAutomationJobs(),communications:await processCommunicationJobs(),delivery:await refreshCommunicationStatuses(undefined,10)});}catch(e){return fail(e);}
}
