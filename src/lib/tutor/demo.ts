/**
 * A scripted stand-in for the tutor. It asks arithmetic questions, checks the
 * answers exactly, and reports evidence through the same tool calls Claude
 * uses, so the whole adaptive loop runs without a model or an API key.
 *
 * It is for demos and tests. It is not a tutor.
 */

import { getSkill, type Skill } from "@/lib/curriculum";
import type { Outcome } from "@/lib/learner/bkt";
import type { Level } from "@/lib/learner/model";
import { CalculationError, Rational, evaluate } from "@/lib/math/rational";
import { NO_USAGE } from "./pricing";
import type { Reply, ReplyRequest, SummaryReply, SummaryRequest, TutorModel, WireMessage } from "./model";

interface Block {
  type: string;
  text?: string;
  id?: string;
  name?: string;
  input?: Record<string, unknown>;
  content?: unknown;
}

function blocks(message: WireMessage | undefined): Block[] {
  if (!message) return [];
  if (typeof message.content === "string") return [{ type: "text", text: message.content }];
  return Array.isArray(message.content) ? (message.content as Block[]) : [];
}

function textOf(message: WireMessage | undefined): string {
  return blocks(message)
    .filter((block) => block.type === "text")
    .map((block) => block.text ?? "")
    .join(" ")
    .trim();
}

function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(text: string): number {
  let value = 0;
  for (const char of text) value = (Math.imul(value, 31) + char.charCodeAt(0)) >>> 0;
  return value;
}

const QUESTION = /What is (.+?)\?/;

/** An arithmetic expression suited to the skill's strand, grade and level. */
export function makeExpression(skill: Skill, level: Level, seed: number): string {
  const next = random(seed + hash(skill.id));
  const between = (low: number, high: number) => low + Math.floor(next() * (high - low + 1));
  const scale = level === "intro" ? 0 : level === "core" ? 1 : 2;

  if (skill.strand === "fractions") {
    if (skill.id.includes("decimal")) {
      const a = between(11, 49) / 10;
      const b = between(11, 49) / 10;
      return scale === 2 ? `${a} × ${between(2, 9)}` : `${a} + ${b}`;
    }
    if (skill.grade <= 4) {
      const d = [4, 5, 6, 8, 10][between(0, 4)]!;
      const a = between(1, d - 2);
      return `${a}/${d} + ${between(1, d - a - 1 || 1)}/${d}`;
    }
    const d1 = [2, 3, 4][between(0, 2)]!;
    const d2 = [3, 5, 6][between(0, 2)]!;
    return skill.id.includes("multiply") || skill.id.includes("divide") ? `${between(1, d1)}/${d1 + 1} × ${between(1, d2 - 1)}/${d2}` : `1/${d1} + 1/${d2}`;
  }
  if (skill.strand === "ratios") {
    const percent = [10, 20, 25, 50, 75][between(0, 2 + scale)]!;
    return `${percent}% × ${between(1, 5) * 20}`;
  }
  if (skill.strand === "algebra") {
    const a = between(2, 6 + scale * 3);
    const b = between(2, 5);
    const c = between(2, 4 + scale * 3);
    if (skill.id.includes("exponent")) return `${between(2, 5)}^2 + ${b}`;
    return scale === 0 ? `${a} + ${b} × ${c}` : `(${a} + ${b}) × ${c}`;
  }
  if (skill.id.includes("div")) {
    const a = between(2, 5 + scale * 3);
    return `${a * between(2, 5 + scale * 3)} ÷ ${a}`;
  }
  if (skill.grade <= 1) {
    const top = skill.grade === 0 ? 4 + scale : 9 + scale * 4;
    return `${between(1, top)} + ${between(1, top)}`;
  }
  if (skill.grade === 2) return `${between(11, 30 + scale * 25)} + ${between(11, 30 + scale * 25)}`;
  if (skill.grade === 3) return `${between(2, 5 + scale * 2)} × ${between(2, 5 + scale * 3)}`;
  return `${between(12, 30 + scale * 30)} × ${between(3, 6 + scale * 3)}`;
}

function parseAnswer(text: string): Rational | null {
  const cleaned = text.trim().replace(/[.!?]+$/, "");
  const mixed = /^(-?\d+)\s+(\d+)\/(\d+)$/.exec(cleaned);
  try {
    return evaluate(mixed ? `${mixed[1]} + ${mixed[2]}/${mixed[3]}` : cleaned);
  } catch (error) {
    if (error instanceof CalculationError) return null;
    throw error;
  }
}

function pendingExpression(messages: WireMessage[]): string | null {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i]!;
    if (message.role !== "assistant") continue;
    const match = QUESTION.exec(textOf(message));
    if (match) return match[1]!;
  }
  return null;
}

function askedForHelp(messages: WireMessage[]): boolean {
  // True when the tutor's latest question was preceded by a hint for the same question.
  const lastAssistant = [...messages].reverse().find((message) => message.role === "assistant" && textOf(message));
  return lastAssistant ? /hint/i.test(textOf(lastAssistant)) : false;
}

export class DemoModel implements TutorModel {
  /** Milliseconds between streamed words, to look like a live reply. */
  constructor(private readonly wordDelayMs = 18) {}

  async reply(request: ReplyRequest): Promise<Reply> {
    const { messages, demo } = request;
    const last = messages.at(-1);
    const lastBlocks = blocks(last);
    const seed = messages.length;
    const focus = (demo.focusSkillId && getSkill(demo.focusSkillId)) || getSkill("g3-mult-facts")!;

    // After our own tool call: give feedback and ask the next question.
    const result = lastBlocks.find((block) => block.type === "tool_result");
    if (result) {
      const call = blocks(messages.at(-2)).find((block) => block.type === "tool_use");
      const outcome = call?.input?.outcome as Outcome | undefined;
      const parsed = JSON.parse(typeof result.content === "string" ? result.content : "{}") as {
        newly_mastered?: boolean;
        recommendation?: { action: string; skill_id: string; skill_name: string; level: Level };
      };
      const recommendation = parsed.recommendation;
      const skill = (recommendation && getSkill(recommendation.skill_id)) || focus;
      const level = recommendation?.level ?? "core";
      const previous = pendingExpression(messages);
      const right = outcome === "correct" || outcome === "correct_with_help" || outcome === "explained";

      const parts: string[] = [];
      if (right) parts.push(parsed.newly_mastered ? "Yes! That's it, and you've really got this one now. ⭐" : "Yes, that's right. Nicely done!");
      else if (previous) parts.push(`Not quite, and that's okay. Let's look: ${previous} = ${evaluate(previous).toFractionString()}.`);
      if (recommendation?.action === "advance") parts.push(`Time for something new: **${skill.name}**.`);
      if (recommendation?.action === "step_back") parts.push(`Let's warm up with **${skill.name}** first. It will make this easier.`);
      if (recommendation?.action === "raise_difficulty") parts.push("Here's a trickier one.");
      if (recommendation?.action === "reteach") parts.push("Let's slow down and take a smaller step.");
      // Never ask the same question twice in a row.
      let next = makeExpression(skill, level, seed);
      for (let bump = 1; next === previous && bump <= 5; bump += 1) next = makeExpression(skill, level, seed + bump * 7919);
      parts.push(`What is ${next}?`);
      return this.say(request, parts.join(" "));
    }

    const hasImage = lastBlocks.some((block) => block.type === "image");
    const said = textOf(last);

    // The app's opening message.
    if (said.startsWith("[From the tutoring app")) {
      return this.say(
        request,
        `Hi ${demo.child.name}! I'm the demo tutor, so I only know number questions. Let's start with **${focus.name}**. What is ${makeExpression(focus, "core", seed)}?`,
      );
    }

    if (hasImage) return this.say(request, "I can't read photos in demo mode. Type the problem and we'll work on it together.");

    const pending = pendingExpression(messages);
    const answer = parseAnswer(said);
    if (pending && answer) {
      const expected = evaluate(pending);
      const right = answer.n === expected.n && answer.d === expected.d;
      const helped = askedForHelp(messages);
      const outcome: Outcome = right ? (helped ? "correct_with_help" : "correct") : helped ? "incorrect_after_help" : "incorrect";
      return {
        content: [
          {
            type: "tool_use",
            id: `toolu_demo_${seed}`,
            name: "log_evidence",
            input: { skill_id: focus.id, topic: null, outcome, misconception: null },
          },
        ],
        stopReason: "tool_use",
        usage: NO_USAGE,
        model: "demo",
      };
    }

    if (/harder|too easy/i.test(said)) return this.say(request, `You asked for it! What is ${makeExpression(focus, "stretch", seed)}?`);
    if (/easier|too hard/i.test(said)) return this.say(request, `No problem, let's take a smaller step. What is ${makeExpression(focus, "intro", seed)}?`);
    if (pending && /hint|stuck|help|don'?t know|another way/i.test(said)) {
      return this.say(request, `Here's a hint: break it into smaller pieces and do one piece at a time. What is ${pending}?`);
    }
    return this.say(
      request,
      pending
        ? `I'm only the demo tutor, so I can't chat about that yet. Type a number to answer: What is ${pending}?`
        : `I'm only the demo tutor, so let's do some number questions. What is ${makeExpression(focus, "core", seed)}?`,
    );
  }

  private async say(request: ReplyRequest, text: string): Promise<Reply> {
    for (const word of text.split(/(?<=\s)/)) {
      if (request.signal?.aborted) throw new Error("aborted");
      request.onText(word);
      if (this.wordDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, this.wordDelayMs));
    }
    return { content: [{ type: "text", text }], stopReason: "end_turn", usage: NO_USAGE, model: "demo" };
  }

  async summarize(request: SummaryRequest): Promise<SummaryReply> {
    const { evidence, child } = request;
    const names = [...new Set(evidence.map((item) => (item.skillId ? getSkill(item.skillId)?.name : item.topic)).filter(Boolean))] as string[];
    const right = evidence.filter((item) => item.outcome.startsWith("correct") || item.outcome === "explained").length;
    const missed = [...new Set(evidence.filter((item) => item.outcome.startsWith("incorrect")).map((item) => (item.skillId ? getSkill(item.skillId)?.name : item.topic)))].filter(Boolean) as string[];
    return {
      summary: {
        headline:
          evidence.length === 0
            ? `${child.name} opened a session but did not answer any questions.`
            : `${child.name} answered ${evidence.length} question${evidence.length === 1 ? "" : "s"} and got ${right} right.`,
        worked_on: names.slice(0, 4),
        wins: right > 0 ? [`Got ${right} right without giving up.`] : [],
        struggles: missed.map((name) => `Missed some questions on ${name.toLowerCase()}.`),
        try_at_home: "This summary came from demo mode. Connect a Claude API key to get a real report.",
      },
      usage: NO_USAGE,
      model: "demo",
    };
  }
}
