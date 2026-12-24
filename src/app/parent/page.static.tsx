"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Brand } from "@/components/Brand";
import { EraseDevice, TutorKey } from "@/components/DeviceSettings";
import { LocalStatus } from "@/components/LocalStatus";
import { ParentDashboard } from "@/components/ParentDashboard";
import { localFamily } from "@/lib/browser/local";
import { useLocal } from "@/lib/browser/useLocal";
import { config } from "@/lib/config";
import * as repo from "@/lib/repo";
import { allowanceUsed, childDashboard } from "@/lib/views";

const header = (
  <header className="topbar">
    <Brand href="/family" />
    <div className="topbar-actions">
      <Link href="/family" className="btn secondary small">
        Back to learners
      </Link>
    </div>
  </header>
);

const account = (
  <>
    <p className="small muted">Everything is stored in this browser. Nothing is kept on a server.</p>
    <EraseDevice />
  </>
);

function Dashboard() {
  const wanted = useSearchParams().get("child") ?? "";
  const loaded = useLocal(() => {
    const family = localFamily();
    const learners = repo.listChildren(family.id);
    const selected = learners.find((child) => child.id === wanted) ?? learners[0];
    return { learners, selected, view: selected && childDashboard(selected), used: allowanceUsed(family.id), demo: config.demo };
  }, wanted);

  if (loaded.state !== "ready") {
    return (
      <main className="page">
        {header}
        <LocalStatus failed={loaded.state === "failed" ? loaded.message : undefined} />
      </main>
    );
  }

  const { learners, selected, view, used, demo } = loaded.data;
  if (!selected || !view) {
    return (
      <main className="page stack">
        {header}
        <section className="card stack auth">
          <h2>No learners yet</h2>
          <p className="muted">Add your first learner and their progress will show up here.</p>
          <Link href="/family" className="btn">
            Add a learner
          </Link>
        </section>
        <div className="auth stack">
          <TutorKey />
          <section className="card stack tight">{account}</section>
        </div>
      </main>
    );
  }

  return (
    <ParentDashboard
      header={header}
      learners={learners}
      selected={selected}
      view={view}
      used={used}
      tutor={config.tutorName}
      notice={
        demo && (
          <p className="banner" role="note">
            <strong>Demo mode.</strong> No Claude API key is saved on this device, so sessions are run by a scripted stand-in and reports are placeholders. Add a
            key in the Tutor box on this page.
          </p>
        )
      }
      aside={<TutorKey />}
      account={account}
    />
  );
}

export default function ParentPage() {
  return (
    <Suspense
      fallback={
        <main className="page">
          {header}
          <LocalStatus />
        </main>
      }
    >
      <Dashboard />
    </Suspense>
  );
}
