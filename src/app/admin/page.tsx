import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AdminPanel } from "@/components/AdminPanel";
import { BackButton } from "@/components/BackButton";
import { isAdmin } from "@/lib/admin";
import { getCurrentUser } from "@/lib/current-user";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Admin · OnyxVerify" };

/** /admin: admins only (everyone else gets "not found"). */
export default async function AdminPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  if (!isAdmin(user)) notFound();

  return (
    <main className="shell">
      <BackButton href="/#account" />
      <div className="stack">
        <Link className="back-link" href="/#account">
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
            <path d="m15 6-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Profile
        </Link>
        <h1 className="admin-title">Admin panel</h1>
        <AdminPanel />
      </div>
    </main>
  );
}
