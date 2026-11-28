import {z} from "zod";
import {requireWorkspace,assertLeadAccess} from "@/lib/tenant";
import {requireRegularUser} from "@/lib/demo";
import {requireSameOrigin} from "@/lib/origin";
import {durableLimit} from "@/lib/durable-rate-limit";
import {jsonBody,ok,fail,ApiError} from "@/lib/http";
import {WHATSAPP,whatsappConfigured,requireWhatsAppWindow} from "@/lib/communication-providers";
const schema=z.object({leadId:z.string().min(1).max(100),body:z.string().trim().min(1).max(4000),requestId:z.uuid()});
const responseSchema=z.object({messages:z.array(z.object({id:z.string().min(1).max(300)})).min(1)});
export async function POST(req:Request){try{
 requireSameOrigin(req);const c=await requireWorkspace();requireRegularUser(c.user);
 if(!whatsappConfigured(c.businessId))throw new ApiError(503,"WHATSAPP_NOT_CONFIGURED","WhatsApp is not configured for this workspace");
 const input=schema.parse(await jsonBody(req));
 const lead=await c.db.lead.findFirst({where:{id:input.leadId,businessId:c.businessId,deletedAt:null},include:{contact:true}});assertLeadAccess(c,lead);
 const previous=await c.db.communication.findUnique({where:{businessId_requestId:{businessId:c.businessId,requestId:input.requestId}}});
 if(previous){if(previous.leadId!==input.leadId||previous.actorId!==c.user.id||previous.body!==input.body||previous.provider!==WHATSAPP)throw new ApiError(409,"REQUEST_REUSED","Request ID already used");return ok({id:previous.id,status:previous.status});}
 const phone=lead!.contact.phoneE164;
 if(!phone||!lead!.contact.consentAt||lead!.contact.doNotContact)throw new ApiError(400,"CONSENT","A consenting contact with a phone number is required");
 await requireWhatsAppWindow(c.businessId,lead!.contactId,phone);
 await durableLimit("whatsapp:"+c.businessId,15,60000);
 const item=await c.db.$transaction(async tx=>{
  const created=await tx.communication.createMany({data:[{businessId:c.businessId,leadId:input.leadId,actorId:c.user.id,channel:"WHATSAPP",direction:"OUTBOUND",body:input.body,status:"SENDING",recipient:phone,provider:WHATSAPP,requestId:input.requestId,providerStatusAt:new Date()}],skipDuplicates:true});
  const row=await tx.communication.findUniqueOrThrow({where:{businessId_requestId:{businessId:c.businessId,requestId:input.requestId}}});
  if(row.leadId!==input.leadId||row.actorId!==c.user.id||row.body!==input.body||row.provider!==WHATSAPP)throw new ApiError(409,"REQUEST_REUSED","Request ID already used");
  if(created.count)await tx.leadEvent.create({data:{businessId:c.businessId,leadId:input.leadId,actorId:c.user.id,action:"COMMUNICATION_LOGGED",toValue:"WHATSAPP"}});
  return {row,created:created.count>0};
 });
 if(!item.created)return ok({id:item.row.id,status:item.row.status});
 // Re-check contact permission/number just before sending. Do not retry uncertain sends.
 const fresh=await c.db.lead.findFirst({where:{id:input.leadId,businessId:c.businessId,deletedAt:null},include:{contact:true}});
 let outcome="UNKNOWN",providerId:string|undefined;
 if(!fresh||fresh.contact.phoneE164!==phone||fresh.contact.doNotContact||!fresh.contact.consentAt)outcome="CANCELLED";
 else {
  try{
   await requireWhatsAppWindow(c.businessId,fresh.contactId,phone);
   const url="https://graph.facebook.com/"+process.env.WHATSAPP_GRAPH_VERSION+"/"+process.env.WHATSAPP_PHONE_NUMBER_ID+"/messages";
   const response=await fetch(url,{method:"POST",headers:{authorization:"Bearer "+process.env.WHATSAPP_ACCESS_TOKEN,"Content-Type":"application/json"},body:JSON.stringify({messaging_product:"whatsapp",recipient_type:"individual",to:phone.slice(1),type:"text",text:{body:input.body,preview_url:false},biz_opaque_callback_data:item.row.id}),signal:AbortSignal.timeout(12000),cache:"no-store",redirect:"error"});
   if(response.ok){providerId=responseSchema.parse(await response.json()).messages[0].id;outcome="ACCEPTED";}
   else if(response.status>=400&&response.status<500&&response.status!==429&&response.status!==408)outcome="FAILED";
  }catch(e){if(e instanceof ApiError&&e.code==="WHATSAPP_WINDOW")outcome="CANCELLED";}
 }
 await c.db.$transaction(async tx=>{
  if(providerId)await tx.communication.updateMany({where:{id:item.row.id,businessId:c.businessId,providerMessageId:null},data:{providerMessageId:providerId}});
  await tx.communication.updateMany({where:{id:item.row.id,businessId:c.businessId,status:"SENDING"},data:{status:outcome,providerStatusAt:new Date()}});
 });
 const result=await c.db.communication.findUniqueOrThrow({where:{id:item.row.id},select:{id:true,status:true}});
 return ok(result,201);
}catch(e){return fail(e);}}
