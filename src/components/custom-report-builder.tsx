"use client";
import {useState} from "react";
import {Download,SlidersHorizontal,BarChart3} from "lucide-react";
import {stageName,sourceName,stages} from "@/components/ui";
import type {BuiltReport,ReportFilters,ReportMetric} from "@/lib/report-builder";

type Option={id:string;name:string};
const groupOptions={source:"Lead source",assignee:"Team member",pipeline:"Pipeline",month:"Calendar month",stage:"Current stage"};
function money(value:number,currency:string){
 return new Intl.NumberFormat("en-IN",{style:"currency",currency,minimumFractionDigits:2,maximumFractionDigits:2}).format(value/100);
}
async function runRequest(filters:ReportFilters,format:"json"|"csv"){
 const response=await fetch("/api/v1/reports/custom",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({filters,format})});
 if(!response.ok){const j=await response.json();throw Error(j.error?.message||"Report request failed");}
 return response;
}
function ValueBreakdown({row,field}:{row:ReportMetric;field:"openMinor"|"weightedMinor"|"wonMinor"}){
 return row.money.length?<>{row.money.map(m=><div key={m.currencyCode} className="whitespace-nowrap">{money(m[field],m.currencyCode)} <span className="muted text-[10px]">{m.currencyCode}</span></div>)}</>:<span>—</span>;
}
export default function CustomReportBuilder({initial,pipelines,members,currencies,timezone,readAll,canExport}:{initial:ReportFilters;pipelines:Option[];members:Option[];currencies:string[];timezone:string;readAll:boolean;canExport:boolean}){
 const [filters,setFilters]=useState(initial);
 const [result,setResult]=useState<BuiltReport|null>(null);
 const [busy,setBusy]=useState<"report"|"export"|null>(null);
 const [error,setError]=useState("");
 function change<K extends keyof ReportFilters>(key:K,value:ReportFilters[K]){setFilters(f=>({...f,[key]:value}));}
 async function analyze(){
  setBusy("report");setError("");setResult(null);
  try{const response=await runRequest(filters,"json");setResult((await response.json()).data);}catch(e){setError(e instanceof Error?e.message:"Report request failed");}finally{setBusy(null);}
 }
 async function download(){
  if(!result)return;
  setBusy("export");setError("");
  try{
   const response=await runRequest(result.filters,"csv"),blob=await response.blob(),url=URL.createObjectURL(blob);
   try{const a=document.createElement("a");a.href=url;a.download="leadloop-custom-report.csv";a.click();}finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}
  }catch(e){setError(e instanceof Error?e.message:"Export failed");}finally{setBusy(null);}
 }
 const dirty=result&&Object.keys({...filters,...result.filters}).some(k=>filters[k as keyof ReportFilters]!==result.filters[k as keyof ReportFilters]);
 const maxMonth=Math.max(1,...(result?.months.map(m=>m.leads)??[]));
 return <section className="card p-4 sm:p-6 min-w-0 space-y-5 mb-5">
  <div className="flex flex-wrap justify-between gap-3 items-start"><div className="min-w-0"><p className="text-xs font-bold uppercase tracking-wider text-teal-700">Analytics studio</p><h2 className="heading text-xl mt-1">Custom report builder</h2><p className="muted text-sm mt-1">Explore a filtered lead cohort, compare segments and export aggregate results.</p></div><div className="p-3 bg-teal-50 text-teal-700 rounded-xl"><SlidersHorizontal size={22}/></div></div>
  <form onSubmit={e=>{e.preventDefault();void analyze();}} className="space-y-4">
   <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
    <label className="label min-w-0">From date<input type="date" required className="field w-full min-w-0" value={filters.from} onChange={e=>change("from",e.target.value)}/></label>
    <label className="label min-w-0">To date<input type="date" required min={filters.from} className="field w-full min-w-0" value={filters.to} onChange={e=>change("to",e.target.value)}/></label>
    <label className="label">Date basis<select aria-label="Date basis" className="field" value={filters.dateBasis} onChange={e=>change("dateBasis",e.target.value as ReportFilters["dateBasis"])}><option value="created">Lead creation date</option><option value="closed">Lead closure date</option></select></label>
    <label className="label">Group by<select aria-label="Group by" className="field" value={filters.groupBy} onChange={e=>change("groupBy",e.target.value as ReportFilters["groupBy"])}>{Object.entries(groupOptions).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
    <label className="label">Lead source<select aria-label="Lead source" className="field" value={filters.source??""} onChange={e=>change("source",(e.target.value||undefined) as ReportFilters["source"])}><option value="">All sources</option>{Object.entries(sourceName).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
    <label className="label">Current stage<select aria-label="Current stage" className="field" value={filters.stage??""} onChange={e=>change("stage",(e.target.value||undefined) as ReportFilters["stage"])}><option value="">All stages</option>{stages.map(s=><option key={s} value={s}>{stageName[s]}</option>)}</select></label>
    <label className="label">Pipeline<select aria-label="Pipeline" className="field" value={filters.pipelineId===undefined?"all":filters.pipelineId||"standard"} onChange={e=>change("pipelineId",e.target.value==="all"?undefined:e.target.value==="standard"?"":e.target.value)}><option value="all">All pipelines</option><option value="standard">Standard sales</option>{pipelines.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
    {readAll&&<label className="label">Assigned to<select aria-label="Assigned to" className="field" value={filters.assignee===undefined?"all":filters.assignee||"unassigned"} onChange={e=>change("assignee",e.target.value==="all"?undefined:e.target.value==="unassigned"?"":e.target.value)}><option value="all">All assignees</option><option value="unassigned">Unassigned</option>{members.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}
    <label className="label">Currency<select aria-label="Currency" className="field" value={filters.currency??""} onChange={e=>change("currency",e.target.value||undefined)}><option value="">All currencies (separate)</option>{currencies.map(c=><option key={c}>{c}</option>)}</select></label>
   </div>
   <p className="muted text-xs">Dates are inclusive in {timezone}. Maximum 366 calendar days. {filters.dateBasis==="created"?"Results show current outcomes of leads created in the period.":"Only currently closed leads with a closure date in the period."}</p>
   <div className="flex flex-wrap items-center gap-2"><button className="btn btn-primary" disabled={!!busy}><BarChart3 size={16}/>{busy==="report"?"Generating…":"Run report"}</button><button type="button" className="btn btn-secondary" disabled={!!busy} onClick={()=>{setFilters(initial);setResult(null);setError("");}}>Reset filters</button><button type="button" className="btn btn-secondary" disabled={!result||!canExport||!!busy||!!dirty} onClick={()=>void download()}><Download size={16}/>{busy==="export"?"Downloading…":"Download CSV"}</button></div>
   {!canExport&&<p className="muted text-xs">CSV export requires export permission and a regular account.</p>}
   {dirty&&<p className="muted text-xs">Filters changed. Run report again to update these results and enable export.</p>}
  </form>
  {busy&&<p role="status" className="text-sm muted">{busy==="report"?"Calculating report…":"Preparing CSV…"}</p>}
  {error&&<p role="alert" className="text-sm text-rose-700 break-words">{error}</p>}
  {result&&<div className="space-y-5">
   <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs muted">Report period: {result.filters.from} – {result.filters.to} · {result.filters.dateBasis==="created"?"Created cohort":"Closed cohort"} · grouped by {groupOptions[result.filters.groupBy]}. No archived or inaccessible leads.</div>
   <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
    {[[ "Matching leads",result.summary.leads],["Open pipeline",result.summary.open],["Closed won / lost",result.summary.won+" / "+result.summary.lost],["Completed win rate",result.summary.winRate===null?"—":result.summary.winRate+"%"]].map(([label,value])=><div key={label} className="border border-slate-200 rounded-xl p-3 min-w-0"><p className="muted text-xs">{label}</p><p className="heading text-xl mt-1 break-words">{value}</p></div>)}
   </div>
   <div><h3 className="heading text-lg">Revenue & forecast</h3><p className="text-xs muted mt-1">Known deal amounts, not cash received. Weighted open value uses 20% / 40% / 65% stage weights, not a time-bound prediction. Closed win rate = Won ÷ (Won + Lost).</p>
    {result.summary.money.length===0&&<p className="text-sm muted mt-3">No deal values in this report.</p>}
    {result.summary.money.map(m=><div key={m.currencyCode} className="border border-slate-200 rounded-xl p-3 mt-2 min-w-0"><p className="text-xs font-bold text-teal-700 mb-2">{m.currencyCode}</p><div className="grid sm:grid-cols-3 gap-3">{[["Open value",m.openMinor],["Weighted open estimate",m.weightedMinor],["Won value",m.wonMinor]].map(([label,value])=><div key={label} className="min-w-0"><p className="text-xs muted">{label}</p><p className="heading text-lg break-all">{money(Number(value),m.currencyCode)}</p></div>)}</div><p className="text-xs muted mt-2">{m.unvaluedOpen} open and {m.unvaluedWon} won leads missing value</p></div>)}
   </div>
   <div className="grid xl:grid-cols-2 gap-4">
    <section className="border border-slate-200 rounded-xl p-3 min-w-0"><h3 className="heading text-base">Sales funnel · current stages</h3><p className="muted text-xs mt-1">Current distribution, not historical stage-to-stage conversion.</p><div className="space-y-3 mt-4">{result.funnel.map(s=><div key={s.stage}><div className="flex justify-between gap-2 text-xs"><span>{stageName[s.stage]}</span><strong>{s.count}</strong></div><div className="h-3 rounded bg-slate-100 overflow-hidden mt-1"><div className={s.stage==="LOST"?"h-full bg-rose-400":"h-full bg-teal-600"} style={{width:(result.summary.leads?100*s.count/result.summary.leads:0)+"%"}}/></div></div>)}</div></section>
    <section className="border border-slate-200 rounded-xl p-3 min-w-0"><h3 className="heading text-base">Monthly outcome trend</h3><p className="muted text-xs mt-1">Current status of leads by {result.filters.dateBasis==="created"?"creation":"closure"} month.</p><div className="flex gap-3 text-xs mt-2 flex-wrap"><span className="text-teal-700">■ Open</span><span className="text-emerald-700">■ Won</span><span className="text-rose-600">■ Lost</span></div><div className="space-y-2 mt-3">{result.months.map(m=><div className="flex gap-2 items-center" key={m.key}><span className="text-[11px] muted shrink-0 w-14">{m.label}</span><div className="h-3 flex rounded overflow-hidden flex-1 bg-slate-100" aria-label={m.label+": "+m.open+" open, "+m.won+" won, "+m.lost+" lost"}><div className="bg-teal-600" style={{width:100*m.open/maxMonth+"%"}}/><div className="bg-emerald-400" style={{width:100*m.won/maxMonth+"%"}}/><div className="bg-rose-400" style={{width:100*m.lost/maxMonth+"%"}}/></div><strong className="text-xs w-8 text-right">{m.leads}</strong></div>)}</div></section>
   </div>
   <div><h3 className="heading text-lg">{groupOptions[result.filters.groupBy]} performance</h3><p className="muted text-xs mt-1">Counts are group totals; value breakdowns preserve each currency. Team groups use current lead assignment, not the closing salesperson.</p>
    {result.groups.length===0?<p className="text-sm muted mt-3">No matching leads. Try another filter or period.</p>:<div className="overflow-x-auto mt-3"><table className="table min-w-[760px]"><thead><tr><th>Group</th><th>Leads</th><th>Open</th><th>Won</th><th>Lost</th><th>Win rate</th><th>Open value</th><th>Weighted</th><th>Won value</th></tr></thead><tbody>{result.groups.map(g=><tr key={g.key??"null-group"}><td className="font-bold max-w-48 break-words">{g.label}</td><td>{g.leads}</td><td>{g.open}</td><td>{g.won}</td><td>{g.lost}</td><td>{g.winRate===null?"—":g.winRate+"%"}</td><td><ValueBreakdown row={g} field="openMinor"/></td><td><ValueBreakdown row={g} field="weightedMinor"/></td><td><ValueBreakdown row={g} field="wonMinor"/></td></tr>)}</tbody></table></div>}
   </div>
  </div>}
 </section>;
}
