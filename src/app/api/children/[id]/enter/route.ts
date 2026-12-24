import { lockParent } from "@/lib/auth";
import { HttpError, json, requireAuth, route } from "@/lib/http";
import * as repo from "@/lib/repo";

type Context = { params: Promise<{ id: string }> };

/** A child is about to start learning: close the grown-up areas on this device. */
export const POST = route<Context>(async (_request, { params }) => {
  const auth = await requireAuth();
  const child = repo.getChild(auth.family.id, (await params).id);
  if (!child) throw new HttpError(404, "We couldn't find that learner.");
  lockParent(auth);
  return json({ ok: true });
});
