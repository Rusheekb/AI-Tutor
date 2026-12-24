import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { config } from "@/lib/config";
import { HttpError, rateLimit, readJson, requireAuth, route } from "@/lib/http";
import * as repo from "@/lib/repo";
import { tutorModel } from "@/lib/tutor/sessions";
import type { TurnEvent } from "@/lib/tutor/tools";
import { runTurn, type ChildInput } from "@/lib/tutor/turn";

type Context = { params: Promise<{ id: string }> };

const Body = z.union([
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

/** One turn at a time per sitting, or two replies would interleave in the stored conversation. */
const inFlight = new Set<string>();

function describeFailure(error: unknown): string {
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
    return `${config.tutorName} isn't set up properly yet. Please ask a grown-up to check.`;
  }
  if (error instanceof Anthropic.RateLimitError || error instanceof Anthropic.InternalServerError) {
    return `${config.tutorName} is very busy right now. Try again in a moment.`;
  }
  return `${config.tutorName} lost the thread for a moment. Try again.`;
}

export const POST = route<Context>(async (request, { params }) => {
  const auth = await requireAuth();
  const session = repo.getFamilyTutorSession(auth.family.id, (await params).id);
  const child = session && repo.getChild(auth.family.id, session.childId);
  if (!session || !child) throw new HttpError(404, "We couldn't find that session.");
  if (session.endedAt !== null) throw new HttpError(409, "That session has finished. Start a new one!");

  const body = await readJson(request, Body);
  let input: ChildInput;
  if ("resume" in body) input = { kind: "retry" };
  else {
    if (body.text === "" && !body.image) throw new HttpError(400, "Type something first.");
    input = { kind: "message", text: body.text, image: body.image };
  }

  rateLimit(`turn:${auth.family.id}`, 30, 60_000);
  if (inFlight.has(session.id)) throw new HttpError(409, `${config.tutorName} is still answering. One moment!`);
  inFlight.add(session.id);

  const abort = new AbortController();
  const encoder = new TextEncoder();
  let open = true;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const emit = (event: TurnEvent) => {
        if (open) controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      };
      runTurn({ model: tutorModel(), family: auth.family, child, session, input, emit, signal: abort.signal })
        .catch((error: unknown) => {
          if (abort.signal.aborted) return;
          console.error("Tutoring turn failed", error);
          emit({ type: "notice", kind: "error", message: describeFailure(error) });
          emit({ type: "done" });
        })
        .finally(() => {
          inFlight.delete(session.id);
          if (open) controller.close();
          open = false;
        });
    },
    cancel() {
      // The child closed the page: stop generating.
      open = false;
      abort.abort();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
});
