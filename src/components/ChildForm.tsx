"use client";

import { useState, type FormEvent } from "react";
import { send } from "@/lib/client";
import { AVATARS, AVATAR_EMOJI, type Avatar } from "@/lib/validation";

export interface ChildFields {
  id?: string;
  name: string;
  grade: number;
  interests: string;
  avatar: string;
}

const GRADES = ["Kindergarten", "Grade 1", "Grade 2", "Grade 3", "Grade 4", "Grade 5", "Grade 6", "Grade 7", "Grade 8"];

/** Add a learner, or edit one when `child.id` is set. */
export function ChildForm({ child, onSaved, onCancel, onLocked }: { child?: ChildFields; onSaved: () => void; onCancel?: () => void; onLocked?: () => void }) {
  const [name, setName] = useState(child?.name ?? "");
  const [grade, setGrade] = useState(child?.grade ?? 3);
  const [interests, setInterests] = useState(child?.interests ?? "");
  const [avatar, setAvatar] = useState<Avatar>((child?.avatar as Avatar) ?? "fox");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const body = { name, grade, interests, avatar };
    const result = child?.id ? await send(`/api/children/${child.id}`, "PATCH", body) : await send("/api/children", "POST", body);
    setBusy(false);
    if (!result.ok) {
      if (result.code === "parent_locked" && onLocked) onLocked();
      else setError(result.error);
      return;
    }
    onSaved();
  }

  return (
    <form className="card stack" onSubmit={submit} style={{ maxWidth: 520, margin: "0 auto", textAlign: "left" }}>
      <h2>{child?.id ? `Edit ${child.name}` : "Add a learner"}</h2>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="field">
        <label htmlFor="child-name">First name</label>
        <input id="child-name" className="input" required maxLength={40} value={name} onChange={(event) => setName(event.target.value)} />
        <span className="hint">A first name or nickname is all the tutor needs.</span>
      </div>
      <div className="field">
        <label htmlFor="child-grade">School year</label>
        <select id="child-grade" className="select" value={grade} onChange={(event) => setGrade(Number(event.target.value))}>
          {GRADES.map((label, value) => (
            <option key={label} value={value}>
              {label}
            </option>
          ))}
        </select>
        <span className="hint">A starting point only. The tutor finds their real level in each topic.</span>
      </div>
      <div className="field">
        <label htmlFor="child-interests">Things they love (optional)</label>
        <input
          id="child-interests"
          className="input"
          maxLength={200}
          placeholder="soccer, dragons, baking"
          value={interests}
          onChange={(event) => setInterests(event.target.value)}
        />
        <span className="hint">Used to make examples more fun.</span>
      </div>
      <div className="field">
        <span className="label" id="avatar-label">
          Pick a buddy
        </span>
        <div className="avatar-picker" role="group" aria-labelledby="avatar-label">
          {AVATARS.map((key) => (
            <button key={key} type="button" aria-pressed={avatar === key} aria-label={key} onClick={() => setAvatar(key)}>
              {AVATAR_EMOJI[key]}
            </button>
          ))}
        </div>
      </div>
      <div className="row">
        <button className="btn" disabled={busy}>
          {busy ? "Saving…" : child?.id ? "Save" : "Add learner"}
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
