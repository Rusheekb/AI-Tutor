import { openDatabase, type SqlDatabase } from "@/lib/platform";
import { config } from "./config";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS families (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_sessions (
  token_hash TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  parent_unlocked_until INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS children (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  grade INTEGER NOT NULL,
  interests TEXT NOT NULL DEFAULT '',
  avatar TEXT NOT NULL DEFAULT 'fox',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS children_family ON children(family_id);

CREATE TABLE IF NOT EXISTS skill_states (
  child_id TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  skill_id TEXT NOT NULL,
  p_known REAL NOT NULL,
  attempts INTEGER NOT NULL,
  successes INTEGER NOT NULL,
  streak INTEGER NOT NULL,
  last_practiced_at INTEGER,
  PRIMARY KEY (child_id, skill_id)
);

CREATE TABLE IF NOT EXISTS tutor_sessions (
  id TEXT PRIMARY KEY,
  child_id TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  mode TEXT NOT NULL,
  focus_skill_id TEXT,
  learner_context TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  last_active_at INTEGER NOT NULL,
  ended_at INTEGER,
  summary_json TEXT
);
CREATE INDEX IF NOT EXISTS tutor_sessions_child ON tutor_sessions(child_id, started_at);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES tutor_sessions(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  role TEXT NOT NULL,
  content_json TEXT NOT NULL,
  display_text TEXT NOT NULL DEFAULT '',
  hidden INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  UNIQUE (session_id, seq)
);

CREATE TABLE IF NOT EXISTS evidence (
  id TEXT PRIMARY KEY,
  child_id TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  session_id TEXT REFERENCES tutor_sessions(id) ON DELETE SET NULL,
  skill_id TEXT,
  topic TEXT,
  outcome TEXT NOT NULL,
  misconception TEXT,
  p_before REAL,
  p_after REAL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS evidence_child ON evidence(child_id, created_at);

CREATE TABLE IF NOT EXISTS learner_notes (
  id TEXT PRIMARY KEY,
  child_id TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  note TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS learner_notes_child ON learner_notes(child_id, created_at);

CREATE TABLE IF NOT EXISTS flags (
  id TEXT PRIMARY KEY,
  child_id TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  session_id TEXT REFERENCES tutor_sessions(id) ON DELETE SET NULL,
  severity TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  acknowledged_at INTEGER
);
CREATE INDEX IF NOT EXISTS flags_child ON flags(child_id, created_at);

CREATE TABLE IF NOT EXISTS usage (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  child_id TEXT,
  session_id TEXT,
  purpose TEXT NOT NULL,
  model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL,
  cache_write_tokens INTEGER NOT NULL,
  cache_read_tokens INTEGER NOT NULL,
  output_tokens INTEGER NOT NULL,
  cost_micros INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS usage_family ON usage(family_id, created_at);
`;

const globalForDb = globalThis as unknown as { __tutorDb?: SqlDatabase; __tutorDbPath?: string };

/** One connection per process, surviving dev-server hot reloads. */
export function db(): SqlDatabase {
  const file = config.databasePath;
  if (globalForDb.__tutorDb && globalForDb.__tutorDbPath === file) return globalForDb.__tutorDb;
  globalForDb.__tutorDb?.close();
  const connection = openDatabase(file);
  connection.exec(SCHEMA);
  globalForDb.__tutorDb = connection;
  globalForDb.__tutorDbPath = file;
  return connection;
}

/** Drop the connection so the next call opens the database afresh. */
export function resetDb(): void {
  globalForDb.__tutorDb?.close();
  globalForDb.__tutorDb = undefined;
  globalForDb.__tutorDbPath = undefined;
}
