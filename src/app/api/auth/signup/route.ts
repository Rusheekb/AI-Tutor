import { hashPassword, signIn } from "@/lib/auth";
import { HttpError, clientKey, json, rateLimit, readJson, route } from "@/lib/http";
import * as repo from "@/lib/repo";
import { Credentials } from "@/lib/validation";

export const POST = route(async (request) => {
  rateLimit(`signup:${clientKey(request)}`, 10, 60 * 60_000);
  const { email, password } = await readJson(request, Credentials);
  if (repo.getFamilyByEmail(email)) throw new HttpError(409, "There is already an account with that email. Try signing in.");
  const family = repo.createFamily(email, await hashPassword(password));
  await signIn(family.id);
  return json({ ok: true });
});
