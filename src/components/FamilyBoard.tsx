"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { learnHref, refreshData, send } from "@/lib/client";
import { avatarEmoji } from "@/lib/validation";
import { ChildForm } from "./ChildForm";
import { UnlockForm } from "./UnlockForm";

interface ChildTile {
  id: string;
  name: string;
  grade: number;
  avatar: string;
}

type Panel = "tiles" | "add" | "unlock";

export function FamilyBoard({ childProfiles, parentUnlocked }: { childProfiles: ChildTile[]; parentUnlocked: boolean }) {
  const router = useRouter();
  const [panel, setPanel] = useState<Panel>(childProfiles.length === 0 ? "add" : "tiles");
  const [unlocked, setUnlocked] = useState(parentUnlocked);
  const [entering, setEntering] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function enter(child: ChildTile) {
    setEntering(child.id);
    setError(null);
    // Closes the grown-up areas on this device before the child takes over.
    const result = await send(`/api/children/${child.id}/enter`, "POST");
    if (!result.ok) {
      setError(result.error);
      setEntering(null);
      return;
    }
    router.push(learnHref(child.id));
  }

  if (panel === "unlock") {
    return (
      <UnlockForm
        onUnlocked={() => {
          setUnlocked(true);
          setPanel("add");
        }}
        onCancel={() => setPanel("tiles")}
      />
    );
  }

  if (panel === "add") {
    return (
      <div className="stack">
        {childProfiles.length === 0 && (
          <div className="who">
            <h1>Who&apos;s learning?</h1>
            <p className="muted">Add your first learner to get started.</p>
          </div>
        )}
        <ChildForm
          onSaved={() => {
            setPanel("tiles");
            refreshData(router);
          }}
          onCancel={childProfiles.length > 0 ? () => setPanel("tiles") : undefined}
          onLocked={() => setPanel("unlock")}
        />
      </div>
    );
  }

  return (
    <div className="who stack">
      <h1>Who&apos;s learning today?</h1>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="tiles">
        {childProfiles.map((child) => (
          <button key={child.id} className="tile" onClick={() => enter(child)} disabled={entering !== null}>
            <span className="avatar" aria-hidden>
              {avatarEmoji(child.avatar)}
            </span>
            <span className="name">{child.name}</span>
            <span className="muted small">{child.grade === 0 ? "Kindergarten" : `Grade ${child.grade}`}</span>
          </button>
        ))}
        <button className="tile add" onClick={() => setPanel(unlocked ? "add" : "unlock")}>
          <span className="avatar" aria-hidden>
            ➕
          </span>
          <span className="name">Add a learner</span>
          <span className="small">For grown-ups</span>
        </button>
      </div>
    </div>
  );
}
