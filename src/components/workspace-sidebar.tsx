"use client";
import Link from "next/link";
import { Zap, X, ChevronDown, CirclePlus, LogOut } from "lucide-react";
import { visibleNavigation } from "./workspace-navigation";
import { Avatar } from "./ui";
import type { WorkspaceRole } from "@/lib/permissions";
export type Space = { businessId: string; role: WorkspaceRole; business: { name: string } };
export default function WorkspaceSidebar({
  spaces,
  activeId,
  role,
  user,
  demo,
  pathname,
  switching,
  switchWorkspace,
  close,
  logout,
}: {
  spaces: Space[];
  activeId: string;
  role: WorkspaceRole;
  user: { name: string; email: string };
  demo: boolean;
  pathname: string;
  switching: boolean;
  switchWorkspace: (id: string) => void;
  close: () => void;
  logout: () => void;
}) {
  return (
    <div className="h-full flex flex-col glass-surface border-r border-slate-200 sidebar-inner">
      <div className="sidebar-brand h-16 px-5 flex items-center gap-3 border-b border-slate-100">
        <div className="h-9 w-9 rounded-xl bg-[#0f766e] text-white flex items-center justify-center shadow-sm">
          <Zap fill="white" size={20} />
        </div>
        <span className="heading text-[20px] sidebar-label">
          LeadLoop<span className="text-teal-600">.</span>
        </span>
        <button className="ml-auto lg:hidden" onClick={close} aria-label="Close menu">
          <X size={20} />
        </button>
      </div>
      <div className="px-4 pt-4 sidebar-label">
        <p className="small-section px-3 mb-3 sidebar-label">Workspace</p>
        <div className="relative">
          <select
            aria-label="Select workspace"
            disabled={switching || demo}
            className="field field-with-chevron bg-slate-50 text-xs font-semibold appearance-none"
            value={activeId}
            onChange={(e) => switchWorkspace(e.target.value)}
          >
            {spaces.map((s) => (
              <option key={s.businessId} value={s.businessId}>
                {s.business.name}
              </option>
            ))}
          </select>
          <ChevronDown
            size={14}
            aria-hidden="true"
            className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
          />
        </div>
      </div>
      <nav
        className="flex-1 min-h-0 overflow-y-auto px-3 pt-4 space-y-0.5 sidebar-nav"
        aria-label="Main navigation"
      >
        <p className="small-section px-3 mb-3 sidebar-label">Your workspace</p>
        {visibleNavigation(role).map((n) => {
          const Icon = n.icon;
          const selected =
            pathname === n.to || (n.to === "/leads" && pathname.startsWith("/leads/"));
          return (
            <Link
              onClick={close}
              href={n.to}
              key={n.to}
              title={n.label}
              aria-label={n.label}
              aria-current={selected ? "page" : undefined}
              className={`nav-item flex gap-3 items-center px-3 h-[38px] rounded-lg text-[13px] font-medium transition-colors ${selected ? "text-teal-800 bg-[#e4f5f0]" : "text-slate-600 hover:bg-slate-50"}`}
            >
              <Icon size={18} strokeWidth={selected ? 2.2 : 1.8} />
              <span className="sidebar-label">{n.label}</span>
              {selected && (
                <span className="sidebar-label ml-auto h-1.5 w-1.5 bg-teal-600 rounded-full" />
              )}
            </Link>
          );
        })}
      </nav>
      <div className="px-4 pb-4">
        {!demo && (
          <Link
            href="/onboarding"
            className="sidebar-label flex items-center gap-2 text-xs font-bold px-3 text-teal-700 py-3"
          >
            <CirclePlus size={16} /> Create another workspace
          </Link>
        )}
        <div className="sidebar-account flex gap-3 border border-slate-200 rounded-xl p-2 items-center">
          <Avatar name={user.name} />
          <div className="sidebar-label min-w-0 flex-1">
            <p className="truncate font-semibold text-xs">{user.name}</p>
            <p className="truncate text-[10px] muted">{demo ? "Temporary sandbox" : user.email}</p>
          </div>
          <button
            title="Log out"
            aria-label="Log out"
            onClick={logout}
            className="text-slate-400 hover:text-rose-600"
          >
            <LogOut size={17} />
          </button>
        </div>
      </div>
    </div>
  );
}
