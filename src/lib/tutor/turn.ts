/**
 * One turn of tutoring: the child says something, the tutor may report
 * evidence and read the learner model's advice, then replies.
 *
 * The conversation is append-only. Every message is stored exactly as it was
 * sent or received and replayed unchanged, which keeps the prompt cache warm
 * and the model's own reasoning valid from one request to the next.
 */

import { config } from "@/lib/config";
import * as repo from "@/lib/repo";
import { coreInstructions } from "./prompt";
import { costMicros, startOfMonth, type ModelUsage } from "./pricing";
import type { TutorModel, WireMessage } from "./model";
import { executeTool, type ToolContext, type TurnEvent } from "./tools";

/** Most model calls in one turn. A normal turn is one or two. */
const MAX_ROUNDS = 6;

const REDIRECT = "Hmm, that's not something I can help with. Let's get back to learning. What would you like to work on?";
const EMPTY_REPLY = "Sorry, I lost my train of thought. Could you say that again?";

export type ChildInput =
  /** Written by the app to open a sitting. Never shown to the child. */
  | { kind: "kickoff"; text: string }
  | { kind: "message"; text: string; image?: { mediaType: "image/jpeg" | "image/png" | "image/webp"; base64: string } }
  /** Nothing new to say: answer the message that is already waiting, after a failed turn. */
  | { kind: "retry" };

export interface TurnArgs {
  model: TutorModel;
  family: repo.Family;
  child: repo.Child;
  session: repo.TutorSession;
  input: ChildInput;
  emit: (event: TurnEvent) => void;
  signal?: AbortSignal;
  now?: () => number;
}

interface Block {
  type: string;
  text?: string;
  id?: string;
  name?: string;
  input?: unknown;
}

export function overBudget(familyId: string, now: number): boolean {
  return repo.spendSince(familyId, startOfMonth(now)) >= config.monthlyBudgetUsd * 1_000_000;
}

export function recordUsage(
  family: repo.Family,
  child: repo.Child,
  sessionId: string,
  purpose: repo.UsageEntry["purpose"],
  model: string,
  usage: ModelUsage,
): void {
  repo.addUsage({
    familyId: family.id,
    childId: child.id,
    sessionId,
    purpose,
    model,
    inputTokens: usage.inputTokens,
    cacheWriteTokens: usage.cacheWrite5mTokens + usage.cacheWrite1hTokens,
    cacheReadTokens: usage.cacheReadTokens,
    outputTokens: usage.outputTokens,
    costMicros: costMicros(model, usage),
  });
}

function userContent(input: Exclude<ChildInput, { kind: "retry" }>): unknown {
  if (input.kind === "kickoff" || !input.image) return [{ type: "text", text: input.text }];
  return [
    { type: "image", source: { type: "base64", media_type: input.image.mediaType, data: input.image.base64 } },
    { type: "text", text: input.text || "Here is a photo of what I'm working on." },
  ];
}

export async function runTurn(args: TurnArgs): Promise<void> {
  const { model, family, child, session, input, emit, signal } = args;
  const now = args.now ?? Date.now;

  if (overBudget(family.id, now())) {
    emit({
      type: "notice",
      kind: "budget",
      message: "You've done so much learning this month that we've reached this month's limit. Ask a grown-up to check the parent page. See you soon!",
    });
    emit({ type: "done" });
    return;
  }
  if (input.kind === "message" && repo.countChildMessages(session.id) >= config.maxChildMessagesPerSession) {
    emit({
      type: "notice",
      kind: "break",
      message: "That was a big session! Time for a break. Tap “I'm done” to finish, and start a fresh one when you're ready.",
    });
    emit({ type: "done" });
    return;
  }

  if (input.kind === "retry") {
    if (repo.listMessages(session.id).at(-1)?.role !== "user") {
      emit({ type: "done" });
      return;
    }
  } else {
    repo.appendMessage(session.id, {
      role: "user",
      content: userContent(input),
      displayText: input.kind === "message" ? input.text : "",
      hidden: input.kind === "kickoff",
    });
  }
  repo.touchTutorSession(session.id);

  const context: ToolContext = { child, session, states: repo.loadStates(child.id), emit, now };
  const core = coreInstructions();
  let saidSomething = false;
  let discarded = 0;

  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    const messages: WireMessage[] = repo.listMessages(session.id).map((message) => ({ role: message.role, content: message.content }));
    const reply = await model.reply({
      core,
      learner: session.learnerContext,
      messages,
      signal,
      demo: { child, focusSkillId: session.focusSkillId },
      onText: (delta) => {
        saidSomething = true;
        emit({ type: "text", delta });
      },
    });
    recordUsage(family, child, session.id, "tutor", reply.model, reply.usage);

    const content = reply.content as Block[];
    const text = content
      .filter((block) => block.type === "text")
      .map((block) => block.text ?? "")
      .join("");
    const calls = content.filter((block) => block.type === "tool_use");

    if (reply.stopReason === "schema_enforcement_failed") {
      // The reply is unusable and its tool calls must not run. Asking again usually works.
      discarded += 1;
      if (discarded > 1) throw new Error("The model's output did not match the tool schema twice in a row.");
      continue;
    }

    if (reply.stopReason === "refusal") {
      // Whatever was generated is discarded; the child gets a gentle redirect instead.
      repo.appendMessage(session.id, { role: "assistant", content: [{ type: "text", text: REDIRECT }], displayText: REDIRECT });
      emit({ type: "text", delta: saidSomething ? `\n\n${REDIRECT}` : REDIRECT });
      emit({ type: "done" });
      return;
    }

    if (reply.stopReason === "tool_use" && calls.length > 0) {
      repo.appendMessage(session.id, { role: "assistant", content: reply.content, displayText: text });
      const results = calls.map((call) => {
        const outcome = executeTool(context, call.name ?? "", call.input);
        return { type: "tool_result", tool_use_id: call.id, content: outcome.content, ...(outcome.isError ? { is_error: true } : {}) };
      });
      repo.appendMessage(session.id, { role: "user", content: results, hidden: true });
      // Text before and after a tool call lands in the same bubble.
      if (text) emit({ type: "text", delta: "\n\n" });
      continue;
    }

    if (calls.length > 0) {
      // A tool call cut off by a length limit or an early stop must not run, and
      // a call left unanswered would make the stored conversation invalid.
      throw new Error(`The model stopped with an unfinished tool call (${reply.stopReason}).`);
    }

    if (reply.stopReason === "pause_turn") {
      repo.appendMessage(session.id, { role: "assistant", content: reply.content, displayText: text });
      continue;
    }

    if (text.trim() === "") {
      if (!saidSomething) {
        repo.appendMessage(session.id, { role: "assistant", content: [{ type: "text", text: EMPTY_REPLY }], displayText: EMPTY_REPLY });
        emit({ type: "text", delta: EMPTY_REPLY });
      }
    } else {
      repo.appendMessage(session.id, { role: "assistant", content: reply.content, displayText: text });
    }
    repo.touchTutorSession(session.id);
    emit({ type: "done" });
    return;
  }

  throw new Error("The tutor kept calling tools without replying.");
}
