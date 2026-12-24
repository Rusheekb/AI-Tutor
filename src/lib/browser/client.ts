/**
 * The browser build's version of `../client.ts`: the same calls, answered
 * inside the page instead of by a server. Each handler mirrors the API route
 * of the same path.
 */

import { z } from "zod";
import { config } from "@/lib/config";
import * as repo from "@/lib/repo";
import { TurnBody, describeFailure, toChildInput } from "@/lib/tutor/requests";
import { closeSession, openSession, tutorModel } from "@/lib/tutor/sessions";
import type { TurnEvent } from "@/lib/tutor/tools";
import { runTurn } from "@/lib/tutor/turn";
import { ChildInput, MODES } from "@/lib/validation";
import { REFRESH_EVENT, localFamily, ready } from "./local";

export type SendResult<T> = { ok: true; data: T } | { ok: false; error: string; code?: string };

const MAX_CHILDREN = 6;

/** A failure with a message fit to show on screen. */
class Refused extends Error {}

function parse<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
  const parsed = schema.safeParse(body ?? {});
  if (!parsed.success) throw new Refused(parsed.error.issues[0]?.message ?? "Something in that request was not right.");
  return parsed.data;
}

function findChild(family: repo.Family, childId: string): repo.Child {
  const child = repo.getChild(family.id, childId);
  if (!child) throw new Refused("We couldn't find that learner.");
  return child;
}

function findSession(family: repo.Family, sessionId: string): { session: repo.TutorSession; child: repo.Child } {
  const session = repo.getFamilyTutorSession(family.id, sessionId);
  const child = session && repo.getChild(family.id, session.childId);
  if (!session || !child) throw new Refused("We couldn't find that session.");
  return { session, child };
}

function handle(url: string, method: string, body: unknown): unknown {
  const family = localFamily();
  const [, , resource, id, action] = url.split("/");

  if (resource === "children" && !id && method === "POST") {
    const input = parse(ChildInput, body);
    if (repo.listChildren(family.id).length >= MAX_CHILDREN) throw new Refused(`A family can have up to ${MAX_CHILDREN} learners.`);
    return { id: repo.createChild(family.id, input).id };
  }
  if (resource === "children" && id && action === "enter") return { ok: true };
  if (resource === "children" && id && method === "PATCH") {
    repo.updateChild(findChild(family, id), parse(ChildInput, body));
    return { ok: true };
  }
  if (resource === "children" && id && method === "DELETE") {
    repo.deleteChild(findChild(family, id));
    return { ok: true };
  }
  if (resource === "sessions" && !id && method === "POST") {
    const { childId, mode } = parse(z.object({ childId: z.string(), mode: z.enum(MODES) }), body);
    const child = findChild(family, childId);
    // One sitting at a time. Earlier ones are finished and reported in the background.
    for (const open of repo.listOpenTutorSessions(child.id)) {
      void closeSession(family, child, open).catch((error) => console.error(error));
    }
    const session = openSession(child, mode);
    return { sessionId: session.id, focusSkillId: session.focusSkillId };
  }
  if (resource === "flags" && id && method === "POST") {
    const { childId } = parse(z.object({ childId: z.string() }), body);
    repo.acknowledgeFlag(findChild(family, childId).id, id);
    return { ok: true };
  }
  throw new Refused("That isn't available in this version.");
}

export async function send<T = unknown>(url: string, method: "POST" | "PATCH" | "DELETE", body?: unknown): Promise<SendResult<T>> {
  try {
    await ready();
    return { ok: true, data: handle(url, method, body) as T };
  } catch (error) {
    if (error instanceof Refused) return { ok: false, error: error.message };
    console.error(error);
    return { ok: false, error: error instanceof Error && error.message ? error.message : "Something went wrong. Please try again." };
  }
}

/** One turn at a time per sitting, or two replies would interleave in the stored conversation. */
const inFlight = new Set<string>();

export async function streamTurn(sessionId: string, body: unknown, onEvent: (event: TurnEvent) => void): Promise<void> {
  await ready();
  const family = localFamily();
  const { session, child } = findSession(family, sessionId);
  if (session.endedAt !== null) throw new Refused("That session has finished. Start a new one!");
  const input = toChildInput(parse(TurnBody, body));
  if (!input) throw new Refused("Type something first.");
  if (inFlight.has(session.id)) throw new Refused(`${config.tutorName} is still answering. One moment!`);

  inFlight.add(session.id);
  try {
    await runTurn({ model: tutorModel(), family, child, session, input, emit: onEvent });
  } catch (error) {
    console.error("Tutoring turn failed", error);
    onEvent({ type: "notice", kind: "error", message: describeFailure(error) });
    onEvent({ type: "done" });
  } finally {
    inFlight.delete(session.id);
  }
}

export function endSession(sessionId: string): void {
  void (async () => {
    await ready();
    const family = localFamily();
    const { session, child } = findSession(family, sessionId);
    await closeSession(family, child, session);
  })().catch((error) => console.error(error));
}

/** A static site cannot serve a page per learner, so the learner goes in the query. */
export function learnHref(childId: string): string {
  return `/learn?child=${encodeURIComponent(childId)}`;
}

/** There is no server to ask again: tell the page to re-read this browser's data. */
export function refreshData(_router: { refresh(): void }): void {
  window.dispatchEvent(new Event(REFRESH_EVENT));
}

export const DEMO_REASON =
  "No Claude API key is saved on this device, so a scripted stand-in is answering. It only asks number questions. A grown-up can add a key on the parent page.";
