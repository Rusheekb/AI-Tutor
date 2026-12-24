/** What a turn request looks like and how a failed turn is explained, shared by the server route and the browser build. */

import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { config } from "@/lib/config";
import type { ChildInput } from "./turn";

export const TurnBody = z.union([
  // Answer the message that is already waiting: the app's opener, or a turn that failed.
  z.object({ resume: z.literal(true) }),
  z.object({
    text: z.string().trim().max(config.maxMessageChars),
    image: z
      .object({
        mediaType: z.enum(["image/jpeg", "image/png", "image/webp"]),
        // Base64 is four characters for every three bytes.
        base64: z
          .string()
          .regex(/^[A-Za-z0-9+/]+=*$/)
          .max(Math.ceil((config.maxImageBytes * 4) / 3)),
      })
      .optional(),
  }),
]);

/** Null when the child sent nothing at all. */
export function toChildInput(body: z.infer<typeof TurnBody>): ChildInput | null {
  if ("resume" in body) return { kind: "retry" };
  if (body.text === "" && !body.image) return null;
  return { kind: "message", text: body.text, image: body.image };
}

export function describeFailure(error: unknown): string {
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
    return `${config.tutorName} isn't set up properly yet. Please ask a grown-up to check.`;
  }
  if (error instanceof Anthropic.RateLimitError || error instanceof Anthropic.InternalServerError) {
    return `${config.tutorName} is very busy right now. Try again in a moment.`;
  }
  return `${config.tutorName} lost the thread for a moment. Try again.`;
}
