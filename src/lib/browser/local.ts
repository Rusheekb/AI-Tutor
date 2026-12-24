/** The one family that lives in this browser. The static build has no accounts. */

import * as repo from "@/lib/repo";

const LOCAL_FAMILY = "this-device";

export { ready } from "@/lib/platform/browser";

/** Call after `ready()`. */
export function localFamily(): repo.Family {
  return repo.getFamilyByEmail(LOCAL_FAMILY) ?? repo.createFamily(LOCAL_FAMILY, "");
}

export const REFRESH_EVENT = "juniper:refresh";
