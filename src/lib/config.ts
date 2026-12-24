import { databasePath, env, hasCredentials } from "@/lib/platform";

const EFFORTS = ["low", "medium", "high"] as const;
export type Effort = (typeof EFFORTS)[number];

function effort(): Effort {
  const value = env("TUTOR_EFFORT");
  return EFFORTS.includes(value as Effort) ? (value as Effort) : "low";
}

function positiveNumber(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export const config = {
  /** The tutor's name, as children see it. */
  tutorName: "Juni",
  productName: "Juniper",
  get model(): string {
    return env("TUTOR_MODEL") || "claude-opus-5-6";
  },
  get effort(): Effort {
    return effort();
  },
  /** Most a family may cost in model usage per calendar month. */
  get monthlyBudgetUsd(): number {
    return positiveNumber(env("MONTHLY_BUDGET_USD"), 10);
  },
  get databasePath(): string {
    return databasePath();
  },
  /** Scripted tutor, no model calls. On when asked for or when there are no credentials. */
  get demo(): boolean {
    return env("TUTOR_DEMO") === "1" || !hasCredentials();
  },
  /** A sitting longer than this is closed and summarised; the next visit starts fresh. */
  sessionIdleMinutes: 45,
  /** How long the grown-up areas stay open after the password is entered. */
  parentUnlockMinutes: 20,
  maxMessageChars: 2000,
  maxImageBytes: 3 * 1024 * 1024,
  /** A child gets a break and a fresh start after this many of their own messages. */
  maxChildMessagesPerSession: 80,
};
