/**
 * The tools the tutor can call, and what each one does on our side.
 *
 * The tutor never changes the learner model directly. It reports what it saw;
 * the model in `learner/` decides what that means and what to do next.
 */

import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { SKILL_IDS, getSkill } from "@/lib/curriculum";
import { OUTCOMES, isSuccess } from "@/lib/learner/bkt";
import { applyEvidence, type LearnerState, type Status } from "@/lib/learner/model";
import { CalculationError, describe, evaluate } from "@/lib/math/rational";
import * as repo from "@/lib/repo";

const OTHER = "other";

export const TOOLS: Anthropic.Beta.BetaTool[] = [
  {
    name: "log_evidence",
    description:
      "Record what the child just showed they can or cannot do, and get back the updated mastery estimate and the recommended next move. Call this before replying whenever the child answers a question, explains their reasoning, makes a mistake, or gives up after a hint. Do not call it for greetings, questions or anything that is not evidence of skill.",
    strict: true,
    eager_input_streaming: true,
    input_schema: {
      type: "object",
      properties: {
        skill_id: {
          type: "string",
          enum: [...SKILL_IDS, OTHER],
          description: 'The catalog skill the evidence is about. Use "other" for anything outside the catalog.',
        },
        topic: {
          type: ["string", "null"],
          description: 'When skill_id is "other", a few words naming the topic, such as "main idea of a paragraph". Otherwise null.',
        },
        outcome: {
          type: "string",
          enum: [...OUTCOMES],
          description:
            "explained: right and gave the reasoning themselves. correct: right without help. correct_with_help: right after a hint. incorrect: wrong on a first try. incorrect_after_help: wrong or gave up after a hint.",
        },
        misconception: {
          type: ["string", "null"],
          description:
            "If a mistake revealed a specific misunderstanding, one sentence naming it, such as \"adds denominators when adding fractions\". Otherwise null.",
        },
      },
      required: ["skill_id", "topic", "outcome", "misconception"],
      additionalProperties: false,
    },
  },
  {
    name: "calculate",
    description:
      "Evaluate arithmetic exactly, in fractions. Use it to check a child's answer, or your own, before saying whether it is right, whenever the arithmetic is not trivially certain. Supports + - × ÷ ^, parentheses, fractions (3/4), decimals and percentages (15%). Write a mixed number as a sum: 2 + 3/4.",
    strict: true,
    eager_input_streaming: true,
    input_schema: {
      type: "object",
      properties: {
        expression: { type: "string", description: "The arithmetic to evaluate, for example (2/3 + 1/4) × 6." },
      },
      required: ["expression"],
      additionalProperties: false,
    },
  },
  {
    name: "remember_about_learner",
    description:
      "Save one lasting observation about how this child learns or what they care about, so you know it in future sessions. For example: \"Number lines click for her; area models do not.\" or \"Loves anything about space.\" Not for mastery of skills (log_evidence covers that) and never for private or sensitive details about the child or their family.",
    strict: true,
    eager_input_streaming: true,
    input_schema: {
      type: "object",
      properties: {
        note: { type: "string", description: "One short sentence." },
      },
      required: ["note"],
      additionalProperties: false,
    },
  },
  {
    name: "flag_for_parent",
    description:
      "Leave a note for the adults on the family's account. urgent: the child may be unsafe or in serious distress (but not when the danger may come from home; see your instructions). concern: something a caring adult would want to know. info: a practical note.",
    strict: true,
    eager_input_streaming: true,
    input_schema: {
      type: "object",
      properties: {
        severity: { type: "string", enum: ["info", "concern", "urgent"] },
        reason: { type: "string", description: "One or two plain sentences for the parent. No more detail than they need." },
      },
      required: ["severity", "reason"],
      additionalProperties: false,
    },
  },
];

const LogEvidence = z.object({
  skill_id: z.enum([OTHER, ...SKILL_IDS]),
  topic: z.string().max(200).nullable(),
  outcome: z.enum(OUTCOMES),
  misconception: z.string().max(400).nullable(),
});
const Calculate = z.object({ expression: z.string().min(1).max(200) });
const Remember = z.object({ note: z.string().min(1).max(300) });
const FlagInput = z.object({ severity: z.enum(["info", "concern", "urgent"]), reason: z.string().min(1).max(500) });

/** What the child's screen is told while a turn runs. */
export type TurnEvent =
  | { type: "text"; delta: string }
  | {
      type: "progress";
      skillId: string;
      skillName: string;
      before: number;
      after: number;
      status: Status;
      success: boolean;
      newlyMastered: boolean;
    }
  | { type: "focus"; skillId: string; skillName: string }
  | { type: "notice"; kind: "budget" | "break" | "busy" | "error"; message: string }
  | { type: "done" };

export interface ToolContext {
  child: repo.Child;
  session: repo.TutorSession;
  /** Loaded once per turn and updated in place as evidence arrives. */
  states: LearnerState;
  emit: (event: TurnEvent) => void;
  now: () => number;
}

export interface ToolOutcome {
  content: string;
  isError?: boolean;
}

function invalid(input: unknown): ToolOutcome {
  // The streamed input did not match the schema. Hand it back so the tutor can retry.
  return { content: JSON.stringify({ INVALID_JSON: JSON.stringify(input) }), isError: true };
}

export function executeTool(context: ToolContext, name: string, input: unknown): ToolOutcome {
  switch (name) {
    case "log_evidence": {
      const parsed = LogEvidence.safeParse(input);
      return parsed.success ? logEvidence(context, parsed.data) : invalid(input);
    }
    case "calculate": {
      const parsed = Calculate.safeParse(input);
      return parsed.success ? calculate(parsed.data.expression) : invalid(input);
    }
    case "remember_about_learner": {
      const parsed = Remember.safeParse(input);
      if (!parsed.success) return invalid(input);
      repo.addLearnerNote(context.child.id, parsed.data.note.trim());
      return { content: "Saved." };
    }
    case "flag_for_parent": {
      const parsed = FlagInput.safeParse(input);
      if (!parsed.success) return invalid(input);
      repo.addFlag({
        childId: context.child.id,
        sessionId: context.session.id,
        severity: parsed.data.severity,
        reason: parsed.data.reason.trim(),
      });
      return { content: "The family's adults will see this note." };
    }
    default:
      return { content: `Unknown tool: ${name}`, isError: true };
  }
}

function calculate(expression: string): ToolOutcome {
  try {
    return { content: describe(evaluate(expression)) };
  } catch (error) {
    if (error instanceof CalculationError) return { content: `Could not calculate: ${error.message}`, isError: true };
    throw error;
  }
}

function logEvidence(context: ToolContext, input: z.infer<typeof LogEvidence>): ToolOutcome {
  const { child, session, states, emit } = context;
  const misconception = input.misconception?.trim() || null;

  if (input.skill_id === OTHER) {
    repo.addEvidence({
      childId: child.id,
      sessionId: session.id,
      skillId: null,
      topic: input.topic?.trim() || "other",
      outcome: input.outcome,
      misconception,
      pBefore: null,
      pAfter: null,
    });
    return { content: JSON.stringify({ recorded: true, note: "Outside the math catalog, so there is no mastery estimate. Use your own judgement about what to do next." }) };
  }

  const skill = getSkill(input.skill_id);
  if (!skill) return { content: `Unknown skill_id: ${input.skill_id}`, isError: true };

  const result = applyEvidence(states, child.grade, skill.id, input.outcome, context.now());
  repo.saveStates(child.id, result.changed);
  repo.addEvidence({
    childId: child.id,
    sessionId: session.id,
    skillId: skill.id,
    topic: null,
    outcome: input.outcome,
    misconception,
    pBefore: result.before,
    pAfter: result.after,
  });

  emit({
    type: "progress",
    skillId: skill.id,
    skillName: skill.name,
    before: result.before,
    after: result.after,
    status: result.status,
    success: isSuccess(input.outcome),
    newlyMastered: result.newlyMastered,
  });

  const next = getSkill(result.recommendation.skillId) ?? skill;
  if (session.focusSkillId !== next.id) {
    session.focusSkillId = next.id;
    repo.touchTutorSession(session.id, next.id);
    emit({ type: "focus", skillId: next.id, skillName: next.name });
  }

  return {
    content: JSON.stringify({
      skill: skill.id,
      estimate_before: `${Math.round(result.before * 100)}%`,
      estimate_now: `${Math.round(result.after * 100)}%`,
      status: result.status,
      newly_mastered: result.newlyMastered,
      recommendation: {
        action: result.recommendation.action,
        skill_id: next.id,
        skill_name: next.name,
        level: result.recommendation.level,
        why: result.recommendation.reason,
      },
    }),
  };
}
