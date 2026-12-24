import { z } from "zod";
import { unlockParent, verifyPassword } from "@/lib/auth";
import { HttpError, json, rateLimit, readJson, requireAuth, route } from "@/lib/http";

/** Re-enter the account password to open the grown-up areas on this device. */
export const POST = route(async (request) => {
  const auth = await requireAuth();
  rateLimit(`unlock:${auth.family.id}`, 8, 10 * 60_000);
  const { password } = await readJson(request, z.object({ password: z.string().max(200) }));
  if (!(await verifyPassword(password, auth.family.passwordHash))) throw new HttpError(401, "That password isn't right.");
  unlockParent(auth);
  return json({ ok: true });
});
