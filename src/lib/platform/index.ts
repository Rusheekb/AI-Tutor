/**
 * Everything that differs between running on a server and running in a
 * browser tab: the database file, credentials and the Claude client.
 *
 * This is the server version. The static build for GitHub Pages swaps in
 * `./browser.ts`, which exports the same names.
 */

import Anthropic from "@anthropic-ai/sdk";
import Database from "better-sqlite3";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { SqlDatabase } from "./types";

export type { SqlDatabase, SqlStatement } from "./types";

/** A setting from the environment. */
export function env(name: string): string | undefined {
  return process.env[name];
}

/** True when the Anthropic SDK would find credentials on its own. */
export function hasCredentials(): boolean {
  if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_PROFILE) return true;
  // `ant auth login` stores a profile here, which the SDK reads automatically.
  return fs.existsSync(path.join(os.homedir(), ".config", "anthropic"));
}

export function databasePath(): string {
  return process.env.DATABASE_PATH || path.join(process.cwd(), "data", "tutor.db");
}

export function openDatabase(file: string): SqlDatabase {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const connection = new Database(file);
  connection.pragma("journal_mode = WAL");
  connection.pragma("foreign_keys = ON");
  connection.pragma("busy_timeout = 5000");
  return {
    prepare: (sql) => connection.prepare(sql),
    exec: (sql) => connection.exec(sql),
    transaction: (fn) => connection.transaction(fn) as unknown as typeof fn,
    close: () => void connection.close(),
  };
}

let client: Anthropic | undefined;

/** Created on first use. Credentials come from the environment or an `ant auth login` profile. */
export function anthropic(): Anthropic {
  client ??= new Anthropic();
  return client;
}
