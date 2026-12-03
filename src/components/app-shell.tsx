"use client";
import { roleLabel, type WorkspaceRole } from "@/lib/permissions";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  LayoutDashboard,
  ContactRound,
  CalendarCheck2,
  Menu,
  CirclePlus,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { navigation as nav } from "./workspace-navigation";
import CommandMenu from "./command-menu";
import NotificationCenter from "./notification-center";
import ThemeToggle from "./theme-toggle";
import WorkspaceSidebar, { type Space } from "./workspace-sidebar";
import { useOnline } from "@/components/pwa-provider";
import { authClient } from "@/lib/auth-client";
export default function AppShell({
  children,
  user,
  userId,
  spaces,
  activeId,
  role,
  demo = false,
}: {
  children: React.ReactNode;
  user: { name: string; email: string };
  userId: string;
  spaces: Space[];
  activeId: string;
  role: WorkspaceRole;
  demo?: boolean;
}) {
  const online = useOnline();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [switching, setSwitching] = useState(false);
  const menuRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return;
    const media = window.matchMedia("(min-width: 1024px)");
    if (media.matches) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    menuRef.current?.querySelector<HTMLButtonElement>('button[aria-label="Close menu"]')?.focus();
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKey(event: KeyboardEvent) {
      // Radix owns keyboard navigation while its portalled select menu is open.
      if (event.defaultPrevented || document.querySelector('.glass-menu[data-state="open"]'))
        return;
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
      }
      if (event.key === "Tab") {
        const items = Array.from(
          menuRef.current?.querySelectorAll<HTMLElement>(
            "a[href],button:not(:disabled),select:not(:disabled)",
          ) ?? [],
        );
        const first = items[0],
          last = items.at(-1);
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    }
    const onResize = () => {
      if (media.matches) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    media.addEventListener("change", onResize);
    return () => {
      document.removeEventListener("keydown", onKey);
      media.removeEventListener("change", onResize);
      document.body.style.overflow = oldOverflow;
      if (opener?.isConnected) opener.focus();
    };
  }, [open]);
  const [resetting, setResetting] = useState(false);
  const [demoError, setDemoError] = useState("");
  // Session boundaries require a fresh document, not cached private route content.
  function navigateAfterDemo(path: "/login" | "/dashboard") {
    window.location.assign(new URL(path, window.location.origin).href);
  }
  async function exitDemo() {
    setDemoError("");
    try {
      const response = await fetch("/api/demo", { method: "DELETE" });
      if (!response.ok) throw new Error("Unable to exit demo. Try again.");
      navigateAfterDemo("/login");
    } catch (cause) {
      setDemoError(cause instanceof Error ? cause.message : "Unable to exit demo");
    }
  }
  async function resetDemo() {
    setResetting(true);
    setDemoError("");
    try {
      const exit = await fetch("/api/demo", { method: "DELETE" });
      if (!exit.ok) throw new Error("Unable to reset demo. Try again.");
      const start = await fetch("/api/demo", { method: "POST" });
      navigateAfterDemo(start.ok ? "/dashboard" : "/login");
    } catch (cause) {
      setDemoError(cause instanceof Error ? cause.message : "Unable to reset demo");
    } finally {
      setResetting(false);
    }
  }
  const current = spaces.find((s) => s.businessId === activeId) || spaces[0];
  async function switchWorkspace(id: string) {
    setSwitching(true);
    const res = await fetch("/api/v1/workspace/switch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ businessId: id }),
    });
    setSwitching(false);
    if (res.ok) {
      router.push("/dashboard");
      router.refresh();
      setOpen(false);
    }
  }
  async function logout() {
    if (demo) {
      await exitDemo();
      return;
    }
    await authClient.signOut();
    router.push("/login");
    router.refresh();
  }
  const sidebar = (
    <WorkspaceSidebar
      spaces={spaces}
      activeId={activeId}
      role={role}
      user={user}
      demo={demo}
      pathname={pathname}
      switching={switching}
      switchWorkspace={switchWorkspace}
      close={() => setOpen(false)}
      logout={logout}
    />
  );
  return (
    <div className="workspace-shell min-h-screen">
      <aside
        className={`desktop-sidebar hidden lg:block fixed inset-y-0 left-0 z-20 ${collapsed ? "is-collapsed" : ""}`}
      >
        {sidebar}
      </aside>
      {open && (
        <>
          <div
            onClick={() => setOpen(false)}
            className="fixed inset-0 bg-slate-900/50 z-40 lg:hidden"
          />
          <aside
            ref={menuRef}
            role="dialog"
            aria-modal="true"
            aria-label="Workspace menu"
            className="fixed inset-y-0 left-0 w-[270px] max-w-full z-50 lg:hidden mobile-sidebar"
          >
            {sidebar}
          </aside>
        </>
      )}
      <div className={`workspace-main min-w-0 ${collapsed ? "is-collapsed" : ""}`}>
        <header className="mobile-header h-[64px] glass-surface border-b border-slate-200 flex items-center justify-between px-5 lg:px-9 sticky top-0 z-10">
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-4">
            <button
              aria-label="Open menu"
              aria-expanded={open}
              className="lg:hidden shrink-0"
              onClick={() => setOpen(true)}
            >
              <Menu />
            </button>
            <button
              type="button"
              className="icon-btn sidebar-collapse"
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              onClick={() => setCollapsed((v) => !v)}
            >
              {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            </button>
            <div className="min-w-0">
              <p className="truncate text-xs text-slate-400 font-semibold">
                Workspace <span className="mx-2">/</span>{" "}
                {nav.find((n) => pathname.startsWith(n.to))?.label || "CRM"}
              </p>
              <p className="truncate font-bold text-sm mt-1">{current?.business.name}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <CommandMenu key={activeId + JSON.stringify(role)} role={role} />
            <NotificationCenter
              key={activeId + ":" + userId + JSON.stringify(role)}
              businessId={activeId}
              userId={userId}
            />
            <ThemeToggle />
            <span className="hidden sm:inline-flex text-xs rounded-full bg-slate-100 px-3 py-1.5 font-bold text-slate-600">
              {roleLabel(role)}
            </span>
            {pathname !== "/leads/new" && (
              <Link href="/leads/new" aria-label="New lead" className="btn btn-primary">
                <CirclePlus size={16} />
                <span className="hidden sm:inline">New lead</span>
              </Link>
            )}
          </div>
        </header>
        {demo && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 bg-amber-50 border-b border-amber-200 px-5 lg:px-9 py-3 text-sm text-amber-900"
          >
            <span>
              <strong>Demo workspace</strong> · Sample data only. Changes expire after one hour.
              Email, team changes and settings are disabled.
            </span>
            {demoError && (
              <span role="alert" className="text-rose-700">
                {demoError}
              </span>
            )}
            <button className="btn btn-secondary text-xs" disabled={resetting} onClick={resetDemo}>
              {resetting ? "Resetting…" : "Reset demo"}
            </button>
          </div>
        )}
        {!online && (
          <div className="bg-amber-50 text-amber-900 px-4 py-2 text-xs font-semibold" role="status">
            Offline · Existing screen only. Reconnect before saving or navigating.
          </div>
        )}
        <main className="mobile-main min-w-0 max-w-[1560px] mx-auto p-4 sm:p-5 md:p-7 lg:p-7">
          {children}
        </main>
      </div>
      <nav
        aria-label="Mobile quick actions"
        className="mobile-bottom-nav lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 grid grid-cols-5 text-xs"
      >
        {[
          { name: "Home", to: "/dashboard", icon: LayoutDashboard },
          { name: "Leads", to: "/leads", icon: ContactRound },
          { name: "Add", to: "/leads/new", icon: CirclePlus },
          { name: "Tasks", to: "/tasks", icon: CalendarCheck2 },
        ].map((item) => {
          const selected =
            pathname === item.to ||
            (item.to === "/leads" && pathname.startsWith("/leads/") && pathname !== "/leads/new");
          return (
            <Link
              key={item.to}
              href={item.to}
              aria-label={"Mobile " + item.name}
              aria-current={selected ? "page" : undefined}
              className={
                "flex flex-col items-center justify-center gap-1 min-h-[56px] font-bold " +
                (selected ? "text-teal-700 bg-teal-50" : "text-slate-600")
              }
            >
              <item.icon size={22} />
              <span>{item.name}</span>
            </Link>
          );
        })}
        <button
          type="button"
          aria-label="Mobile more"
          aria-expanded={open}
          onClick={() => setOpen(true)}
          className="flex flex-col items-center justify-center gap-1 min-h-[56px] text-slate-600 font-bold"
        >
          <Menu size={22} />
          <span>More</span>
        </button>
      </nav>
    </div>
  );
}
