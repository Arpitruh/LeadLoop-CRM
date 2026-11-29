"use client";
import {hasCapability, roleLabel, type WorkspaceRole} from "@/lib/permissions";
import { usePathname,useRouter } from "next/navigation";
import Link from "next/link";
import { useEffect,useRef,useState } from "react";
import { LayoutDashboard, ContactRound, KanbanSquare, CalendarCheck2, ChartNoAxesCombined, UsersRound, Settings2, LogOut, Menu, X, ChevronDown, CirclePlus, Zap, Workflow, MessageSquare, Receipt, Sparkles, CreditCard, ShieldCheck, Cable, Activity, Smartphone } from "lucide-react";
import {useOnline} from "@/components/pwa-provider";
import { authClient } from "@/lib/auth-client";
type Space = { businessId:string; role:WorkspaceRole; business:{name:string} };
const nav = [ {label:"Overview",to:"/dashboard",icon:LayoutDashboard}, {label:"Leads",to:"/leads",icon:ContactRound}, {label:"Pipeline",to:"/board",icon:KanbanSquare}, {label:"Follow-ups",to:"/tasks",icon:CalendarCheck2}, {label:"Reports",to:"/reports",icon:ChartNoAxesCombined}, {label:"Team",to:"/team",icon:UsersRound}, {label:"Automations",to:"/automations",icon:Workflow},{label:"Communications",to:"/communications",icon:MessageSquare},{label:"Revenue",to:"/revenue",icon:Receipt},{label:"Intelligence",to:"/intelligence",icon:Sparkles},{label:"Integrations",to:"/integrations",icon:Cable},{label:"Monitoring",to:"/monitoring",icon:Activity},{label:"Billing",to:"/billing",icon:CreditCard},{label:"Audit log",to:"/audit",icon:ShieldCheck},{label:"Mobile app",to:"/mobile",icon:Smartphone},{label:"Settings",to:"/settings",icon:Settings2} ];
export default function AppShell({children,user,spaces,activeId,role,demo=false}:{children:React.ReactNode,user:{name:string,email:string},spaces:Space[],activeId:string,role:WorkspaceRole,demo?:boolean}) {
  const online=useOnline(); const pathname=usePathname(); const router=useRouter(); const [open,setOpen]=useState(false); const [switching,setSwitching]=useState(false);
  const menuRef=useRef<HTMLElement>(null);
  useEffect(()=>{
    if(!open)return;
    const media=window.matchMedia("(min-width: 1024px)");
    if(media.matches)return;
    const opener=document.activeElement instanceof HTMLElement?document.activeElement:null;
    menuRef.current?.querySelector<HTMLButtonElement>('button[aria-label="Close menu"]')?.focus();
    const oldOverflow=document.body.style.overflow;document.body.style.overflow="hidden";
    function onKey(event:KeyboardEvent){
      if(event.key==="Escape"){event.preventDefault();setOpen(false);}
      if(event.key==="Tab"){
        const items=Array.from(menuRef.current?.querySelectorAll<HTMLElement>('a[href],button:not(:disabled),select:not(:disabled)')??[]);
        const first=items[0],last=items.at(-1);
        if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
        else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
      }
    }
    const onResize=()=>{if(media.matches)setOpen(false);};
    document.addEventListener("keydown",onKey);media.addEventListener("change",onResize);
    return ()=>{document.removeEventListener("keydown",onKey);media.removeEventListener("change",onResize);document.body.style.overflow=oldOverflow;if(opener?.isConnected)opener.focus();};
  },[open]);
  const [resetting,setResetting]=useState(false);
  const [demoError,setDemoError]=useState("");
  // Session boundaries require a fresh document, not cached private route content.
  function navigateAfterDemo(path: "/login" | "/dashboard") {
    window.location.assign(new URL(path, window.location.origin).href);
  }
  async function exitDemo() {
    setDemoError("");
    try {
      const response=await fetch("/api/demo",{method:"DELETE"});
      if(!response.ok) throw new Error("Unable to exit demo. Try again.");
      navigateAfterDemo("/login");
    } catch (cause) { setDemoError(cause instanceof Error ? cause.message : "Unable to exit demo"); }
  }
  async function resetDemo() {
    setResetting(true);setDemoError("");
    try {
      const exit=await fetch("/api/demo",{method:"DELETE"});
      if(!exit.ok) throw new Error("Unable to reset demo. Try again.");
      const start=await fetch("/api/demo",{method:"POST"});
      navigateAfterDemo(start.ok?"/dashboard":"/login");
    } catch (cause) { setDemoError(cause instanceof Error ? cause.message : "Unable to reset demo"); }
    finally { setResetting(false); }
  }
  const current=spaces.find(s=>s.businessId===activeId)||spaces[0];
  async function switchWorkspace(id:string){ setSwitching(true); const res=await fetch("/api/v1/workspace/switch",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({businessId:id})}); setSwitching(false); if(res.ok){ router.push("/dashboard");router.refresh();setOpen(false); } }
  const sidebar=<div className="h-full flex flex-col bg-white border-r border-slate-200">
    <div className="h-20 px-6 flex items-center gap-3 border-b border-slate-100"><div className="h-9 w-9 rounded-xl bg-[#0f766e] text-white flex items-center justify-center shadow-sm"><Zap fill="white" size={20}/></div><span className="heading text-[23px]">LeadLoop<span className="text-teal-600">.</span></span><button className="ml-auto lg:hidden" onClick={()=>setOpen(false)} aria-label="Close menu"><X size={20}/></button></div>
    <div className="px-4 pt-6"><p className="small-section px-3 mb-3">Workspace</p><div className="relative"><select aria-label="Select workspace" disabled={switching||demo} className="field field-with-chevron bg-slate-50 text-xs font-semibold appearance-none" value={activeId} onChange={e=>switchWorkspace(e.target.value)}>{spaces.map(s=><option key={s.businessId} value={s.businessId}>{s.business.name}</option>)}</select><ChevronDown size={14} aria-hidden="true" className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"/></div></div>
    <nav className="flex-1 min-h-0 overflow-y-auto px-4 pt-7 space-y-1" aria-label="Main navigation"><p className="small-section px-3 mb-3">Your workspace</p>{nav.filter(n=>(n.label==="Team"||n.label==="Audit log"||n.label==="Integrations"||n.label==="Monitoring")?hasCapability(role,"manageTeam"):n.label==="Automations"?hasCapability(role,"manageAutomation"):n.label==="Revenue"?hasCapability(role,"manageRevenue"):n.label==="Billing"?hasCapability(role,"manageBilling"):true).map(n=>{const Icon=n.icon; const selected=pathname===n.to||(n.to==="/leads"&&pathname.startsWith("/leads/"));return <Link onClick={()=>setOpen(false)} href={n.to} key={n.to} className={`flex gap-3 items-center px-3.5 h-[43px] rounded-xl text-[13px] font-semibold transition-colors ${selected?"text-teal-800 bg-[#e4f5f0]":"text-slate-600 hover:bg-slate-50"}`}><Icon size={18} strokeWidth={selected?2.2:1.8}/>{n.label}{selected&&<span className="ml-auto h-1.5 w-1.5 bg-teal-600 rounded-full"/>}</Link>})}</nav>
    <div className="px-4 pb-4">{!demo&&<Link href="/onboarding" className="flex items-center gap-2 text-xs font-bold px-3 text-teal-700 py-3"><CirclePlus size={16}/> Create another workspace</Link>}<div className="flex gap-3 border border-slate-200 rounded-xl p-3 items-center"><div className="rounded-lg h-10 w-10 bg-amber-100 text-amber-800 flex items-center justify-center font-extrabold text-sm">{user.name.slice(0,1).toUpperCase()}</div><div className="min-w-0 flex-1"><p className="truncate font-bold text-xs">{user.name}</p><p className="truncate text-[10px] muted">{demo?"Temporary sandbox":user.email}</p></div><button title="Log out" aria-label="Log out" onClick={async()=>{if(demo){await exitDemo();return;}await authClient.signOut();router.push("/login");router.refresh();}} className="text-slate-400 hover:text-rose-600"><LogOut size={17}/></button></div></div>
  </div>;
  return <div className="min-h-screen"><aside className="hidden lg:block fixed inset-y-0 left-0 w-[248px] z-20">{sidebar}</aside>{open&&<><div onClick={()=>setOpen(false)} className="fixed inset-0 bg-slate-900/50 z-40 lg:hidden"/><aside ref={menuRef} role="dialog" aria-modal="true" aria-label="Workspace menu" className="fixed inset-y-0 left-0 w-[270px] max-w-full z-50 lg:hidden mobile-sidebar">{sidebar}</aside></>}
    <div className="min-w-0 lg:pl-[248px]"><header className="mobile-header h-[76px] bg-white border-b border-slate-200 flex items-center justify-between px-5 lg:px-9 sticky top-0 z-10"><div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-4"><button aria-label="Open menu" aria-expanded={open} className="lg:hidden shrink-0" onClick={()=>setOpen(true)}><Menu/></button><div className="min-w-0"><p className="truncate text-xs text-slate-400 font-semibold">Workspace <span className="mx-2">/</span> {nav.find(n=>pathname.startsWith(n.to))?.label || "CRM"}</p><p className="truncate font-bold text-sm mt-1">{current?.business.name}</p></div></div><div className="flex shrink-0 items-center gap-3"><span className="hidden sm:inline-flex text-xs rounded-full bg-slate-100 px-3 py-1.5 font-bold text-slate-600">{roleLabel(role)}</span>{pathname!=="/leads/new"&&<Link href="/leads/new" aria-label="New lead" className="btn btn-primary"><CirclePlus size={16}/><span className="hidden sm:inline">New lead</span></Link>}</div></header>{demo&&<div role="status" className="flex flex-wrap items-center justify-between gap-3 bg-amber-50 border-b border-amber-200 px-5 lg:px-9 py-3 text-sm text-amber-900"><span><strong>Demo workspace</strong> · Sample data only. Changes expire after one hour. Email, team changes and settings are disabled.</span>{demoError&&<span role="alert" className="text-rose-700">{demoError}</span>}<button className="btn btn-secondary text-xs" disabled={resetting} onClick={resetDemo}>{resetting?"Resetting…":"Reset demo"}</button></div>}{!online&&<div className="bg-amber-50 text-amber-900 px-4 py-2 text-xs font-semibold" role="status">Offline · Existing screen only. Reconnect before saving or navigating.</div>}<main className="mobile-main min-w-0 max-w-[1560px] mx-auto p-4 sm:p-5 md:p-7 lg:p-9">{children}</main></div>
    <nav aria-label="Mobile quick actions" className="mobile-bottom-nav lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 grid grid-cols-5 text-xs">
     {[{name:"Home",to:"/dashboard",icon:LayoutDashboard},{name:"Leads",to:"/leads",icon:ContactRound},{name:"Add",to:"/leads/new",icon:CirclePlus},{name:"Tasks",to:"/tasks",icon:CalendarCheck2}].map(item=>{const selected=pathname===item.to||(item.to==="/leads"&&pathname.startsWith("/leads/")&&pathname!=="/leads/new");return <Link key={item.to} href={item.to} aria-label={"Mobile "+item.name} aria-current={selected?"page":undefined} className={"flex flex-col items-center justify-center gap-1 min-h-[56px] font-bold "+(selected?"text-teal-700 bg-teal-50":"text-slate-600")}><item.icon size={22}/><span>{item.name}</span></Link>;})}
     <button type="button" aria-label="Mobile more" aria-expanded={open} onClick={()=>setOpen(true)} className="flex flex-col items-center justify-center gap-1 min-h-[56px] text-slate-600 font-bold"><Menu size={22}/><span>More</span></button>
    </nav>
  </div>;
}
