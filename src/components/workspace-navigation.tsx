import {
  LayoutDashboard,
  ContactRound,
  KanbanSquare,
  CalendarCheck2,
  CalendarDays,
  ChartNoAxesCombined,
  UsersRound,
  Settings2,
  Workflow,
  MessageSquare,
  Receipt,
  Sparkles,
  CreditCard,
  ShieldCheck,
  Cable,
  Activity,
  Smartphone,
  Building2,
  UserRound,
} from "lucide-react";
import { hasCapability, type WorkspaceRole } from "@/lib/permissions";
export const navigation = [
  { label: "Overview", to: "/dashboard", icon: LayoutDashboard },
  { label: "Leads", to: "/leads", icon: ContactRound },
  { label: "Contacts", to: "/contacts", icon: UserRound },
  { label: "Companies", to: "/companies", icon: Building2 },
  { label: "Pipeline", to: "/board", icon: KanbanSquare },
  { label: "Follow-ups", to: "/tasks", icon: CalendarCheck2 },
  { label: "Calendar", to: "/calendar", icon: CalendarDays },
  { label: "Reports", to: "/reports", icon: ChartNoAxesCombined },
  { label: "Team", to: "/team", icon: UsersRound },
  { label: "Automations", to: "/automations", icon: Workflow },
  { label: "Communications", to: "/communications", icon: MessageSquare },
  { label: "Revenue", to: "/revenue", icon: Receipt },
  { label: "Intelligence", to: "/intelligence", icon: Sparkles },
  { label: "Integrations", to: "/integrations", icon: Cable },
  { label: "Monitoring", to: "/monitoring", icon: Activity },
  { label: "Billing", to: "/billing", icon: CreditCard },
  { label: "Audit log", to: "/audit", icon: ShieldCheck },
  { label: "Mobile app", to: "/mobile", icon: Smartphone },
  { label: "Settings", to: "/settings", icon: Settings2 },
];
export function visibleNavigation(role: WorkspaceRole) {
  return navigation.filter((n) =>
    ["Team", "Audit log", "Integrations", "Monitoring"].includes(n.label)
      ? hasCapability(role, "manageTeam")
      : n.label === "Automations"
        ? hasCapability(role, "manageAutomation")
        : n.label === "Revenue"
          ? hasCapability(role, "manageRevenue")
          : n.label === "Billing"
            ? hasCapability(role, "manageBilling")
            : ["Contacts", "Companies"].includes(n.label)
              ? hasCapability(role, "readAll")
              : true,
  );
}
