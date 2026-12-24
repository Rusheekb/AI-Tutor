import { HttpError, json, requireAuth, route } from "@/lib/http";
import * as repo from "@/lib/repo";
import { closeSession } from "@/lib/tutor/sessions";

type Context = { params: Promise<{ id: string }> };

export const POST = route<Context>(async (_request, { params }) => {
  const auth = await requireAuth();
  const session = repo.getFamilyTutorSession(auth.family.id, (await params).id);
  const child = session && repo.getChild(auth.family.id, session.childId);
  if (!session || !child) throw new HttpError(404, "We couldn't find that session.");
  await closeSession(auth.family, child, session);
  return json({ ok: true });
});
