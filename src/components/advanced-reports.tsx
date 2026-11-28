import {tenantDb} from "@/lib/tenant-db";
import type { Prisma } from "@/generated/prisma/client";
import {formatMoney,sourceName} from "@/components/ui";
export default async function AdvancedReports({where,businessId,currency}:{where:Prisma.LeadWhereInput;businessId:string;currency:string}){
 const prisma=tenantDb(businessId);
 const now=new Date(),week=new Date(now.getTime()-7*86400000),month=new Date(now.getTime()-30*86400000);
 const [sources,owners,stages,old,stalled,finished,members]=await Promise.all([
  prisma.lead.groupBy({by:["source","stage"],where,_count:{_all:true},_sum:{valueMinor:true}}),
  prisma.lead.groupBy({by:["assignedToId","stage"],where,_count:{_all:true},_sum:{valueMinor:true}}),
  prisma.lead.groupBy({by:["stage"],where,_sum:{valueMinor:true}}),
  prisma.lead.count({where:{...where,stage:{notIn:["WON","LOST"]},createdAt:{lt:month}}}),
  prisma.lead.count({where:{...where,stage:{notIn:["WON","LOST"]},updatedAt:{lt:week}}}),
  prisma.lead.findMany({where:{...where,closedAt:{not:null},stage:{in:["WON","LOST"]}},select:{createdAt:true,closedAt:true},take:10000,orderBy:{closedAt:"desc"}}),
  prisma.membership.findMany({where:{businessId},include:{user:{select:{name:true}}}}),
 ]);
 const weighted=stages.reduce((sum,s)=>sum+(s._sum.valueMinor??0)*({NEW:.1,CONTACTED:.35,QUOTE_SENT:.65,WON:0,LOST:0}[s.stage]),0);
 const duration=finished.length?finished.reduce((sum,x)=>sum+Math.max(0,(x.closedAt!.getTime()-x.createdAt.getTime())/86400000),0)/finished.length:0;
 return <div className="space-y-5 mt-5"><div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">{[[ "Weighted open pipeline",formatMoney(Math.round(weighted),currency),"Illustrative 10% / 35% / 65% stage weights"],["Older than 30 days",old,"Open opportunities"],["Inactive for 7 days",stalled,"Last updated before "+week.toLocaleDateString()],["Average sales cycle",duration.toFixed(1)+" days","Up to 10,000 most recent closed deals"]].map(([label,v,sub])=><div className="card p-5" key={label}><p className="muted text-xs">{label}</p><p className="heading text-xl mt-2">{v}</p><p className="muted text-xs mt-2">{sub}</p></div>)}</div><section className="card overflow-x-auto p-5"><h2 className="heading text-lg mb-4">Source performance</h2><table className="table"><thead><tr><th>Source</th><th>Leads</th><th>Won</th><th>Win rate</th><th>Won value</th></tr></thead><tbody>{[...new Set(sources.map(s=>s.source))].map(source=>{const g=sources.filter(s=>s.source===source),won=g.find(s=>s.stage==="WON"),lost=g.find(s=>s.stage==="LOST"),closed=(won?._count._all??0)+(lost?._count._all??0);return <tr key={source}><td>{sourceName[source]}</td><td>{g.reduce((n,s)=>n+s._count._all,0)}</td><td>{won?._count._all??0}</td><td>{closed?Math.round((won?._count._all??0)/closed*100):0}%</td><td>{formatMoney(won?._sum.valueMinor??0,currency)}</td></tr>})}</tbody></table></section><section className="card overflow-x-auto p-5"><h2 className="heading text-lg mb-4">Team performance</h2><table className="table"><thead><tr><th>Teammate</th><th>Leads</th><th>Won</th><th>Won value</th></tr></thead><tbody>{[...new Set(owners.map(o=>o.assignedToId))].map(id=>{const g=owners.filter(o=>o.assignedToId===id),won=g.find(o=>o.stage==="WON");return <tr key={id??"unassigned"}><td>{id?members.find(m=>m.userId===id)?.user.name??"Former member":"Unassigned"}</td><td>{g.reduce((n,o)=>n+o._count._all,0)}</td><td>{won?._count._all??0}</td><td>{formatMoney(won?._sum.valueMinor??0,currency)}</td></tr>})}</tbody></table><p className="text-xs muted mt-3">As of {now.toLocaleDateString()} · scoped to accessible leads.</p></section></div>;
}
