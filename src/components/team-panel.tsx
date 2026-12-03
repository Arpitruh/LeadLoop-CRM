"use client";
import ScrollRegion from "@/components/scroll-region";
import { GlassSelect } from "@/components/glass-select";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { UserPlus, Trash2, Mail, UsersRound } from "lucide-react";
import { Avatar, formatDate } from "@/components/ui";
type Member = {
  userId: string;
  role: string;
  customRoleId: string | null;
  createdAt: string | Date;
  user: { id: string; name: string; email: string };
};
type Invitation = {
  id: string;
  invitedEmail: string;
  acceptedAt: string | Date | null;
  expiresAt: string | Date;
};
export default function TeamPanel({
  members,
  invitations,
  selfId,
  customRoles,
  demo = false,
}: {
  members: Member[];
  invitations: Invitation[];
  selfId: string;
  customRoles: { id: string; name: string }[];
  demo?: boolean;
}) {
  const [email, setEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("STAFF");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const router = useRouter();
  async function invite(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const r = await fetch("/api/v1/team/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, role: inviteRole }),
      });
      const x = await r.json();
      if (!r.ok) throw new Error(x.error?.message || "Could not invite");
      setMessage(`Invitation sent to ${email}`);
      setEmail("");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(false);
    }
  }
  async function changeRole(member: Member, role: string) {
    setBusy(true);
    setError("");
    try {
      const r = await fetch(`/api/v1/team/members/${member.userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          role.startsWith("custom:")
            ? { role: "STAFF", customRoleId: role.slice(7) }
            : { role, customRoleId: null },
        ),
      });
      const x = await r.json();
      if (!r.ok) throw new Error(x.error?.message || "Could not change role");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(false);
    }
  }
  async function remove(member: Member) {
    if (
      !window.confirm(
        `Remove ${member.user.name} from your team? Their assigned leads will be unassigned.`,
      )
    )
      return;
    setError("");
    setBusy(true);
    try {
      const r = await fetch(`/api/v1/team/members/${member.userId}`, { method: "DELETE" });
      const x = await r.json();
      if (!r.ok) throw new Error(x.error?.message || "Could not remove member");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-5">
      <section className="card p-6">
        <div className="flex gap-2 items-center mb-5">
          <UserPlus className="text-teal-600" size={21} />
          <h2 className="heading text-lg">Invite a teammate</h2>
        </div>
        <p className="text-sm muted mb-4">
          Add staff to this workspace. Invitations expire in seven days, and acceptance requires a
          verified matching email.
        </p>
        <form onSubmit={invite} className="flex flex-col sm:flex-row gap-3">
          <input
            type="email"
            disabled={demo}
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="field flex-1"
            placeholder="teammate@company.com"
            aria-label="Teammate email"
          />
          <GlassSelect
            className="field w-auto"
            aria-label="Invitation role"
            disabled={demo}
            value={inviteRole}
            onValueChange={(nextValue) => setInviteRole(nextValue)}
          >
            <option value="STAFF">Sales staff</option>
            <option value="MANAGER">Manager</option>
            <option value="ADMIN">Admin</option>
          </GlassSelect>
          <button disabled={busy || demo} className="btn btn-primary">
            <Mail size={16} />
            {demo ? "Disabled in demo" : busy ? "Sending…" : "Send invitation"}
          </button>
        </form>
        {error && (
          <p className="text-rose-700 text-sm mt-3" role="alert">
            {error}
          </p>
        )}
        {message && (
          <p className="text-teal-700 text-sm mt-3" role="status">
            {message}
          </p>
        )}
      </section>
      <section className="card overflow-hidden">
        <div className="flex gap-2 items-center border-b border-slate-100 px-6 py-5">
          <UsersRound className="text-teal-700" size={20} />
          <h2 className="heading text-lg">Team members ({members.length})</h2>
        </div>
        <ScrollRegion label="Team members">
          <table className="table">
            <thead>
              <tr>
                <th>Member</th>
                <th>Role</th>
                <th>Joined</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.userId}>
                  <td>
                    <div className="flex gap-3 items-center">
                      <Avatar name={m.user.name} />
                      <div>
                        <p className="font-bold text-sm">{m.user.name}</p>
                        <p className="text-xs muted">{m.user.email}</p>
                      </div>
                    </div>
                  </td>
                  <td>
                    {!demo && m.role !== "OWNER" ? (
                      <GlassSelect
                        className="field"
                        aria-label={`Role for ${m.user.name}`}
                        disabled={busy}
                        value={m.customRoleId ? "custom:" + m.customRoleId : m.role}
                        onValueChange={(nextValue) => changeRole(m, nextValue)}
                      >
                        <option value="STAFF">STAFF</option>
                        <option value="MANAGER">MANAGER</option>
                        <option value="ADMIN">ADMIN</option>
                        {customRoles.map((r) => (
                          <option key={r.id} value={"custom:" + r.id}>
                            {r.name}
                          </option>
                        ))}
                      </GlassSelect>
                    ) : (
                      <span className="pill bg-slate-100 text-slate-700">{m.role}</span>
                    )}
                  </td>
                  <td>{formatDate(m.createdAt)}</td>
                  <td>
                    {!demo && m.role !== "OWNER" && m.userId !== selfId && (
                      <button
                        className="text-rose-600 text-xs font-bold flex gap-1 items-center"
                        onClick={() => remove(m)}
                        disabled={busy}
                      >
                        <Trash2 size={15} /> Remove
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      </section>
      <section className="card overflow-hidden">
        <h2 className="heading text-lg px-6 py-5 border-b border-slate-100">Invitations</h2>
        {invitations.length ? (
          <ScrollRegion label="Invitations">
            <table className="table">
              <thead>
                <tr>
                  <th>Email</th>
                  <th>Status</th>
                  <th>Expires</th>
                </tr>
              </thead>
              <tbody>
                {invitations.map((i) => (
                  <tr key={i.id}>
                    <td>{i.invitedEmail}</td>
                    <td>
                      <span
                        className={`pill ${i.acceptedAt ? "bg-emerald-50 text-emerald-700" : new Date(i.expiresAt) < new Date() ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-700"}`}
                      >
                        {i.acceptedAt
                          ? "Accepted"
                          : new Date(i.expiresAt) < new Date()
                            ? "Expired"
                            : "Pending"}
                      </span>
                    </td>
                    <td>{formatDate(i.expiresAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollRegion>
        ) : (
          <p className="p-6 text-sm muted">No invitations yet.</p>
        )}
      </section>
    </div>
  );
}
