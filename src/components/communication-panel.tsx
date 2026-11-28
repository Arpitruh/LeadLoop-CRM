"use client";
import {useRef,useState} from "react";
import {useRouter} from "next/navigation";
import {RefreshCw,Mail,MessageSquare,CheckCircle2} from "lucide-react";
type Lead={id:string;title:string;contact:{name:string}};
type RecordView={id:string;leadId:string;channel:string;direction:string;subject:string|null;body:string;status:string;provider:string|null;createdAt:string;providerTimestamp:string|null;scheduledAt:string|null;lead:{title:string}};
const channels=["EMAIL","CALL","WHATSAPP","MEETING"];
const statusColors:Record<string,string>={RECEIVED:"bg-blue-50 text-blue-700",SENT:"bg-teal-50 text-teal-800",DELIVERED:"bg-emerald-50 text-emerald-700",READ:"bg-emerald-100 text-emerald-800",UNKNOWN:"bg-amber-50 text-amber-800",FAILED:"bg-rose-50 text-rose-700",CANCELLED:"bg-slate-100 text-slate-700"};
function displayStatus(record:RecordView){
 if(record.status==="SENT"&&record.provider==="NOTIFICATION_SERVICE")return "Sent to mail provider";
 if(record.status==="ACCEPTED")return "Provider accepted";
 if(record.status==="UNKNOWN")return "Unconfirmed";
 return record.status.replaceAll("_"," ");
}
export default function CommunicationPanel({leads,records,canSend,canWhatsApp,canGmail,canRefresh}:{leads:Lead[];records:RecordView[];canSend:boolean;canWhatsApp:boolean;canGmail:boolean;canRefresh:boolean}){
 const [leadId,setLead]=useState(leads[0]?.id??""),[channel,setChannel]=useState("EMAIL"),[direction,setDirection]=useState("OUTBOUND"),[subject,setSubject]=useState(""),[body,setBody]=useState(""),[status,setStatus]=useState("LOGGED"),[schedule,setSchedule]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState(""),[filter,setFilter]=useState("ALL"),[nextPage,setNextPage]=useState<string|null>(null);
 const router=useRouter(),retry=useRef<{key:string;id:string}|null>(null);
 const visible=filter==="ALL"?records:records.filter(r=>r.channel===filter);
 const canQueue=canSend&&channel==="EMAIL"&&direction==="OUTBOUND";
 const canReply=canWhatsApp&&channel==="WHATSAPP"&&direction==="OUTBOUND";
 async function run(path:string,data:unknown,method="POST"){
  const response=await fetch(path,{method,headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});const json=await response.json();
  if(!response.ok)throw Error(json.error?.message||"Unable to complete request");
  return json.data;
 }
 async function act(work:()=>Promise<void>){setBusy(true);setError("");setMessage("");try{await work();router.refresh();}catch(e){setError(e instanceof Error?e.message:"Unable to complete request");}finally{setBusy(false);}}
 function changeChannel(value:string){setChannel(value);setStatus("LOGGED");}
 function changeDirection(value:string){setDirection(value);setStatus("LOGGED");}
 async function submit(e:React.FormEvent){
  e.preventDefault();
  if((status==="QUEUED"||status==="SEND_WHATSAPP")&&!window.confirm("Send this message to the selected consenting contact?"))return;
  await act(async()=>{
   if(status==="SEND_WHATSAPP"){
    const key=JSON.stringify([leadId,body.trim()]);
    if(retry.current?.key!==key)retry.current={key,id:crypto.randomUUID()};
    const result=await run("/api/v1/communications/whatsapp",{leadId,body,requestId:retry.current.id});
    setMessage(result.status==="UNKNOWN"?"Message outcome is unconfirmed. Check the timeline before attempting another send.":`WhatsApp status: ${result.status}`);
    retry.current=null;
   }else{
    await run("/api/v1/communications",{leadId,channel,direction,subject,body,status,scheduledAt:schedule?new Date(schedule).toISOString():undefined});
    setMessage(status==="QUEUED"?"Email queued; delivery status will be refreshed.":"Communication saved.");
   }
   setBody("");setSubject("");setSchedule("");
  });
 }
 function sync(kind:"gmail"|"delivery",more=false){
  void act(async()=>{
   const result=await run("/api/v1/communications/sync",{kind,...(more&&nextPage?{pageToken:nextPage}:{})});
   if(kind==="gmail"){setNextPage(result.nextPageToken);setMessage(`Gmail: ${result.imported} imported, ${result.skipped} skipped (duplicates or unmatched leads).`);}
   else setMessage(`Delivery: ${result.checked} checked, ${result.updated} updated.`);
  });
 }
 return <div className="space-y-5">
  <section className="grid gap-3 md:grid-cols-3">
   <div className="card p-4"><div className="flex items-center gap-2 font-semibold"><Mail size={18} className="text-teal-700"/> Email delivery</div><p className="muted text-xs mt-2">{canSend?"Notification transport configured":"Manual logging available"}</p>{canRefresh&&<button className="btn btn-secondary mt-3" disabled={busy} onClick={()=>sync("delivery")}><RefreshCw size={15}/> Refresh statuses</button>}</div>
   <div className="card p-4"><div className="flex items-center gap-2 font-semibold"><MessageSquare size={18} className="text-teal-700"/> WhatsApp Business</div><p className="muted text-xs mt-2">{canWhatsApp?"Cloud API connected. Text replies within 24 hours.":"Manual logging; Cloud API not configured"}</p></div>
   <div className="card p-4"><div className="flex items-center gap-2 font-semibold"><CheckCircle2 size={18} className="text-teal-700"/> Gmail inbox</div><p className="muted text-xs mt-2">{canGmail?"Sync labeled inbound message previews to matching leads.":"Owner-managed Gmail sync is not available."}</p>{canGmail&&<div className="flex flex-wrap gap-2 mt-3"><button className="btn btn-secondary" disabled={busy} onClick={()=>sync("gmail")}>Sync latest</button>{nextPage&&<button className="btn btn-secondary" disabled={busy} onClick={()=>sync("gmail",true)}>Next page</button>}</div>}</div>
  </section>
  {message&&<p role="status" className="rounded-lg bg-teal-50 text-teal-800 p-3 text-sm">{message}</p>}
  {error&&<p role="alert" className="rounded-lg bg-rose-50 text-rose-700 p-3 text-sm">{error}</p>}
  <section className="card p-5"><h2 className="heading text-lg">Log a conversation or send a message</h2><p className="muted text-xs mt-2">Save manual conversations, drafts, consent-checked email or WhatsApp replies. Only configured transports can send.</p>
   <form className="grid sm:grid-cols-2 gap-3 mt-4" onSubmit={submit}>
    <label className="text-sm font-bold">Lead<select className="field" required value={leadId} disabled={busy} onChange={e=>setLead(e.target.value)}><option value="">Select a lead</option>{leads.map(l=><option key={l.id} value={l.id}>{l.contact.name} · {l.title}</option>)}</select></label>
    <label className="text-sm font-bold">Channel<select className="field" disabled={busy} value={channel} onChange={e=>changeChannel(e.target.value)}>{channels.map(c=><option key={c}>{c}</option>)}</select></label>
    <label className="text-sm font-bold">Direction<select className="field" value={direction} disabled={busy} onChange={e=>changeDirection(e.target.value)}><option>OUTBOUND</option><option>INBOUND</option></select></label>
    <label className="text-sm font-bold">Status<select className="field" value={status} disabled={busy} onChange={e=>setStatus(e.target.value)}><option value="LOGGED">Logged</option><option value="DRAFT">Draft</option>{canQueue&&<option value="QUEUED">Queue email for delivery</option>}{canReply&&<option value="SEND_WHATSAPP">Send WhatsApp reply</option>}</select></label>
    {status!=="SEND_WHATSAPP"&&<><label className="text-sm font-bold">Subject<input className="field" value={subject} maxLength={180} disabled={busy} onChange={e=>setSubject(e.target.value)}/></label><label className="text-sm font-bold">Planned time<input className="field" type="datetime-local" value={schedule} disabled={busy} onChange={e=>setSchedule(e.target.value)}/></label></>}
    {status==="SEND_WHATSAPP"&&<p className="text-xs muted sm:col-span-2">A verified inbound message in the last 24 hours and contact consent are required. Scheduled or template broadcasts are not supported.</p>}
    <label className="text-sm font-bold sm:col-span-2">Message / notes<textarea className="field" required rows={4} maxLength={4000} value={body} disabled={busy} onChange={e=>setBody(e.target.value)}/></label>
    <button className="btn btn-primary" disabled={busy||!leadId}>{busy?"Working…":status==="SEND_WHATSAPP"?"Send reply":"Save communication"}</button>
   </form>
  </section>
  <section className="card p-5"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="heading text-lg">Communication timeline</h2><label className="flex gap-2 items-center text-sm">Channel <select className="field w-auto" value={filter} onChange={e=>setFilter(e.target.value)}><option value="ALL">All channels</option>{channels.map(c=><option key={c}>{c}</option>)}</select></label></div>
   {!visible.length&&<p className="muted text-sm mt-3">No communication records.</p>}
   {visible.map(r=><article className="border-b py-4" key={r.id}><div className="flex flex-wrap justify-between gap-3"><p className="font-bold">{r.subject||r.channel} · {r.direction}</p><span className={"pill "+(statusColors[r.status]??"bg-slate-100")}>{displayStatus(r)}</span></div><p className="muted text-xs mt-1">{r.lead.title} · {new Date(r.providerTimestamp??r.createdAt).toLocaleString()}{r.provider?" · "+r.provider.replaceAll("_"," "):""}</p><p className="whitespace-pre-wrap break-words text-sm mt-2">{r.body}</p>{r.scheduledAt&&<p className="muted text-xs">Planned: {new Date(r.scheduledAt).toLocaleString()}</p>}{r.status==="DRAFT"&&<button className="btn btn-secondary mt-2" disabled={busy} onClick={()=>void act(async()=>{await run("/api/v1/communications",{id:r.id,status:"LOGGED"},"PATCH");})}>Mark logged</button>}</article>)}
  </section>
 </div>;
}
