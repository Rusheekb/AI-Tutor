import { signIn, verifyAgainstDummy, verifyPassword } from "@/lib/auth";
import { HttpError, clientKey, json, rateLimit, readJson, route } from "@/lib/http";
import * as repo from "@/lib/repo";
import { Credentials } from "@/lib/validation";

export const POST = route(async (request) => {
  rateLimit(`login:${clientKey(request)}`, 10, 10 * 60_000);
  const { email, password } = await readJson(request, Credentials);
  const family = repo.getFamilyByEmail(email);
  if (!family) await verifyAgainstDummy(password);
  if (!family || !(await verifyPassword(password, family.passwordHash))) {
    throw new HttpError(401, "That email and password don't match.");
  }
  await signIn(family.id);
  return json({ ok: true });
});
