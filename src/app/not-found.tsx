import Link from "next/link";
export default function NotFound() {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center text-center p-6">
      <span className="text-5xl font-extrabold text-teal-700">404</span>
      <h1 className="heading text-3xl mt-5">We couldn&apos;t find that page</h1>
      <p className="muted mt-3 text-sm">
        The link may be outdated or you might not have permission to view it.
      </p>
      <Link href="/dashboard" className="btn btn-primary mt-7">
        Go to dashboard
      </Link>
    </main>
  );
}
