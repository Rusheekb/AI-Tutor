/**
 * The learner model: what we believe one child knows, how a new observation
 * changes that, and what the tutor should do next because of it.
 *
 * Everything here is pure. Persistence lives in `repo.ts`.
 */

import { SKILLS, dependentsOf, getSkill, requireSkill, ancestorsOf, type Skill } from "@/lib/curriculum";
import { MASTERY, SECURE_ENOUGH, SHAKY, decayed, isSuccess, prior, update, type Outcome } from "./bkt";

export interface SkillState {
  skillId: string;
  pKnown: number;
  /** Times the child was observed on this skill. Zero means the estimate is inferred. */
  attempts: number;
  successes: number;
  /** Consecutive successes (positive) or misses (negative). */
  streak: number;
  lastPracticedAt: number | null;
}

export type LearnerState = Map<string, SkillState>;

export type Status =
  /** Shown repeatedly and recently. */
  | "mastered"
  /** Mastered a while ago; worth a quick check. */
  | "review"
  /** No direct evidence, but expected at this grade or implied by harder work. */
  | "assumed"
  | "learning"
  /** Observed and not going well. */
  | "shaky"
  | "new";

export interface Estimate {
  skill: Skill;
  /** Current belief, including forgetting. */
  p: number;
  attempts: number;
  status: Status;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const REVIEW_BELOW = 0.85;
const RESTING_POINT = 0.7;
const INFERRED_FROM_MASTERY = 0.9;

export function estimate(states: LearnerState, skill: Skill, grade: number, now: number): Estimate {
  const state = states.get(skill.id);
  if (!state) {
    const p = prior(skill.grade, grade);
    return { skill, p, attempts: 0, status: p >= SECURE_ENOUGH ? "assumed" : "new" };
  }
  const days = state.lastPracticedAt === null ? 0 : (now - state.lastPracticedAt) / DAY_MS;
  const p = decayed(state.pKnown, days, RESTING_POINT);
  let status: Status;
  if (state.attempts === 0) status = p >= SECURE_ENOUGH ? "assumed" : "new";
  else if (p >= MASTERY) status = "mastered";
  else if (state.pKnown >= MASTERY && p < REVIEW_BELOW) status = "review";
  else if (state.pKnown >= MASTERY) status = "mastered";
  else if (p < SHAKY && state.attempts >= 2) status = "shaky";
  else status = "learning";
  return { skill, p, attempts: state.attempts, status };
}

export function estimateAll(states: LearnerState, grade: number, now: number): Estimate[] {
  return SKILLS.map((skill) => estimate(states, skill, grade, now));
}

/** How hard the next question on a skill should be. */
export type Level = "intro" | "core" | "stretch";

export function levelFor(p: number): Level {
  if (p < SHAKY) return "intro";
  if (p < 0.75) return "core";
  return "stretch";
}

export type Action =
  /** Same skill, same level. */
  | "continue"
  /** Same skill, harder: bigger numbers, a word problem, "explain why". */
  | "raise_difficulty"
  /** Two misses in a row and a weaker skill underneath: go practise that. */
  | "step_back"
  /** Two misses in a row with solid foundations: teach it another way. */
  | "reteach"
  /** Mastered: move on. */
  | "advance";

export interface Recommendation {
  action: Action;
  /** The skill to work on next. Differs from the practised skill for step_back and advance. */
  skillId: string;
  level: Level;
  reason: string;
}

export interface EvidenceResult {
  skillId: string;
  before: number;
  after: number;
  status: Status;
  /** True the first time this skill crosses into mastery. */
  newlyMastered: boolean;
  /** Every state that changed, including inferred ones, for saving. */
  changed: SkillState[];
  recommendation: Recommendation;
}

/**
 * Fold one observation into the model. Mutates `states` and returns what
 * changed plus the next move.
 */
export function applyEvidence(
  states: LearnerState,
  grade: number,
  skillId: string,
  outcome: Outcome,
  now: number,
): EvidenceResult {
  const skill = requireSkill(skillId);
  const current = estimate(states, skill, grade, now);
  const previous = states.get(skillId);
  const success = isSuccess(outcome);
  const after = update(current.p, outcome);

  const next: SkillState = {
    skillId,
    pKnown: after,
    attempts: (previous?.attempts ?? 0) + 1,
    successes: (previous?.successes ?? 0) + (success ? 1 : 0),
    streak: nextStreak(previous?.streak ?? 0, success),
    lastPracticedAt: now,
  };
  states.set(skillId, next);
  const changed: SkillState[] = [next];

  const wasMastered = current.attempts > 0 && current.p >= MASTERY;
  const newlyMastered = !wasMastered && after >= MASTERY;

  if (newlyMastered) {
    // Doing the harder thing reliably is evidence for everything underneath it.
    for (const ancestor of ancestorsOf(skillId)) {
      const state = states.get(ancestor.id);
      if (state && state.attempts > 0) continue;
      const believed = state?.pKnown ?? prior(ancestor.grade, grade);
      if (believed >= INFERRED_FROM_MASTERY) continue;
      const lifted: SkillState = {
        skillId: ancestor.id,
        pKnown: INFERRED_FROM_MASTERY,
        attempts: 0,
        successes: 0,
        streak: 0,
        lastPracticedAt: null,
      };
      states.set(ancestor.id, lifted);
      changed.push(lifted);
    }
  } else if (!success) {
    // A miss puts unchecked foundations in doubt, so they become worth checking.
    for (const prerequisiteId of skill.prerequisites) {
      const state = states.get(prerequisiteId);
      if (state && state.attempts > 0) continue;
      const prerequisite = requireSkill(prerequisiteId);
      const believed = state?.pKnown ?? prior(prerequisite.grade, grade);
      const doubted: SkillState = {
        skillId: prerequisiteId,
        pKnown: Math.max(0.15, believed * 0.85),
        attempts: 0,
        successes: 0,
        streak: 0,
        lastPracticedAt: null,
      };
      states.set(prerequisiteId, doubted);
      changed.push(doubted);
    }
  }

  return {
    skillId,
    before: current.p,
    after,
    status: estimate(states, skill, grade, now).status,
    newlyMastered,
    changed,
    recommendation: recommend(states, grade, skillId, now),
  };
}

function nextStreak(streak: number, success: boolean): number {
  if (success) return streak > 0 ? streak + 1 : 1;
  return streak < 0 ? streak - 1 : -1;
}

/** What to do after the latest evidence on `skillId`. */
export function recommend(states: LearnerState, grade: number, skillId: string, now: number): Recommendation {
  const skill = requireSkill(skillId);
  const here = estimate(states, skill, grade, now);
  const state = states.get(skillId);
  const streak = state?.streak ?? 0;
  const pct = Math.round(here.p * 100);

  if (here.p >= MASTERY && here.attempts >= 2) {
    const onward = nextAfter(states, grade, skillId, now);
    if (onward) {
      return {
        action: "advance",
        skillId: onward.skill.id,
        level: levelFor(onward.p),
        reason: `${skill.name} looks mastered (${pct}%). Celebrate it, then move to ${onward.skill.name}.`,
      };
    }
    return {
      action: "raise_difficulty",
      skillId,
      level: "stretch",
      reason: `${skill.name} looks mastered (${pct}%) and nothing new is unlocked yet. Offer a challenge or let the child choose.`,
    };
  }

  if (here.p >= MASTERY) {
    return {
      action: "raise_difficulty",
      skillId,
      level: "stretch",
      reason: `Strong start on ${skill.name}. Confirm with one harder question before moving on.`,
    };
  }

  if (streak <= -2) {
    const weakest = weakestPrerequisite(states, grade, skill, now);
    if (weakest) {
      return {
        action: "step_back",
        skillId: weakest.skill.id,
        level: levelFor(weakest.p),
        reason: `Two misses in a row on ${skill.name}, and ${weakest.skill.name} underneath it is not secure (${Math.round(weakest.p * 100)}%). Practise that first, then come back.`,
      };
    }
    return {
      action: "reteach",
      skillId,
      level: "intro",
      reason: `Two misses in a row on ${skill.name} with solid foundations. Stop asking and teach: a worked example with a different picture or model, then an easier question.`,
    };
  }

  if (streak >= 2 && here.p >= 0.6) {
    return {
      action: "raise_difficulty",
      skillId,
      level: "stretch",
      reason: `${streak} in a row on ${skill.name} (${pct}%). Make it harder: bigger numbers, a word problem, or ask why it works.`,
    };
  }

  return {
    action: "continue",
    skillId,
    level: levelFor(here.p),
    reason: `Keep going on ${skill.name} (${pct}%) at this level.`,
  };
}

function weakestPrerequisite(states: LearnerState, grade: number, skill: Skill, now: number): Estimate | null {
  let weakest: Estimate | null = null;
  for (const id of skill.prerequisites) {
    const candidate = estimate(states, requireSkill(id), grade, now);
    if (candidate.p >= REVIEW_BELOW) continue;
    if (!weakest || candidate.p < weakest.p) weakest = candidate;
  }
  return weakest;
}

function nextAfter(states: LearnerState, grade: number, skillId: string, now: number): Estimate | null {
  const ranked = frontier(states, grade, now, { exclude: [skillId] });
  if (ranked.length === 0) return null;
  const unlocked = new Set(dependentsOf(skillId).map((skill) => skill.id));
  const best = ranked[0]!;
  // Prefer what this skill just unlocked, unless something else is clearly more urgent.
  const follow = ranked.find((item) => unlocked.has(item.skill.id));
  if (follow && follow.score >= best.score - 0.25) return follow;
  return best;
}

export type FrontierKind = "gap" | "in_progress" | "next" | "review";

export interface FrontierItem extends Estimate {
  score: number;
  kind: FrontierKind;
}

/**
 * Skills worth working on now, best first: ones whose foundations are in
 * place and that are neither already known nor out of reach.
 */
export function frontier(
  states: LearnerState,
  grade: number,
  now: number,
  options: { limit?: number; exclude?: string[] } = {},
): FrontierItem[] {
  const excluded = new Set(options.exclude ?? []);
  const estimates = new Map(estimateAll(states, grade, now).map((item) => [item.skill.id, item]));
  const items: FrontierItem[] = [];

  for (const item of estimates.values()) {
    if (excluded.has(item.skill.id)) continue;
    if (item.status === "mastered") continue;
    if (item.status === "review") {
      items.push({ ...item, kind: "review", score: 0.55 });
      continue;
    }
    const ready = item.skill.prerequisites.every((id) => (estimates.get(id)?.p ?? 0) >= SECURE_ENOUGH);
    if (!ready) continue;

    // Most learning happens where success is likely but not certain.
    let score = 1 - Math.abs(item.p - 0.45);
    let kind: FrontierKind = "next";
    if (item.attempts > 0) {
      score += 0.3;
      kind = "in_progress";
      if (item.skill.grade < grade && item.p < 0.6) {
        score += 0.2;
        kind = "gap";
      }
    } else if (item.p >= SECURE_ENOUGH) {
      // Assumed known. Not worth a child's time unless something casts doubt on it.
      score -= 0.35;
    } else if (item.skill.grade < grade) {
      // A foundation that a miss higher up has put in doubt.
      kind = "gap";
    }
    if (item.skill.grade === grade) score += 0.1;
    if (item.skill.grade > grade) score -= 0.15 * (item.skill.grade - grade);
    items.push({ ...item, kind, score });
  }

  items.sort((a, b) => b.score - a.score || a.skill.grade - b.skill.grade);
  return options.limit ? items.slice(0, options.limit) : items;
}

export interface Snapshot {
  mastered: Estimate[];
  learning: Estimate[];
  shaky: Estimate[];
  review: Estimate[];
  nextUp: FrontierItem[];
}

export function snapshot(states: LearnerState, grade: number, now: number): Snapshot {
  const all = estimateAll(states, grade, now);
  return {
    mastered: all.filter((item) => item.status === "mastered"),
    learning: all.filter((item) => item.status === "learning"),
    shaky: all.filter((item) => item.status === "shaky"),
    review: all.filter((item) => item.status === "review"),
    nextUp: frontier(states, grade, now, { limit: 5 }),
  };
}

export function isKnownSkill(id: string): boolean {
  return getSkill(id) !== undefined;
}
