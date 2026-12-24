import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { config } from "./config";
import * as repo from "./repo";

const COOKIE = "juniper_session";
const SESSION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const KEY_LENGTH = 64;
const SCRYPT_COST = 1 << 15;

function derive(password: string, salt: Buffer, cost: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_LENGTH, { N: cost, r: 8, p: 1, maxmem: 256 * cost * 8 }, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, SCRYPT_COST);
  return `scrypt$${SCRYPT_COST}$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, cost, salt, key] = stored.split("$");
  if (scheme !== "scrypt" || !cost || !salt || !key) return false;
  const expected = Buffer.from(key, "base64url");
  const actual = await derive(password, Buffer.from(salt, "base64url"), Number(cost));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/** A hash to compare against when the account does not exist, so timing does not reveal that. */
const DUMMY_HASH = hashPassword(randomBytes(16).toString("hex"));

export async function verifyAgainstDummy(password: string): Promise<void> {
  await verifyPassword(password, await DUMMY_HASH);
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export interface Auth {
  family: repo.Family;
  tokenHash: string;
  /** True while the grown-up areas are open on this device. */
  parentUnlocked: boolean;
}

/** Who is signed in on this request, if anyone. */
export async function getAuth(): Promise<Auth | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const tokenHash = hashToken(token);
  const session = repo.getAuthSession(tokenHash);
  const now = Date.now();
  if (!session || session.expiresAt < now) return null;
  const family = repo.getFamily(session.familyId);
  if (!family) return null;
  return { family, tokenHash, parentUnlocked: session.parentUnlockedUntil > now };
}

/** Start a signed-in session with the grown-up areas open. Route handlers only. */
export async function signIn(familyId: string): Promise<void> {
  const now = Date.now();
  const token = randomBytes(32).toString("base64url");
  const expiresAt = now + SESSION_DAYS * DAY_MS;
  repo.deleteExpiredAuthSessions(now);
  repo.createAuthSession(hashToken(token), familyId, expiresAt, now + config.parentUnlockMinutes * 60_000);
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(expiresAt),
  });
}

export async function signOut(): Promise<void> {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (token) repo.deleteAuthSession(hashToken(token));
  store.delete(COOKIE);
}

export function unlockParent(auth: Auth): void {
  repo.setParentUnlockedUntil(auth.tokenHash, Date.now() + config.parentUnlockMinutes * 60_000);
}

/** Called when a child starts learning, so they cannot wander into the grown-up areas. */
export function lockParent(auth: Auth): void {
  repo.setParentUnlockedUntil(auth.tokenHash, 0);
}
