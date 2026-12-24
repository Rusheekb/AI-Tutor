"use client";

import Link from "next/link";
import { Brand } from "@/components/Brand";
import { FamilyBoard } from "@/components/FamilyBoard";
import { LocalStatus } from "@/components/LocalStatus";
import { localFamily } from "@/lib/browser/local";
import { useLocal } from "@/lib/browser/useLocal";
import * as repo from "@/lib/repo";

export default function FamilyPage() {
  const loaded = useLocal(() => repo.listChildren(localFamily().id));

  return (
    <main className="page">
      <header className="topbar">
        <Brand href="/family" />
        <div className="topbar-actions">
          <Link href="/parent" className="btn secondary small">
            Parent page
          </Link>
        </div>
      </header>
      {loaded.state !== "ready" ? (
        <LocalStatus failed={loaded.state === "failed" ? loaded.message : undefined} />
      ) : (
        <FamilyBoard
          key={loaded.data.map((child) => child.id).join()}
          childProfiles={loaded.data.map(({ id, name, grade, avatar }) => ({ id, name, grade, avatar }))}
          parentUnlocked
        />
      )}
    </main>
  );
}
