import { HttpError, json, readJson, requireParent, route } from "@/lib/http";
import * as repo from "@/lib/repo";
import { ChildInput } from "@/lib/validation";

type Context = { params: Promise<{ id: string }> };

export const PATCH = route<Context>(async (request, { params }) => {
  const auth = await requireParent();
  const child = repo.getChild(auth.family.id, (await params).id);
  if (!child) throw new HttpError(404, "We couldn't find that learner.");
  repo.updateChild(child, await readJson(request, ChildInput));
  return json({ ok: true });
});

/** Removes the learner and everything recorded about them. */
export const DELETE = route<Context>(async (_request, { params }) => {
  const auth = await requireParent();
  const child = repo.getChild(auth.family.id, (await params).id);
  if (!child) throw new HttpError(404, "We couldn't find that learner.");
  repo.deleteChild(child);
  return json({ ok: true });
});
