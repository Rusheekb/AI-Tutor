import { z } from "zod";
import { HttpError, json, readJson, requireParent, route } from "@/lib/http";
import * as repo from "@/lib/repo";

type Context = { params: Promise<{ id: string }> };

/** Mark a note from the tutor as seen. */
export const POST = route<Context>(async (request, { params }) => {
  const auth = await requireParent();
  const { childId } = await readJson(request, z.object({ childId: z.string() }));
  const child = repo.getChild(auth.family.id, childId);
  if (!child) throw new HttpError(404, "We couldn't find that learner.");
  repo.acknowledgeFlag(child.id, (await params).id);
  return json({ ok: true });
});
