/**
 * The seam between the tutoring loop and whatever answers it: Claude in
 * production, a scripted stand-in for demos and tests.
 */

import { z } from "zod";
import type { Child, EvidenceRow, SessionSummary } from "@/lib/repo";
import type { ModelUsage } from "./pricing";

/** One message as the Messages API takes it. Content is stored and replayed untouched. */
export interface WireMessage {
  role: "user" | "assistant";
  content: unknown;
}

export interface ReplyRequest {
  /** Shared instructions, cached across every child. */
  core: string;
  /** This child's context, frozen for the sitting. */
  learner: string;
  messages: WireMessage[];
  onText: (delta: string) => void;
  signal?: AbortSignal;
  /** Only the scripted stand-in reads this. */
  demo: { child: Child; focusSkillId: string | null };
}

export interface Reply {
  /** Content blocks exactly as returned, including thinking and tool calls. */
  content: unknown[];
  stopReason: string | null;
  usage: ModelUsage;
  model: string;
}

export const SummarySchema = z.object({
  headline: z.string().describe("One sentence a parent can read in five seconds: what the child did and how it went."),
  worked_on: z.array(z.string()).describe("The topics covered, in plain words. One to four items."),
  wins: z.array(z.string()).describe("Specific things the child did well or newly understood. Empty if none."),
  struggles: z.array(z.string()).describe("Specific things the child found hard, including any misconception, in plain words. Empty if none."),
  try_at_home: z.string().describe("One small, concrete thing the parent could do with the child this week. Two sentences at most."),
});

export interface SummaryRequest {
  child: Child;
  transcript: string;
  evidence: EvidenceRow[];
}

export interface SummaryReply {
  summary: SessionSummary | null;
  usage: ModelUsage;
  model: string;
}

export interface TutorModel {
  reply(request: ReplyRequest): Promise<Reply>;
  summarize(request: SummaryRequest): Promise<SummaryReply>;
}
