"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { LocalStatus } from "@/components/LocalStatus";
import { TutorRoom } from "@/components/TutorRoom";
import { localFamily } from "@/lib/browser/local";
import { useLocal } from "@/lib/browser/useLocal";
import * as repo from "@/lib/repo";
import { closeStaleSessions, resumableSession } from "@/lib/tutor/sessions";
import { learnView } from "@/lib/views";

function Room() {
  const childId = useSearchParams().get("child") ?? "";
  const loaded = useLocal(() => {
    const family = localFamily();
    const child = repo.getChild(family.id, childId);
    if (!child) return null;
    const session = resumableSession(child);
    closeStaleSessions(family, child, session?.id);
    return { key: session?.id ?? "new", view: learnView(child, session) };
  }, childId);

  if (loaded.state !== "ready") {
    return (
      <main className="page">
        <LocalStatus failed={loaded.state === "failed" ? loaded.message : undefined} />
      </main>
    );
  }
  if (!loaded.data) {
    return (
      <main className="page">
        <section className="card stack auth">
          <h2>We couldn&apos;t find that learner</h2>
          <p className="muted">They may have been removed, or were added in a different browser.</p>
          <Link href="/family" className="btn">
            Back to learners
          </Link>
        </section>
      </main>
    );
  }
  return <TutorRoom key={loaded.data.key} view={loaded.data.view} />;
}

export default function LearnPage() {
  return (
    <Suspense
      fallback={
        <main className="page">
          <LocalStatus />
        </main>
      }
    >
      <Room />
    </Suspense>
  );
}
