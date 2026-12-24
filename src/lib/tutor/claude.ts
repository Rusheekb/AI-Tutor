import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { config } from "@/lib/config";
import { getSkill, gradeLabel } from "@/lib/curriculum";
import type { ModelUsage } from "./pricing";
import { SummarySchema, type Reply, type ReplyRequest, type SummaryReply, type SummaryRequest, type TutorModel } from "./model";
import { TOOLS } from "./tools";

// A tutoring reply is a few sentences, but thinking counts toward this too.
const REPLY_MAX_TOKENS = 16_000;
const SUMMARY_MAX_TOKENS = 16_000;

type AnyUsage = {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  cache_creation?: { ephemeral_5m_input_tokens?: number | null; ephemeral_1h_input_tokens?: number | null } | null;
};

function toUsage(usage: AnyUsage): ModelUsage {
  const written = usage.cache_creation_input_tokens ?? 0;
  const oneHour = usage.cache_creation?.ephemeral_1h_input_tokens ?? 0;
  const fiveMinutes = usage.cache_creation?.ephemeral_5m_input_tokens ?? Math.max(0, written - oneHour);
  return {
    inputTokens: usage.input_tokens,
    cacheWrite5mTokens: fiveMinutes,
    cacheWrite1hTokens: oneHour,
    cacheReadTokens: usage.cache_read_input_tokens ?? 0,
    outputTokens: usage.output_tokens,
  };
}

export class ClaudeModel implements TutorModel {
  private client: Anthropic | undefined;

  /** Created on first use. Credentials come from the environment or an `ant auth login` profile. */
  private get api(): Anthropic {
    this.client ??= new Anthropic();
    return this.client;
  }

  async reply(request: ReplyRequest): Promise<Reply> {
    for (let attempt = 0; ; attempt += 1) {
      let streamed = false;
      const stream = this.api.beta.messages.stream(
        {
          model: config.model,
          max_tokens: REPLY_MAX_TOKENS,
          output_config: { effort: config.effort },
          // If the model declines a request, let the API retry it on its default fallback model.
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          // Three cache breakpoints: instructions shared by every family, this
          // child's context, and (automatically) the conversation so far.
          cache_control: { type: "ephemeral" },
          system: [
            { type: "text", text: request.core, cache_control: { type: "ephemeral", ttl: "1h" } },
            { type: "text", text: request.learner, cache_control: { type: "ephemeral" } },
          ],
          tools: TOOLS,
          messages: request.messages as Anthropic.Beta.BetaMessageParam[],
        },
        { signal: request.signal },
      );
      stream.on("text", (delta) => {
        streamed = true;
        request.onText(delta);
      });

      try {
        const message = await stream.finalMessage();
        return {
          content: message.content,
          stopReason: message.stop_reason,
          usage: toUsage(message.usage),
          model: message.model,
        };
      } catch (error) {
        // Tool input the SDK could not parse, or a dropped connection, is worth
        // one more try, but not once the child has started reading a reply.
        const retryable = !(error instanceof Anthropic.APIError) && !request.signal?.aborted && !streamed;
        if (!retryable || attempt >= 2) throw error;
      }
    }
  }

  async summarize(request: SummaryRequest): Promise<SummaryReply> {
    const { child, transcript, evidence } = request;
    const log = evidence
      .map((item) => {
        const subject = item.skillId ? (getSkill(item.skillId)?.name ?? item.skillId) : (item.topic ?? "other");
        return `- ${subject}: ${item.outcome}${item.misconception ? ` (misconception: ${item.misconception})` : ""}`;
      })
      .join("\n");

    const response = await this.api.messages.parse({
      model: config.model,
      max_tokens: SUMMARY_MAX_TOKENS,
      output_config: { effort: "low", format: zodOutputFormat(SummarySchema) },
      system:
        "You write short, honest session reports for the parent of a child who has just worked with an AI tutor. Write for a busy parent with no teaching background: plain words, specific, no jargon, no percentages, no skill codes. Be accurate about difficulties without being alarming, and never pad. Base everything on the transcript and the tutor's log; if the session was too short to say much, say little.",
      messages: [
        {
          role: "user",
          content: `The child is ${child.name}, ${gradeLabel(child.grade)}.\n\n<tutor_log>\n${log || "(nothing logged)"}\n</tutor_log>\n\n<transcript>\n${transcript}\n</transcript>\n\nWrite the report for ${child.name}'s parent.`,
        },
      ],
    });

    const usage = toUsage(response.usage);
    if (response.stop_reason !== "end_turn" || !response.parsed_output) {
      return { summary: null, usage, model: response.model };
    }
    return { summary: response.parsed_output, usage, model: response.model };
  }
}
