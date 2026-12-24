import { z } from "zod";
import { signOut, verifyPassword } from "@/lib/auth";
import { HttpError, json, readJson, requireParent, route } from "@/lib/http";
import * as repo from "@/lib/repo";

/** Delete the account and everything stored under it. */
export const DELETE = route(async (request) => {
  const auth = await requireParent();
  const { password } = await readJson(request, z.object({ password: z.string().max(200) }));
  if (!(await verifyPassword(password, auth.family.passwordHash))) throw new HttpError(401, "That password isn't right.");
  await signOut();
  repo.deleteFamily(auth.family.id);
  return json({ ok: true });
});
