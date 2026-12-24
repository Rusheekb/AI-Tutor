/** Every query the app runs. Callers never touch SQL. */

import { db } from "./db";
import type { LearnerState, SkillState } from "./learner/model";
import type { Outcome } from "./learner/bkt";

export interface Family {
  id: string;
  email: string;
  passwordHash: string;
  createdAt: number;
}

export interface Child {
  id: string;
  familyId: string;
  name: string;
  grade: number;
  interests: string;
  avatar: string;
  createdAt: number;
}

export type SessionMode = "practice" | "homework" | "explore";

export interface TutorSession {
  id: string;
  childId: string;
  mode: SessionMode;
  focusSkillId: string | null;
  /** The learner description the tutor was given. Frozen so the prompt cache holds for the whole sitting. */
  learnerContext: string;
  startedAt: number;
  lastActiveAt: number;
  endedAt: number | null;
  summary: SessionSummary | null;
}

export interface SessionSummary {
  headline: string;
  worked_on: string[];
  wins: string[];
  struggles: string[];
  try_at_home: string;
}

export interface StoredMessage {
  id: string;
  sessionId: string;
  seq: number;
  role: "user" | "assistant";
  /** The message exactly as the model API takes it. */
  content: unknown;
  /** What the child sees. Empty for tool traffic. */
  displayText: string;
  hidden: boolean;
  createdAt: number;
}

export interface EvidenceRow {
  id: string;
  childId: string;
  sessionId: string | null;
  skillId: string | null;
  topic: string | null;
  outcome: Outcome;
  misconception: string | null;
  pBefore: number | null;
  pAfter: number | null;
  createdAt: number;
}

export interface Flag {
  id: string;
  childId: string;
  sessionId: string | null;
  severity: "info" | "concern" | "urgent";
  reason: string;
  createdAt: number;
  acknowledgedAt: number | null;
}

export interface UsageEntry {
  familyId: string;
  childId: string | null;
  sessionId: string | null;
  purpose: "tutor" | "summary";
  model: string;
  inputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
  outputTokens: number;
  costMicros: number;
}

type Row = Record<string, unknown>;

/** Works on the server and in the browser alike. */
const randomUUID = (): string => globalThis.crypto.randomUUID();

// Families

export function createFamily(email: string, passwordHash: string): Family {
  const family: Family = { id: randomUUID(), email, passwordHash, createdAt: Date.now() };
  db()
    .prepare("INSERT INTO families (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)")
    .run(family.id, family.email, family.passwordHash, family.createdAt);
  return family;
}

function toFamily(row: Row): Family {
  return {
    id: row.id as string,
    email: row.email as string,
    passwordHash: row.password_hash as string,
    createdAt: row.created_at as number,
  };
}

export function getFamilyByEmail(email: string): Family | null {
  const row = db().prepare("SELECT * FROM families WHERE email = ?").get(email) as Row | undefined;
  return row ? toFamily(row) : null;
}

export function getFamily(id: string): Family | null {
  const row = db().prepare("SELECT * FROM families WHERE id = ?").get(id) as Row | undefined;
  return row ? toFamily(row) : null;
}

/** Removes the account and, by cascade, every child, session and message under it. */
export function deleteFamily(id: string): void {
  db().prepare("DELETE FROM families WHERE id = ?").run(id);
}

// Sign-in sessions

export interface AuthSession {
  familyId: string;
  expiresAt: number;
  parentUnlockedUntil: number;
}

export function createAuthSession(tokenHash: string, familyId: string, expiresAt: number, parentUnlockedUntil: number): void {
  db()
    .prepare(
      "INSERT INTO auth_sessions (token_hash, family_id, created_at, expires_at, parent_unlocked_until) VALUES (?, ?, ?, ?, ?)",
    )
    .run(tokenHash, familyId, Date.now(), expiresAt, parentUnlockedUntil);
}

export function getAuthSession(tokenHash: string): AuthSession | null {
  const row = db().prepare("SELECT * FROM auth_sessions WHERE token_hash = ?").get(tokenHash) as Row | undefined;
  if (!row) return null;
  return {
    familyId: row.family_id as string,
    expiresAt: row.expires_at as number,
    parentUnlockedUntil: row.parent_unlocked_until as number,
  };
}

export function setParentUnlockedUntil(tokenHash: string, until: number): void {
  db().prepare("UPDATE auth_sessions SET parent_unlocked_until = ? WHERE token_hash = ?").run(until, tokenHash);
}

export function deleteAuthSession(tokenHash: string): void {
  db().prepare("DELETE FROM auth_sessions WHERE token_hash = ?").run(tokenHash);
}

export function deleteExpiredAuthSessions(now: number): void {
  db().prepare("DELETE FROM auth_sessions WHERE expires_at < ?").run(now);
}

// Children

function toChild(row: Row): Child {
  return {
    id: row.id as string,
    familyId: row.family_id as string,
    name: row.name as string,
    grade: row.grade as number,
    interests: row.interests as string,
    avatar: row.avatar as string,
    createdAt: row.created_at as number,
  };
}

export function createChild(familyId: string, input: Pick<Child, "name" | "grade" | "interests" | "avatar">): Child {
  const child: Child = { id: randomUUID(), familyId, createdAt: Date.now(), ...input };
  db()
    .prepare("INSERT INTO children (id, family_id, name, grade, interests, avatar, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(child.id, familyId, child.name, child.grade, child.interests, child.avatar, child.createdAt);
  return child;
}

export function listChildren(familyId: string): Child[] {
  const rows = db().prepare("SELECT * FROM children WHERE family_id = ? ORDER BY created_at").all(familyId) as Row[];
  return rows.map(toChild);
}

/** A child, only if it belongs to this family. Every child lookup goes through here. */
export function getChild(familyId: string, childId: string): Child | null {
  const row = db().prepare("SELECT * FROM children WHERE id = ? AND family_id = ?").get(childId, familyId) as
    | Row
    | undefined;
  return row ? toChild(row) : null;
}

export function updateChild(child: Child, input: Pick<Child, "name" | "grade" | "interests" | "avatar">): void {
  db()
    .prepare("UPDATE children SET name = ?, grade = ?, interests = ?, avatar = ? WHERE id = ?")
    .run(input.name, input.grade, input.interests, input.avatar, child.id);
}

export function deleteChild(child: Child): void {
  db().prepare("DELETE FROM children WHERE id = ?").run(child.id);
}

// Learner model

export function loadStates(childId: string): LearnerState {
  const rows = db().prepare("SELECT * FROM skill_states WHERE child_id = ?").all(childId) as Row[];
  const states: LearnerState = new Map();
  for (const row of rows) {
    states.set(row.skill_id as string, {
      skillId: row.skill_id as string,
      pKnown: row.p_known as number,
      attempts: row.attempts as number,
      successes: row.successes as number,
      streak: row.streak as number,
      lastPracticedAt: (row.last_practiced_at as number | null) ?? null,
    });
  }
  return states;
}

export function saveStates(childId: string, states: SkillState[]): void {
  const statement = db().prepare(
    `INSERT INTO skill_states (child_id, skill_id, p_known, attempts, successes, streak, last_practiced_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (child_id, skill_id) DO UPDATE SET
       p_known = excluded.p_known, attempts = excluded.attempts, successes = excluded.successes,
       streak = excluded.streak, last_practiced_at = excluded.last_practiced_at`,
  );
  const write = db().transaction((items: SkillState[]) => {
    for (const state of items) {
      statement.run(childId, state.skillId, state.pKnown, state.attempts, state.successes, state.streak, state.lastPracticedAt);
    }
  });
  write(states);
}

export function addEvidence(entry: Omit<EvidenceRow, "id" | "createdAt">): void {
  db()
    .prepare(
      `INSERT INTO evidence (id, child_id, session_id, skill_id, topic, outcome, misconception, p_before, p_after, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      randomUUID(),
      entry.childId,
      entry.sessionId,
      entry.skillId,
      entry.topic,
      entry.outcome,
      entry.misconception,
      entry.pBefore,
      entry.pAfter,
      Date.now(),
    );
}

function toEvidence(row: Row): EvidenceRow {
  return {
    id: row.id as string,
    childId: row.child_id as string,
    sessionId: (row.session_id as string | null) ?? null,
    skillId: (row.skill_id as string | null) ?? null,
    topic: (row.topic as string | null) ?? null,
    outcome: row.outcome as Outcome,
    misconception: (row.misconception as string | null) ?? null,
    pBefore: (row.p_before as number | null) ?? null,
    pAfter: (row.p_after as number | null) ?? null,
    createdAt: row.created_at as number,
  };
}

export function listEvidence(childId: string, since = 0): EvidenceRow[] {
  const rows = db()
    .prepare("SELECT * FROM evidence WHERE child_id = ? AND created_at >= ? ORDER BY created_at, rowid")
    .all(childId, since) as Row[];
  return rows.map(toEvidence);
}

export function listSessionEvidence(sessionId: string): EvidenceRow[] {
  const rows = db().prepare("SELECT * FROM evidence WHERE session_id = ? ORDER BY created_at, rowid").all(sessionId) as Row[];
  return rows.map(toEvidence);
}

/** The most recent distinct misconceptions the tutor has seen, newest first. */
export function recentMisconceptions(childId: string, limit: number): { skillId: string | null; misconception: string }[] {
  const rows = db()
    .prepare(
      `SELECT skill_id, misconception, MAX(created_at) AS seen FROM evidence
       WHERE child_id = ? AND misconception IS NOT NULL AND misconception <> ''
       GROUP BY skill_id, misconception ORDER BY seen DESC LIMIT ?`,
    )
    .all(childId, limit) as Row[];
  return rows.map((row) => ({ skillId: (row.skill_id as string | null) ?? null, misconception: row.misconception as string }));
}

const MAX_NOTES = 40;

export function addLearnerNote(childId: string, note: string): void {
  db().prepare("INSERT INTO learner_notes (id, child_id, note, created_at) VALUES (?, ?, ?, ?)").run(randomUUID(), childId, note, Date.now());
  // Keep the newest notes only, so the tutor's picture of the child stays current and bounded.
  db()
    .prepare(
      `DELETE FROM learner_notes WHERE child_id = ? AND id NOT IN (
         SELECT id FROM learner_notes WHERE child_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?)`,
    )
    .run(childId, childId, MAX_NOTES);
}

export function listLearnerNotes(childId: string): { note: string; createdAt: number }[] {
  const rows = db().prepare("SELECT note, created_at FROM learner_notes WHERE child_id = ? ORDER BY created_at, rowid").all(childId) as Row[];
  return rows.map((row) => ({ note: row.note as string, createdAt: row.created_at as number }));
}

// Tutoring sessions

function toSession(row: Row): TutorSession {
  return {
    id: row.id as string,
    childId: row.child_id as string,
    mode: row.mode as SessionMode,
    focusSkillId: (row.focus_skill_id as string | null) ?? null,
    learnerContext: row.learner_context as string,
    startedAt: row.started_at as number,
    lastActiveAt: row.last_active_at as number,
    endedAt: (row.ended_at as number | null) ?? null,
    summary: row.summary_json ? (JSON.parse(row.summary_json as string) as SessionSummary) : null,
  };
}

export function createTutorSession(input: Pick<TutorSession, "childId" | "mode" | "focusSkillId" | "learnerContext">): TutorSession {
  const now = Date.now();
  const session: TutorSession = { id: randomUUID(), startedAt: now, lastActiveAt: now, endedAt: null, summary: null, ...input };
  db()
    .prepare(
      "INSERT INTO tutor_sessions (id, child_id, mode, focus_skill_id, learner_context, started_at, last_active_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .run(session.id, session.childId, session.mode, session.focusSkillId, session.learnerContext, now, now);
  return session;
}

export function getTutorSession(childId: string, sessionId: string): TutorSession | null {
  const row = db().prepare("SELECT * FROM tutor_sessions WHERE id = ? AND child_id = ?").get(sessionId, childId) as Row | undefined;
  return row ? toSession(row) : null;
}

/** A session by id, only if one of this family's children owns it. */
export function getFamilyTutorSession(familyId: string, sessionId: string): TutorSession | null {
  const row = db()
    .prepare(
      `SELECT s.* FROM tutor_sessions s JOIN children c ON c.id = s.child_id
       WHERE s.id = ? AND c.family_id = ?`,
    )
    .get(sessionId, familyId) as Row | undefined;
  return row ? toSession(row) : null;
}

export function listTutorSessions(childId: string, limit: number): TutorSession[] {
  const rows = db().prepare("SELECT * FROM tutor_sessions WHERE child_id = ? ORDER BY started_at DESC LIMIT ?").all(childId, limit) as Row[];
  return rows.map(toSession);
}

export function listOpenTutorSessions(childId: string): TutorSession[] {
  const rows = db().prepare("SELECT * FROM tutor_sessions WHERE child_id = ? AND ended_at IS NULL ORDER BY started_at DESC").all(childId) as Row[];
  return rows.map(toSession);
}

export function touchTutorSession(sessionId: string, focusSkillId?: string | null): void {
  if (focusSkillId === undefined) {
    db().prepare("UPDATE tutor_sessions SET last_active_at = ? WHERE id = ?").run(Date.now(), sessionId);
  } else {
    db().prepare("UPDATE tutor_sessions SET last_active_at = ?, focus_skill_id = ? WHERE id = ?").run(Date.now(), focusSkillId, sessionId);
  }
}

export function endTutorSession(sessionId: string, endedAt: number, summary: SessionSummary | null): void {
  db()
    .prepare("UPDATE tutor_sessions SET ended_at = ?, summary_json = ? WHERE id = ?")
    .run(endedAt, summary ? JSON.stringify(summary) : null, sessionId);
}

export function deleteTutorSession(sessionId: string): void {
  db().prepare("DELETE FROM tutor_sessions WHERE id = ?").run(sessionId);
}

// Messages

function toMessage(row: Row): StoredMessage {
  return {
    id: row.id as string,
    sessionId: row.session_id as string,
    seq: row.seq as number,
    role: row.role as "user" | "assistant",
    content: JSON.parse(row.content_json as string) as unknown,
    displayText: row.display_text as string,
    hidden: row.hidden === 1,
    createdAt: row.created_at as number,
  };
}

export function appendMessage(
  sessionId: string,
  message: { role: "user" | "assistant"; content: unknown; displayText?: string; hidden?: boolean },
): StoredMessage {
  const insert = db().transaction(() => {
    const last = db().prepare("SELECT COALESCE(MAX(seq), 0) AS seq FROM messages WHERE session_id = ?").get(sessionId) as { seq: number };
    const stored: StoredMessage = {
      id: randomUUID(),
      sessionId,
      seq: last.seq + 1,
      role: message.role,
      content: message.content,
      displayText: message.displayText ?? "",
      hidden: message.hidden ?? false,
      createdAt: Date.now(),
    };
    db()
      .prepare("INSERT INTO messages (id, session_id, seq, role, content_json, display_text, hidden, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(stored.id, sessionId, stored.seq, stored.role, JSON.stringify(stored.content), stored.displayText, stored.hidden ? 1 : 0, stored.createdAt);
    return stored;
  });
  return insert();
}

export function listMessages(sessionId: string): StoredMessage[] {
  const rows = db().prepare("SELECT * FROM messages WHERE session_id = ? ORDER BY seq").all(sessionId) as Row[];
  return rows.map(toMessage);
}

export function countChildMessages(sessionId: string): number {
  const row = db()
    .prepare("SELECT COUNT(*) AS n FROM messages WHERE session_id = ? AND role = 'user' AND hidden = 0")
    .get(sessionId) as { n: number };
  return row.n;
}

// Flags for a grown-up

export function addFlag(entry: Pick<Flag, "childId" | "sessionId" | "severity" | "reason">): void {
  db()
    .prepare("INSERT INTO flags (id, child_id, session_id, severity, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(randomUUID(), entry.childId, entry.sessionId, entry.severity, entry.reason, Date.now());
}

export function listFlags(childId: string): Flag[] {
  const rows = db().prepare("SELECT * FROM flags WHERE child_id = ? ORDER BY created_at DESC LIMIT 50").all(childId) as Row[];
  return rows.map((row) => ({
    id: row.id as string,
    childId: row.child_id as string,
    sessionId: (row.session_id as string | null) ?? null,
    severity: row.severity as Flag["severity"],
    reason: row.reason as string,
    createdAt: row.created_at as number,
    acknowledgedAt: (row.acknowledged_at as number | null) ?? null,
  }));
}

export function acknowledgeFlag(childId: string, flagId: string): void {
  db().prepare("UPDATE flags SET acknowledged_at = ? WHERE id = ? AND child_id = ?").run(Date.now(), flagId, childId);
}

// Usage and budget

export function addUsage(entry: UsageEntry): void {
  db()
    .prepare(
      `INSERT INTO usage (id, family_id, child_id, session_id, purpose, model, input_tokens, cache_write_tokens, cache_read_tokens, output_tokens, cost_micros, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      randomUUID(),
      entry.familyId,
      entry.childId,
      entry.sessionId,
      entry.purpose,
      entry.model,
      entry.inputTokens,
      entry.cacheWriteTokens,
      entry.cacheReadTokens,
      entry.outputTokens,
      entry.costMicros,
      Date.now(),
    );
}

/** Model spend for a family since `since`, in millionths of a dollar. */
export function spendSince(familyId: string, since: number): number {
  const row = db().prepare("SELECT COALESCE(SUM(cost_micros), 0) AS total FROM usage WHERE family_id = ? AND created_at >= ?").get(familyId, since) as {
    total: number;
  };
  return row.total;
}
