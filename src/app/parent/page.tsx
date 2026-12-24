import Link from "next/link";
import { redirect } from "next/navigation";
import { Brand } from "@/components/Brand";
import { DeleteAccount, SignOutButton } from "@/components/ParentActions";
import { ParentDashboard } from "@/components/ParentDashboard";
import { UnlockForm } from "@/components/UnlockForm";
import { getAuth } from "@/lib/auth";
import { config } from "@/lib/config";
import * as repo from "@/lib/repo";
import { allowanceUsed, childDashboard } from "@/lib/views";

export default async function ParentPage({ searchParams }: { searchParams: Promise<{ child?: string }> }) {
  const auth = await getAuth();
  if (!auth) redirect("/login");

  const header = (
    <header className="topbar">
      <Brand href="/family" />
      <div className="topbar-actions">
        <Link href="/family" className="btn secondary small">
          Back to learners
        </Link>
        <SignOutButton />
      </div>
    </header>
  );

  if (!auth.parentUnlocked) {
    return (
      <main className="page">
        {header}
        <UnlockForm />
      </main>
    );
  }

  const children = repo.listChildren(auth.family.id);
  if (children.length === 0) {
    return (
      <main className="page">
        {header}
        <section className="card stack auth">
          <h2>No learners yet</h2>
          <p className="muted">Add your first learner and their progress will show up here.</p>
          <Link href="/family" className="btn">
            Add a learner
          </Link>
        </section>
      </main>
    );
  }

  const wanted = (await searchParams).child;
  const selected = children.find((child) => child.id === wanted) ?? children[0]!;

  return (
    <ParentDashboard
      header={header}
      learners={children}
      selected={selected}
      view={childDashboard(selected)}
      used={allowanceUsed(auth.family.id)}
      tutor={config.tutorName}
      notice={
        config.demo && (
          <p className="banner" role="note">
            <strong>Demo mode.</strong> No Claude API credentials are set, so sessions are run by a scripted stand-in and reports are placeholders.
          </p>
        )
      }
      account={
        <>
          <p className="small muted">Signed in as {auth.family.email}</p>
          <DeleteAccount />
        </>
      }
    />
  );
}
