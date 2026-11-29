import {requireWorkspace} from "@/lib/tenant";
import {isDemoUser} from "@/lib/demo";
import {Heading} from "@/components/ui";
import MobilePanel from "@/components/mobile-panel";
export default async function MobilePage(){const c=await requireWorkspace();return <><Heading title="Mobile app" subtitle="Install LeadLoop, manage device reminders and work comfortably on smaller screens."/><MobilePanel key={c.businessId} demo={isDemoUser(c.user.id)}/></>;}
