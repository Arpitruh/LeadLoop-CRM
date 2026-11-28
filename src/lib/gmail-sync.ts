import {z} from "zod";
import {ApiError} from "@/lib/api-error";
import {GMAIL,gmailConfigured,importInbound,providerDate,senderEmail} from "@/lib/communication-providers";
const listSchema=z.object({messages:z.array(z.object({id:z.string().min(1).max(300)})).max(20).optional(),nextPageToken:z.string().max(2000).optional()});
const messageSchema=z.object({id:z.string().min(1).max(300),internalDate:z.string(),snippet:z.string().optional(),labelIds:z.array(z.string()).optional(),payload:z.object({headers:z.array(z.object({name:z.string(),value:z.string()})).optional()}).optional()});
async function providerJson(url:string|URL,options:RequestInit){
 const r=await fetch(url,{...options,signal:AbortSignal.timeout(8000),cache:"no-store",redirect:"error"});
 if(!r.ok)throw new ApiError(502,"GMAIL_PROVIDER_ERROR","Gmail rejected the request; verify mailbox credentials and label");
 return r.json();
}
export async function syncGmailPage(businessId:string,pageToken?:string){
 if(!gmailConfigured(businessId))throw new ApiError(503,"GMAIL_NOT_CONFIGURED","Gmail is not configured for this workspace");
 const token=z.object({access_token:z.string().min(1)}).parse(await providerJson("https://oauth2.googleapis.com/token",{method:"POST",body:new URLSearchParams({client_id:process.env.GMAIL_CLIENT_ID!,client_secret:process.env.GMAIL_CLIENT_SECRET!,refresh_token:process.env.GMAIL_REFRESH_TOKEN!,grant_type:"refresh_token"})}));
 const headers={authorization:"Bearer "+token.access_token};
 const url=new URL("https://gmail.googleapis.com/gmail/v1/users/me/messages");
 url.searchParams.set("labelIds",process.env.GMAIL_LABEL_ID!);url.searchParams.set("maxResults","10");if(pageToken)url.searchParams.set("pageToken",pageToken);
 const list=listSchema.parse(await providerJson(url,{headers}));
 let imported=0,skipped=0;
 // Small bounded batches. Fetch only snippets and sender/subject metadata, not attachments/full bodies.
 for(let i=0;i<(list.messages?.length??0);i+=4){
  const batch=(list.messages??[]).slice(i,i+4);
  const messages=await Promise.all(batch.map(m=>{
   const detail=new URL("https://gmail.googleapis.com/gmail/v1/users/me/messages/"+encodeURIComponent(m.id));
   detail.searchParams.set("format","full");detail.searchParams.set("fields","id,internalDate,snippet,labelIds,payload(headers)");
   return providerJson(detail,{headers}).then(x=>messageSchema.parse(x));
  }));
  for(const m of messages){
   const h=m.payload?.headers??[],sender=senderEmail(h.find(x=>x.name.toLowerCase()==="from")?.value??""),timestamp=providerDate(m.internalDate,"milliseconds");
   if(!sender||!timestamp||!m.labelIds?.includes(process.env.GMAIL_LABEL_ID!)||m.labelIds.some(l=>["SENT","DRAFT","SPAM","TRASH"].includes(l))){skipped++;continue;}
   const saved=await importInbound({businessId,provider:GMAIL,providerMessageId:m.id,timestamp,sender,subject:h.find(x=>x.name.toLowerCase()==="subject")?.value,body:m.snippet||"(No text preview)"});
   if(saved)imported++;else skipped++;
  }
 }
 return {imported,skipped,nextPageToken:list.nextPageToken??null};
}
