/**
 * Bayesian knowledge tracing: one probability per skill that the child has it,
 * updated after every piece of evidence the tutor reports.
 */

/** What the tutor saw the child do. */
export const OUTCOMES = [
  /** Right, unaided, and could say why. The strongest signal. */
  "explained",
  /** Right without help. */
  "correct",
  /** Right, but only after a hint or a worked step. */
  "correct_with_help",
  /** Wrong on a first try. */
  "incorrect",
  /** Still wrong after a hint. */
  "incorrect_after_help",
] as const;

export type Outcome = (typeof OUTCOMES)[number];

interface Likelihood {
  /** P(this outcome | child knows the skill). */
  ifKnown: number;
  /** P(this outcome | child does not know it yet). */
  ifUnknown: number;
  /** Chance the attempt itself taught the skill. */
  learn: number;
}

/**
 * How much each outcome should move the estimate. A correct answer after a
 * hint is nearly as likely from a child who is still learning as from one who
 * knows it, so it barely moves the estimate up; being able to explain is hard
 * to fake, so it moves it a lot.
 */
const LIKELIHOODS: Record<Outcome, Likelihood> = {
  explained: { ifKnown: 0.95, ifUnknown: 0.08, learn: 0.2 },
  correct: { ifKnown: 0.9, ifUnknown: 0.2, learn: 0.15 },
  correct_with_help: { ifKnown: 0.9, ifUnknown: 0.6, learn: 0.15 },
  incorrect: { ifKnown: 0.1, ifUnknown: 0.8, learn: 0.1 },
  incorrect_after_help: { ifKnown: 0.04, ifUnknown: 0.6, learn: 0.1 },
};

export const MASTERY = 0.92;
export const SECURE_ENOUGH = 0.7;
export const SHAKY = 0.4;

const FLOOR = 0.01;
const CEILING = 0.99;

function clamp(p: number): number {
  return Math.min(CEILING, Math.max(FLOOR, p));
}

export function isSuccess(outcome: Outcome): boolean {
  return outcome === "explained" || outcome === "correct" || outcome === "correct_with_help";
}

/** The estimate after one more piece of evidence. */
export function update(pKnown: number, outcome: Outcome): number {
  const p = clamp(pKnown);
  const { ifKnown, ifUnknown, learn } = LIKELIHOODS[outcome];
  const posterior = (p * ifKnown) / (p * ifKnown + (1 - p) * ifUnknown);
  return clamp(posterior + (1 - posterior) * learn);
}

/**
 * Where to start before there is any evidence, from how far the skill sits
 * above or below the child's grade.
 */
export function prior(skillGrade: number, childGrade: number): number {
  const distance = skillGrade - childGrade;
  if (distance <= -2) return 0.85;
  if (distance === -1) return 0.72;
  if (distance === 0) return 0.25;
  if (distance === 1) return 0.08;
  return 0.03;
}

const HALF_LIFE_DAYS = 60;

/**
 * Skills fade without practice. The estimate drifts halfway back toward
 * `restingPoint` every `HALF_LIFE_DAYS`, so a skill mastered months ago comes
 * back up for review.
 */
export function decayed(pKnown: number, daysSincePractice: number, restingPoint: number): number {
  if (daysSincePractice <= 0 || pKnown <= restingPoint) return pKnown;
  const kept = Math.pow(0.5, daysSincePractice / HALF_LIFE_DAYS);
  return restingPoint + (pKnown - restingPoint) * kept;
}
