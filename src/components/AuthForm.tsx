"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { send } from "@/lib/client";

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const signup = mode === "signup";

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const result = await send(`/api/auth/${mode}`, "POST", { email, password });
    if (!result.ok) {
      setError(result.error);
      setBusy(false);
      return;
    }
    router.push("/family");
    router.refresh();
  }

  return (
    <form className="card stack auth" onSubmit={submit}>
      <div className="stack tight">
        <h2>{signup ? "Create your family account" : "Welcome back"}</h2>
        <p className="muted">{signup ? "This account is for a parent or guardian. You will add your children next." : "Sign in with your parent account."}</p>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="field">
        <label htmlFor="email">Email</label>
        <input id="email" className="input" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="password">Password</label>
        <input
          id="password"
          className="input"
          type="password"
          autoComplete={signup ? "new-password" : "current-password"}
          required
          minLength={8}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        {signup && <span className="hint">At least 8 characters. You will also use it to open the parent page.</span>}
      </div>
      <button className="btn" disabled={busy}>
        {busy ? "One moment…" : signup ? "Create account" : "Sign in"}
      </button>
      <p className="muted small">
        {signup ? "Already have an account? " : "New here? "}
        <Link href={signup ? "/login" : "/signup"}>{signup ? "Sign in" : "Create an account"}</Link>
      </p>
    </form>
  );
}
