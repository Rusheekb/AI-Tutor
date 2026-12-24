"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { refreshData, send } from "@/lib/client";
import { ChildForm, type ChildFields } from "./ChildForm";

export function SignOutButton() {
  const router = useRouter();
  return (
    <button
      className="btn secondary small"
      onClick={async () => {
        await send("/api/auth/logout", "POST");
        router.push("/");
        refreshData(router);
      }}
    >
      Sign out
    </button>
  );
}

export function AcknowledgeFlag({ flagId, childId }: { flagId: string; childId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      className="btn secondary small"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await send(`/api/flags/${flagId}`, "POST", { childId });
        refreshData(router);
      }}
    >
      Got it
    </button>
  );
}

/** Edit a learner's profile, or remove the learner and their whole record. */
export function ManageChild({ child }: { child: ChildFields & { id: string } }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (editing) {
    return (
      <ChildForm
        child={child}
        onSaved={() => {
          setEditing(false);
          refreshData(router);
        }}
        onCancel={() => setEditing(false)}
        onLocked={() => refreshData(router)}
      />
    );
  }

  return (
    <div className="stack tight">
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {confirming ? (
        <div className="stack tight">
          <p>
            Remove {child.name} and everything recorded about them: sessions, progress and notes? This cannot be undone.
          </p>
          <div className="row">
            <button
              className="btn danger small"
              onClick={async () => {
                const result = await send(`/api/children/${child.id}`, "DELETE");
                if (!result.ok) {
                  setError(result.error);
                  setConfirming(false);
                  return;
                }
                router.push("/parent");
                refreshData(router);
              }}
            >
              Yes, remove {child.name}
            </button>
            <button className="btn secondary small" onClick={() => setConfirming(false)}>
              Keep
            </button>
          </div>
        </div>
      ) : (
        <div className="row">
          <button className="btn secondary small" onClick={() => setEditing(true)}>
            Edit profile
          </button>
          <button className="btn danger small" onClick={() => setConfirming(true)}>
            Remove learner
          </button>
        </div>
      )}
    </div>
  );
}

export function DeleteAccount() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const result = await send("/api/account", "DELETE", { password });
    if (!result.ok) {
      setError(result.error);
      setBusy(false);
      return;
    }
    router.push("/");
    refreshData(router);
  }

  if (!open) {
    return (
      <button className="link-btn small" onClick={() => setOpen(true)}>
        Delete this account and all its data
      </button>
    );
  }

  return (
    <form className="stack tight" onSubmit={submit}>
      <p>This permanently deletes the account, every learner, and everything recorded about them.</p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="field">
        <label htmlFor="delete-password">Enter your password to confirm</label>
        <input id="delete-password" className="input" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
      </div>
      <div className="row">
        <button className="btn danger small" disabled={busy}>
          Delete everything
        </button>
        <button type="button" className="btn secondary small" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}
