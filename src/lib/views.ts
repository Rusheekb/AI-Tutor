/** Shapes the pages render, assembled from the stored record. */

import { config } from "./config";
import { STRANDS, STRAND_LABELS, getSkill, gradeLabel, type Strand } from "./curriculum";
import { estimateAll, frontier, type Status } from "./learner/model";
import { isSuccess } from "./learner/bkt";
import * as repo from "./repo";
import { startOfMonth } from "./tutor/pricing";

export interface ChatMessage {
  id: string;
  from: "child" | "tutor";
  text: string;
  hasPhoto: boolean;
}

/** The conversation as the child saw it: no tool traffic, one bubble per tutor turn. */
export function chatMessages(stored: repo.StoredMessage[]): ChatMessage[] {
  const messages: ChatMessage[] = [];
  for (const message of stored) {
    if (message.hidden) continue;
    const blocks = Array.isArray(message.content) ? (message.content as { type: string }[]) : [];
    const hasPhoto = blocks.some((block) => block.type === "image");
    const text = message.displayText.trim();
    if (!text && !hasPhoto) continue;
    const previous = messages.at(-1);
    if (message.role === "assistant" && previous?.from === "tutor") {
      previous.text = `${previous.text}\n\n${text}`;
      continue;
    }
    messages.push({ id: message.id, from: message.role === "user" ? "child" : "tutor", text, hasPhoto });
  }
  return messages;
}

export interface SkillProgress {
  skillId: string;
  name: string;
  p: number;
  mastered: boolean;
}

export interface LearnView {
  child: { id: string; name: string; grade: number; avatar: string };
  session: {
    id: string;
    messages: ChatMessage[];
    progress: SkillProgress[];
    focusSkillName: string | null;
    /** The last message is still waiting for the tutor, so the screen should ask for a reply. */
    awaitingReply: boolean;
  } | null;
  nextUpName: string | null;
  tutorName: string;
  demo: boolean;
}

export function learnView(child: repo.Child, session: repo.TutorSession | null): LearnView {
  const now = Date.now();
  const nextUp = frontier(repo.loadStates(child.id), child.grade, now, { limit: 1 })[0];
  let view: LearnView["session"] = null;
  if (session) {
    const stored = repo.listMessages(session.id);
    const latest = new Map<string, SkillProgress>();
    for (const item of repo.listSessionEvidence(session.id)) {
      const skill = item.skillId ? getSkill(item.skillId) : undefined;
      if (!skill || item.pAfter === null) continue;
      latest.delete(skill.id);
      latest.set(skill.id, { skillId: skill.id, name: skill.name, p: item.pAfter, mastered: item.pAfter >= 0.92 });
    }
    view = {
      id: session.id,
      messages: chatMessages(stored),
      progress: [...latest.values()],
      focusSkillName: session.focusSkillId ? (getSkill(session.focusSkillId)?.name ?? null) : null,
      awaitingReply: stored.at(-1)?.role === "user",
    };
  }
  return {
    child: { id: child.id, name: child.name, grade: child.grade, avatar: child.avatar },
    session: view,
    nextUpName: nextUp?.skill.name ?? null,
    tutorName: config.tutorName,
    demo: config.demo,
  };
}

export interface SkillRow {
  id: string;
  name: string;
  grade: string;
  status: Status;
  attempts: number;
}

export interface StrandView {
  strand: Strand;
  label: string;
  total: number;
  counts: { mastered: number; learning: number; shaky: number; assumed: number; notYet: number };
  /** What they would work on next in this strand. */
  next: { name: string; grade: string } | null;
  skills: SkillRow[];
}

export interface SessionView {
  id: string;
  startedAt: number;
  minutes: number;
  mode: repo.SessionMode;
  open: boolean;
  summary: repo.SessionSummary | null;
  answered: number;
  correct: number;
}

export interface ChildDashboard {
  child: repo.Child;
  stats: { sessions: number; minutes: number; answered: number; correctRate: number | null; mastered: number; newlyMasteredThisWeek: number };
  strands: StrandView[];
  attention: { skill: string; detail: string }[];
  nextUp: { name: string; grade: string; why: string }[];
  sessions: SessionView[];
  notes: string[];
  flags: repo.Flag[];
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const NEXT_REASONS = { gap: "Filling a gap from an earlier grade", in_progress: "Already started", next: "The next new skill", review: "A quick review" } as const;

function sessionMinutes(session: repo.TutorSession): number {
  return Math.max(1, Math.round((session.lastActiveAt - session.startedAt) / 60_000));
}

export function childDashboard(child: repo.Child, now = Date.now()): ChildDashboard {
  const states = repo.loadStates(child.id);
  const estimates = estimateAll(states, child.grade, now);
  const ranked = frontier(states, child.grade, now);
  const weekAgo = now - WEEK_MS;

  const strands: StrandView[] = STRANDS.map((strand) => {
    const inStrand = estimates.filter((item) => item.skill.strand === strand);
    const count = (...statuses: Status[]) => inStrand.filter((item) => statuses.includes(item.status)).length;
    const next = ranked.find((item) => item.skill.strand === strand);
    return {
      strand,
      label: STRAND_LABELS[strand],
      total: inStrand.length,
      counts: {
        mastered: count("mastered", "review"),
        learning: count("learning"),
        shaky: count("shaky"),
        assumed: count("assumed"),
        notYet: count("new"),
      },
      next: next ? { name: next.skill.name, grade: gradeLabel(next.skill.grade) } : null,
      skills: inStrand.map((item) => ({
        id: item.skill.id,
        name: item.skill.name,
        grade: gradeLabel(item.skill.grade),
        status: item.status,
        attempts: item.attempts,
      })),
    };
  });

  const allEvidence = repo.listEvidence(child.id);
  const weekEvidence = allEvidence.filter((item) => item.createdAt >= weekAgo);
  const bySession = new Map<string, { answered: number; correct: number }>();
  for (const item of allEvidence) {
    if (!item.sessionId) continue;
    const tally = bySession.get(item.sessionId) ?? { answered: 0, correct: 0 };
    tally.answered += 1;
    if (isSuccess(item.outcome)) tally.correct += 1;
    bySession.set(item.sessionId, tally);
  }

  const allSessions = repo.listTutorSessions(child.id, 200);
  const weekSessions = allSessions.filter((session) => session.startedAt >= weekAgo);
  const newlyMastered = new Set(
    weekEvidence.filter((item) => item.skillId && (item.pBefore ?? 1) < 0.92 && (item.pAfter ?? 0) >= 0.92).map((item) => item.skillId),
  );

  const misconceptions = repo.recentMisconceptions(child.id, 5);
  const attention = [
    ...estimates
      .filter((item) => item.status === "shaky")
      .map((item) => ({ skill: item.skill.name, detail: `Finding this hard so far (${gradeLabel(item.skill.grade)}). ${config.tutorName} is building up the skills underneath it.` })),
    ...misconceptions.map((item) => ({ skill: (item.skillId && getSkill(item.skillId)?.name) || "Other", detail: item.misconception })),
  ];

  return {
    child,
    stats: {
      sessions: weekSessions.length,
      minutes: weekSessions.reduce((total, session) => total + sessionMinutes(session), 0),
      answered: weekEvidence.length,
      correctRate: weekEvidence.length > 0 ? weekEvidence.filter((item) => isSuccess(item.outcome)).length / weekEvidence.length : null,
      mastered: estimates.filter((item) => item.status === "mastered" || item.status === "review").length,
      newlyMasteredThisWeek: newlyMastered.size,
    },
    strands,
    attention,
    nextUp: ranked.slice(0, 3).map((item) => ({ name: item.skill.name, grade: gradeLabel(item.skill.grade), why: NEXT_REASONS[item.kind] })),
    sessions: allSessions.slice(0, 8).map((session) => ({
      id: session.id,
      startedAt: session.startedAt,
      minutes: sessionMinutes(session),
      mode: session.mode,
      open: session.endedAt === null,
      summary: session.summary,
      answered: bySession.get(session.id)?.answered ?? 0,
      correct: bySession.get(session.id)?.correct ?? 0,
    })),
    notes: repo.listLearnerNotes(child.id).map((item) => item.note).reverse(),
    flags: repo.listFlags(child.id).filter((flag) => flag.acknowledgedAt === null),
  };
}

/** Share of this month's learning allowance used, from 0 to 1. */
export function allowanceUsed(familyId: string, now = Date.now()): number {
  const spent = repo.spendSince(familyId, startOfMonth(now));
  return Math.min(1, spent / (config.monthlyBudgetUsd * 1_000_000));
}
