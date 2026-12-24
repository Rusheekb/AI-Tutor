import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const EFFORTS = ["low", "medium", "high"] as const;
export type Effort = (typeof EFFORTS)[number];

function effort(): Effort {
  const value = process.env.TUTOR_EFFORT;
  return EFFORTS.includes(value as Effort) ? (value as Effort) : "low";
}

function positiveNumber(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/** True when the Anthropic SDK would find credentials on its own. */
function hasCredentials(): boolean {
  if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_PROFILE) return true;
  // `ant auth login` stores a profile here, which the SDK reads automatically.
  return fs.existsSync(path.join(os.homedir(), ".config", "anthropic"));
}

export const config = {
  /** The tutor's name, as children see it. */
  tutorName: "Juni",
  productName: "Juniper",
  get model(): string {
    return process.env.TUTOR_MODEL || "claude-opus-5-6";
  },
  get effort(): Effort {
    return effort();
  },
  /** Most a family may cost in model usage per calendar month. */
  get monthlyBudgetUsd(): number {
    return positiveNumber(process.env.MONTHLY_BUDGET_USD, 10);
  },
  get databasePath(): string {
    return process.env.DATABASE_PATH || path.join(process.cwd(), "data", "tutor.db");
  },
  /** Scripted tutor, no model calls. On when asked for or when there are no credentials. */
  get demo(): boolean {
    return process.env.TUTOR_DEMO === "1" || !hasCredentials();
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
