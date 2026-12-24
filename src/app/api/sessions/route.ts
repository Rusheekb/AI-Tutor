import { z } from "zod";
import { HttpError, json, rateLimit, readJson, requireAuth, route } from "@/lib/http";
import * as repo from "@/lib/repo";
import { closeSession, openSession } from "@/lib/tutor/sessions";
import { MODES } from "@/lib/validation";

const Body = z.object({ childId: z.string(), mode: z.enum(MODES) });

export const POST = route(async (request) => {
  const auth = await requireAuth();
  rateLimit(`sessions:${auth.family.id}`, 20, 10 * 60_000);
  const { childId, mode } = await readJson(request, Body);
  const child = repo.getChild(auth.family.id, childId);
  if (!child) throw new HttpError(404, "We couldn't find that learner.");

  // One sitting at a time. Earlier ones are finished and reported in the background.
  for (const open of repo.listOpenTutorSessions(child.id)) {
    void closeSession(auth.family, child, open).catch((error) => console.error(error));
  }
  const session = openSession(child, mode);
  return json({ sessionId: session.id, focusSkillId: session.focusSkillId });
});
