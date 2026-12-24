"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { send } from "@/lib/client";

/** Asks for the account password before showing anything meant for grown-ups. */
export function UnlockForm({ onUnlocked, onCancel }: { onUnlocked?: () => void; onCancel?: () => void }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const result = await send("/api/auth/unlock", "POST", { password });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setPassword("");
    if (onUnlocked) onUnlocked();
    else router.refresh();
  }

  return (
    <form className="card stack auth" onSubmit={submit}>
      <div className="stack tight">
        <h2>Grown-ups only</h2>
        <p className="muted">Enter the account password to continue.</p>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="field">
        <label htmlFor="unlock-password">Password</label>
        <input
          id="unlock-password"
          className="input"
          type="password"
          autoComplete="current-password"
          required
          autoFocus
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </div>
      <div className="row">
        <button className="btn" disabled={busy}>
          {busy ? "Checking…" : "Continue"}
        </button>
        {onCancel && (
          <button type="button" className="btn secondary" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
