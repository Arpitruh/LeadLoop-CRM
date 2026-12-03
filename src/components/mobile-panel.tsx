"use client";
import { useEffect, useState } from "react";
import { Bell, Download, Wifi, WifiOff, ShieldCheck, Smartphone } from "lucide-react";
import { useOnline, usePwa } from "@/components/pwa-provider";

type Config = { configured: boolean; publicKey: string | null; scheduled: boolean };
async function call(body?: object) {
  const response = await fetch(
    "/api/v1/mobile/push",
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          cache: "no-store",
        }
      : { cache: "no-store" },
  );
  const result = await response.json();
  if (!response.ok) throw Error(result.error?.message || "Unable to update notifications");
  return result.data;
}
async function registration() {
  if (
    !window.isSecureContext ||
    !("serviceWorker" in navigator) ||
    !("PushManager" in window) ||
    !("Notification" in window)
  )
    throw Error("Browser push is not available on this device.");
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) =>
      setTimeout(
        () => reject(Error("Service worker is not ready. Refresh the page and try again.")),
        5000,
      ),
    ),
  ]);
}
function applicationKey(key: string) {
  return Uint8Array.from(
    atob(key.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (key.length % 4)) % 4)),
    (c) => c.charCodeAt(0),
  );
}
export default function MobilePanel({ demo }: { demo: boolean }) {
  const online = useOnline(),
    pwa = usePwa();
  const [config, setConfig] = useState<Config | null>(null),
    [enabled, setEnabled] = useState(false),
    [localSubscription, setLocalSubscription] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  useEffect(() => {
    if (demo || !online) return;
    let alive = true;
    void (async () => {
      try {
        const settings: Config = await call();
        if (!alive) return;
        setConfig(settings);
        if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
        const reg = await navigator.serviceWorker.getRegistration("/");
        const subscription = await reg?.pushManager.getSubscription();
        if (!alive) return;
        setLocalSubscription(!!subscription);
        if (subscription) {
          const result = await call({ action: "status", endpoint: subscription.endpoint });
          if (alive) setEnabled(result.enabled);
        }
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "Unable to load device settings");
      }
    })();
    return () => {
      alive = false;
    };
  }, [demo, online]);
  async function enable() {
    if (!config?.publicKey || !config.scheduled || busy || !online) return;
    setBusy(true);
    setError("");
    setMessage("");
    let created: PushSubscription | null = null;
    try {
      if (!("Notification" in window))
        throw Error("Notifications are not supported. On iOS, install LeadLoop first.");
      const permission = await Notification.requestPermission();
      if (permission !== "granted")
        throw Error("Notification permission was not granted. Review your browser settings.");
      const reg = await registration(),
        old = await reg.pushManager.getSubscription();
      if (old) {
        await call({ action: "disable", endpoint: old.endpoint });
        if (!(await old.unsubscribe()))
          throw Error("Unable to replace the previous browser subscription");
      }
      created = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationKey(config.publicKey),
      });
      await call({ action: "enable", subscription: created.toJSON() });
      setEnabled(true);
      setLocalSubscription(true);
      setMessage("Reminders enabled for this login and workspace.");
    } catch (e) {
      if (created) await created.unsubscribe().catch(() => false);
      setEnabled(false);
      setError(e instanceof Error ? e.message : "Unable to enable reminders");
    } finally {
      setBusy(false);
    }
  }
  async function disable() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const reg = await registration(),
        subscription = await reg.pushManager.getSubscription();
      if (subscription) {
        await call({ action: "disable", endpoint: subscription.endpoint });
        if (!(await subscription.unsubscribe()))
          throw Error(
            "Server registration removed, but browser unsubscribe failed. Review browser notification settings.",
          );
      }
      setEnabled(false);
      setLocalSubscription(false);
      setMessage("Reminders disabled on this device.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to disable reminders");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="grid gap-5 xl:grid-cols-2 min-w-0">
      <section className="card p-5 sm:p-6 min-w-0">
        <div className="flex gap-3 items-center">
          <span className="rounded-xl p-3 bg-teal-50 text-teal-700">
            <Smartphone size={22} />
          </span>
          <div>
            <h2 className="heading text-lg">Install LeadLoop</h2>
            <p className="muted text-sm">Open your CRM from your home screen.</p>
          </div>
        </div>
        <div className="mt-5 p-4 rounded-xl bg-slate-50 text-sm space-y-3">
          {pwa.installed ? (
            <p className="text-teal-800 font-bold">Running as an installed app.</p>
          ) : pwa.prompt ? (
            <button className="btn btn-primary w-full sm:w-auto" onClick={() => void pwa.install()}>
              <Download size={17} /> Install app
            </button>
          ) : (
            <p className="font-bold">Install from your browser menu.</p>
          )}
          <p>
            <strong>Android / desktop:</strong> Open your browser menu and choose Install app or Add
            to home screen.
          </p>
          <p>
            <strong>iPhone / iPad:</strong> In Safari, use Share → Add to Home Screen.
          </p>
          <p className="text-xs muted">
            Installation depends on browser support. The website also works without installing.
          </p>
        </div>
      </section>
      <section className="card p-5 sm:p-6 min-w-0">
        <div className="flex gap-3 items-center">
          <span className="rounded-xl p-3 bg-teal-50 text-teal-700">
            {online ? <Wifi size={22} /> : <WifiOff size={22} />}
          </span>
          <div>
            <h2 className="heading text-lg">Connection & privacy</h2>
            <p className="muted text-sm">
              {online ? "Connected to a network" : "Device is offline"}
            </p>
          </div>
        </div>
        <div className="p-4 mt-5 rounded-xl bg-slate-50 text-sm space-y-2">
          <p className="flex gap-2 items-center font-bold">
            <ShieldCheck size={18} className="text-teal-700 shrink-0" /> Secure offline screen
          </p>
          <p>
            When the network is unavailable, LeadLoop can show its reconnect screen. Private CRM
            data, API responses and edits are not saved for offline use.
          </p>
          <p className="muted text-xs">
            Reconnect before saving changes. Background sync is not enabled.
          </p>
        </div>
      </section>
      <section className="card p-5 sm:p-6 xl:col-span-2 min-w-0">
        <div className="flex gap-3 items-center">
          <span className="rounded-xl p-3 bg-teal-50 text-teal-700">
            <Bell size={22} />
          </span>
          <div>
            <h2 className="heading text-lg">Follow-up reminders</h2>
            <p className="muted text-sm">
              Opt in to browser push notifications for your overdue assigned tasks.
            </p>
          </div>
        </div>
        <div className="mt-4 space-y-3 text-sm">
          <p>
            Reminders are checked by the daily scheduler, not at the exact task deadline.
            Notifications contain no customer details and open the follow-up list. Registration ends
            when the login session expires or is revoked.
          </p>
          {demo ? (
            <p className="rounded-lg bg-amber-50 p-3 text-amber-900">
              Push delivery is disabled in the demo workspace.
            </p>
          ) : config && !config.configured ? (
            <p className="rounded-lg bg-amber-50 p-3 text-amber-900">
              Web Push is not configured by the application administrator.
            </p>
          ) : config && !config.scheduled ? (
            <p className="rounded-lg bg-amber-50 p-3 text-amber-900">
              The reminder scheduler is not configured yet.
            </p>
          ) : !config ? (
            <p className="muted">Device settings are loading or unavailable.</p>
          ) : (
            <p className="font-bold text-teal-800">
              {enabled
                ? "Reminders enabled for this workspace"
                : "Reminders not enabled for this workspace"}
            </p>
          )}
          {!demo && (
            <div className="flex flex-wrap gap-2">
              <button
                className="btn btn-primary"
                disabled={busy || !online || enabled || !config?.publicKey || !config.scheduled}
                onClick={() => void enable()}
              >
                <Bell size={16} /> Enable reminders
              </button>
              <button
                className="btn btn-secondary"
                disabled={busy || !online || !localSubscription}
                onClick={() => void disable()}
              >
                Disable reminders
              </button>
            </div>
          )}
          {demo && (
            <button className="btn btn-secondary" disabled>
              Enable reminders
            </button>
          )}
          {message && (
            <p role="status" className="text-teal-800">
              {message}
            </p>
          )}
          {error && (
            <p role="alert" className="text-rose-700 break-words">
              {error}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
