"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { refreshData } from "@/lib/client";
import { config } from "@/lib/config";
import { resetDb } from "@/lib/db";
import { apiKey, eraseEverything, setApiKey } from "@/lib/platform/browser";

/** Browser-only build: the parent's Claude API key, kept in this browser. */
export function TutorKey() {
  const router = useRouter();
  const [saved, setSaved] = useState<string | null>(() => apiKey());
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    const key = draft.trim();
    if (key.length < 20 || /\s/.test(key)) {
      setError("That doesn't look like a Claude API key.");
      return;
    }
    setApiKey(key);
    setSaved(key);
    setDraft("");
    setError(null);
    refreshData(router);
  }

  return (
    <section className="card stack tight">
      <h2>Tutor</h2>
      {saved ? (
        <>
          <p>
            {config.tutorName} is switched on with the Claude API key ending in <strong>{saved.slice(-4)}</strong>.
          </p>
          <p className="small muted">The key is stored in this browser and sent only to Anthropic. Sessions are billed to it.</p>
          <div className="row">
            <button
              className="btn secondary small"
              onClick={() => {
                setApiKey(null);
                setSaved(null);
                refreshData(router);
              }}
            >
              Remove key
            </button>
          </div>
        </>
      ) : (
        <form className="stack tight" onSubmit={submit}>
          <p>
            No key is saved, so a scripted stand-in is answering. To switch on {config.tutorName}, paste a Claude API key from the{" "}
            <a href="https://platform.claude.com/" target="_blank" rel="noreferrer">
              Claude Console
            </a>
            .
          </p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="field">
            <label htmlFor="tutor-key">Claude API key</label>
            <input id="tutor-key" className="input" type="password" autoComplete="off" spellCheck={false} value={draft} onChange={(event) => setDraft(event.target.value)} />
            <span className="hint">
              Stored in this browser only and sent only to Anthropic. Anyone who uses this browser can spend on it, so give the key a spend limit in the Console.
            </span>
          </div>
          <div className="row">
            <button className="btn small">Save key</button>
          </div>
        </form>
      )}
    </section>
  );
}

/** Browser-only build: wipe every learner, session and setting from this browser. */
export function EraseDevice() {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!confirming) {
    return (
      <button className="link-btn small" onClick={() => setConfirming(true)}>
        Erase everything stored on this device
      </button>
    );
  }
  return (
    <div className="stack tight">
      <p>This permanently removes every learner, everything recorded about them, and the saved API key from this browser.</p>
      <div className="row">
        <button
          className="btn danger small"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await eraseEverything();
            resetDb();
            router.push("/");
          }}
        >
          Erase everything
        </button>
        <button className="btn secondary small" onClick={() => setConfirming(false)}>
          Cancel
        </button>
      </div>
    </div>
  );
}
