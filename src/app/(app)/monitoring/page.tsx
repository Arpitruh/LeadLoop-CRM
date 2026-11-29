import {notFound} from "next/navigation";
import {requireWorkspace} from "@/lib/tenant";
import {getMonitoringSnapshot} from "@/lib/monitoring";
import {Heading} from "@/components/ui";
import MonitoringPanel from "@/components/monitoring-panel";
export default async function Page(){
 const c=await requireWorkspace();if(c.role!=="OWNER")notFound();
 const snapshot=await getMonitoringSnapshot(c,24);
 return <><Heading title="Enterprise monitoring" subtitle="Observe API performance, service health and background queues in your workspace."/><MonitoringPanel initial={snapshot}/></>;
}
