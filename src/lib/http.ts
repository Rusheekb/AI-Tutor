import type { z } from "zod";
import { getAuth, type Auth } from "./auth";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
  ) {
    super(message);
  }
}

export function json(data: unknown, status = 200): Response {
  return Response.json(data, { status });
}

/**
 * Reject writes that did not come from our own pages. Together with the
 * SameSite cookie this closes cross-site request forgery.
 */
export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (!origin) return;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new HttpError(403, "Bad origin");
  }
  if (originHost !== host) throw new HttpError(403, "Bad origin");
}

export async function readJson<T extends z.ZodType>(request: Request, schema: T): Promise<z.infer<T>> {
  if (!request.headers.get("content-type")?.includes("application/json")) {
    throw new HttpError(415, "Expected JSON");
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new HttpError(400, "That request could not be read.");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message ?? "Something in that request was not right.");
  }
  return parsed.data;
}

export async function requireAuth(): Promise<Auth> {
  const auth = await getAuth();
  if (!auth) throw new HttpError(401, "Please sign in.");
  return auth;
}

export async function requireParent(): Promise<Auth> {
  const auth = await requireAuth();
  if (!auth.parentUnlocked) throw new HttpError(403, "Enter your password to continue.", "parent_locked");
  return auth;
}

/** Wrap a route handler: same-origin check on writes, and errors as JSON. */
export function route<Context>(
  handler: (request: Request, context: Context) => Promise<Response>,
): (request: Request, context: Context) => Promise<Response> {
  return async (request, context) => {
    try {
      if (request.method !== "GET" && request.method !== "HEAD") assertSameOrigin(request);
      return await handler(request, context);
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message, code: error.code }, error.status);
      console.error(error);
      return json({ error: "Something went wrong on our side. Please try again." }, 500);
    }
  };
}

// A small in-memory limiter. One process only; put a shared store behind this
// before running more than one instance.
const buckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(key: string, limit: number, windowMs: number): void {
  const now = Date.now();
  if (buckets.size > 10_000) {
    for (const [name, bucket] of buckets) if (bucket.resetAt < now) buckets.delete(name);
  }
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt < now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  bucket.count += 1;
  if (bucket.count > limit) throw new HttpError(429, "That was a lot of tries. Please wait a minute and try again.");
}

export function clientKey(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}
