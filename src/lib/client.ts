/**
 * How the screens reach the app's data and the tutor. This version calls our
 * own server. The static build for GitHub Pages swaps in `./browser/client.ts`,
 * which exports the same names and does the work inside the page.
 */

import type { TurnEvent } from "@/lib/tutor/tools";

export type SendResult<T> = { ok: true; data: T } | { ok: false; error: string; code?: string };

export async function send<T = unknown>(url: string, method: "POST" | "PATCH" | "DELETE", body?: unknown): Promise<SendResult<T>> {
  try {
    const response = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body ?? {}),
    });
    const data = (await response.json().catch(() => ({}))) as { error?: string; code?: string };
    if (!response.ok) return { ok: false, error: data.error ?? "Something went wrong. Please try again.", code: data.code };
    return { ok: true, data: data as T };
  } catch {
    return { ok: false, error: "We couldn't reach the server. Check your connection and try again." };
  }
}

/**
 * Ask for the tutor's next reply, passing each event on as it arrives.
 * Rejects with a message fit to show the child when the turn cannot start.
 */
export async function streamTurn(sessionId: string, body: unknown, onEvent: (event: TurnEvent) => void): Promise<void> {
  const response = await fetch(`/api/sessions/${sessionId}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok || !response.body) {
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error ?? "");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    for (let end = buffer.indexOf("\n\n"); end >= 0; end = buffer.indexOf("\n\n")) {
      const line = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      if (line.startsWith("data: ")) onEvent(JSON.parse(line.slice(6)) as TurnEvent);
    }
  }
}

/** Finish a sitting and have the parent's report written. Does not wait for it. */
export function endSession(sessionId: string): void {
  void fetch(`/api/sessions/${sessionId}/end`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", keepalive: true });
}

/** Where a learner's tutoring room lives. */
export function learnHref(childId: string): string {
  return `/learn/${childId}`;
}

/** Re-read what the current page shows after something changed. */
export function refreshData(router: { refresh(): void }): void {
  router.refresh();
}

/** Why the scripted stand-in is answering, for the banner in the tutoring room. */
export const DEMO_REASON = "No Claude API credentials are set, so a scripted stand-in is answering. It only asks number questions.";
