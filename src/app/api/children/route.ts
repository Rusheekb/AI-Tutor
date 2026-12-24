import { HttpError, json, readJson, requireParent, route } from "@/lib/http";
import * as repo from "@/lib/repo";
import { ChildInput } from "@/lib/validation";

const MAX_CHILDREN = 6;

export const POST = route(async (request) => {
  const auth = await requireParent();
  const input = await readJson(request, ChildInput);
  if (repo.listChildren(auth.family.id).length >= MAX_CHILDREN) throw new HttpError(400, `A family can have up to ${MAX_CHILDREN} learners.`);
  const child = repo.createChild(auth.family.id, input);
  return json({ id: child.id });
});
