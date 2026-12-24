/** Starting and finishing a sitting. */

import { config } from "@/lib/config";
import { frontier } from "@/lib/learner/model";
import * as repo from "@/lib/repo";
import { ClaudeModel } from "./claude";
import { DemoModel } from "./demo";
import type { TutorModel } from "./model";
import { kickoffMessage, learnerContext } from "./prompt";
import { overBudget, recordUsage } from "./turn";

let claude: ClaudeModel | undefined;
let demo: DemoModel | undefined;

/** The model that tutors: Claude, or the scripted stand-in when there are no credentials. */
export function tutorModel(): TutorModel {
  if (config.demo) return (demo ??= new DemoModel());
  return (claude ??= new ClaudeModel());
}

export interface StartedSession {
  session: repo.TutorSession;
  /** The app's opening message, to send as the first turn. */
  kickoff: string;
}

export function startSession(child: repo.Child, mode: repo.SessionMode, now = Date.now()): StartedSession {
  const states = repo.loadStates(child.id);
  const previous = repo.listTutorSessions(child.id, 50);
  const picks = frontier(states, child.grade, now, { limit: 3 });

  const context = learnerContext({
    child,
    states,
    notes: repo.listLearnerNotes(child.id),
    misconceptions: repo.recentMisconceptions(child.id, 6),
    recentSessions: previous.slice(0, 3),
    totalSessions: previous.length,
    now,
  });

  const session = repo.createTutorSession({
    childId: child.id,
    mode,
    focusSkillId: mode === "practice" ? (picks[0]?.skill.id ?? null) : null,
    learnerContext: context,
  });
  const lastSessionAt = previous[0]?.startedAt ?? null;
  return { session, kickoff: kickoffMessage(child, mode, picks, lastSessionAt, now) };
}

/** Start a sitting with the app's opening message already waiting for the tutor to answer. */
export function openSession(child: repo.Child, mode: repo.SessionMode): repo.TutorSession {
  const { session, kickoff } = startSession(child, mode);
  repo.appendMessage(session.id, { role: "user", content: [{ type: "text", text: kickoff }], hidden: true });
  return session;
}

function transcript(messages: repo.StoredMessage[], child: repo.Child): string {
  return messages
    .filter((message) => !message.hidden && message.displayText.trim() !== "")
    .map((message) => `${message.role === "user" ? child.name : config.tutorName}: ${message.displayText.trim()}`)
    .join("\n\n");
}

/**
 * Finish a sitting and write the parent's report. A sitting the child never
 * spoke in is removed instead: there is nothing to report.
 */
export async function closeSession(family: repo.Family, child: repo.Child, session: repo.TutorSession, model: TutorModel = tutorModel()): Promise<void> {
  if (session.endedAt !== null) return;
  const messages = repo.listMessages(session.id);
  const spoke = messages.some((message) => message.role === "user" && !message.hidden);
  if (!spoke) {
    repo.deleteTutorSession(session.id);
    return;
  }

  const endedAt = session.lastActiveAt;
  // Mark it closed first, so a slow or failed report never leaves it open or reports it twice.
  repo.endTutorSession(session.id, endedAt, null);
  if (overBudget(family.id, Date.now())) return;

  try {
    const reply = await model.summarize({ child, transcript: transcript(messages, child), evidence: repo.listSessionEvidence(session.id) });
    recordUsage(family, child, session.id, "summary", reply.model, reply.usage);
    if (reply.summary) repo.endTutorSession(session.id, endedAt, reply.summary);
  } catch (error) {
    console.error("Could not write the session report", error);
  }
}

/** Close sittings the child walked away from. Runs in the background; never throws. */
export function closeStaleSessions(family: repo.Family, child: repo.Child, exceptId?: string): void {
  const cutoff = Date.now() - config.sessionIdleMinutes * 60_000;
  for (const session of repo.listOpenTutorSessions(child.id)) {
    if (session.id === exceptId || session.lastActiveAt > cutoff) continue;
    void closeSession(family, child, session).catch((error) => console.error(error));
  }
}

/** The sitting to resume, if the child was here recently. */
export function resumableSession(child: repo.Child): repo.TutorSession | null {
  const cutoff = Date.now() - config.sessionIdleMinutes * 60_000;
  return repo.listOpenTutorSessions(child.id).find((session) => session.lastActiveAt > cutoff) ?? null;
}
