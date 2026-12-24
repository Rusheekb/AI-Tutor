import { config } from "@/lib/config";
import { HttpError, rateLimit, readJson, requireAuth, route } from "@/lib/http";
import * as repo from "@/lib/repo";
import { TurnBody, describeFailure, toChildInput } from "@/lib/tutor/requests";
import { tutorModel } from "@/lib/tutor/sessions";
import type { TurnEvent } from "@/lib/tutor/tools";
import { runTurn } from "@/lib/tutor/turn";

type Context = { params: Promise<{ id: string }> };

/** One turn at a time per sitting, or two replies would interleave in the stored conversation. */
const inFlight = new Set<string>();

export const POST = route<Context>(async (request, { params }) => {
  const auth = await requireAuth();
  const session = repo.getFamilyTutorSession(auth.family.id, (await params).id);
  const child = session && repo.getChild(auth.family.id, session.childId);
  if (!session || !child) throw new HttpError(404, "We couldn't find that session.");
  if (session.endedAt !== null) throw new HttpError(409, "That session has finished. Start a new one!");

  const input = toChildInput(await readJson(request, TurnBody));
  if (!input) throw new HttpError(400, "Type something first.");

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
