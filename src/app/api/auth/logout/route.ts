import { signOut } from "@/lib/auth";
import { json, route } from "@/lib/http";

export const POST = route(async () => {
  await signOut();
  return json({ ok: true });
});
