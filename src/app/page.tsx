import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  LayoutDashboard,
  ListTodo,
  KanbanSquare,
  ShieldCheck,
} from "lucide-react";
export default function Landing() {
  return (
    <main className="auth-grid">
      <div className="max-w-6xl mx-auto p-6 md:p-10">
        <nav className="flex justify-between items-center">
          <Link href="/" className="heading text-2xl text-slate-800">
            ✦ LeadLoop<span className="text-teal-600">.</span>
          </Link>
          <div className="flex items-center gap-3">
            <Link href="/login" className="font-bold text-sm text-slate-600">
              Log in
            </Link>
            <Link href="/signup" className="btn btn-primary">
              Get started <ArrowRight size={16} />
            </Link>
          </div>
        </nav>
        <div className="grid lg:grid-cols-2 gap-10 lg:gap-16 items-center py-12 sm:py-24">
          <div>
            <span className="pill bg-teal-100 text-teal-800">MADE FOR GROWING BUSINESSES</span>
            <h1 className="heading text-4xl sm:text-5xl md:text-6xl mt-6 leading-[1.1]">
              Great leads deserve <span className="text-teal-700">better follow-ups.</span>
            </h1>
            <p className="text-slate-600 mt-6 text-lg leading-relaxed max-w-lg">
              Capture enquiries, organize your sales pipeline, and never miss the next conversation.
              Everything your team needs, in one calm workspace.
            </p>
            <div className="flex flex-wrap gap-3 mt-8">
              <Link href="/signup" className="btn btn-primary py-3.5 px-6">
                Start your workspace <ArrowRight size={18} />
              </Link>
              <Link href="/login" className="btn btn-secondary py-3.5 px-6">
                Try Demo
              </Link>
            </div>
            <div className="flex flex-wrap gap-5 text-sm text-slate-600 mt-8">
              <span className="flex gap-2 items-center">
                <CheckCircle2 size={17} className="text-teal-600" /> No clutter
              </span>
              <span className="flex gap-2 items-center">
                <CheckCircle2 size={17} className="text-teal-600" /> Team ready
              </span>
            </div>
          </div>
          <div className="card p-6 md:p-8 shadow-xl border-white">
            <div className="flex flex-wrap gap-2 justify-between items-center">
              <h2 className="heading text-2xl">Your sales, in motion.</h2>
              <span className="pill bg-emerald-100 text-emerald-800">Live workspace</span>
            </div>
            <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-4 mt-7">
              {[
                ["New enquiries", "24", LayoutDashboard],
                ["Follow-ups due", "7", ListTodo],
                ["Deals in pipeline", "38", KanbanSquare],
                ["Team members", "4", ShieldCheck],
              ].map(([t, n, I], i) => {
                const Icon = I as typeof LayoutDashboard;
                return (
                  <div key={i} className="bg-slate-50 rounded-2xl p-5">
                    <Icon size={20} className="text-teal-600" />
                    <div className="heading text-3xl mt-4">{n as string}</div>
                    <p className="text-xs font-semibold muted mt-1">{t as string}</p>
                  </div>
                );
              })}
            </div>
            <p className="text-[11px] muted mt-5">Illustrative preview — not live customer data.</p>
          </div>
        </div>
      </div>
    </main>
  );
}
