/**
 * The browser version of `./index.ts`, used by the static build for GitHub
 * Pages. There is no server: the database is SQLite compiled to WebAssembly,
 * saved in this browser's IndexedDB, and the Claude API is called straight
 * from the page with a key the parent saves on this device.
 */

import Anthropic from "@anthropic-ai/sdk";
import type { SqlDatabase, SqlStatement } from "./types";

export type { SqlDatabase, SqlStatement } from "./types";

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const KEY_ITEM = "juniper.apiKey";
const IDB_NAME = "juniper";
const IDB_STORE = "files";
const IDB_KEY = "tutor.db";

// The parts of sql.js this file uses.
interface RawStatement {
  bind(params: unknown[]): boolean;
  step(): boolean;
  getAsObject(): Record<string, unknown>;
  free(): boolean;
}
interface RawDatabase {
  run(sql: string, params?: unknown[]): unknown;
  exec(sql: string): unknown;
  prepare(sql: string): RawStatement;
  export(): Uint8Array;
  close(): void;
}
interface SqlJs {
  Database: new (data?: Uint8Array) => RawDatabase;
}
declare global {
  interface Window {
    initSqlJs?: (options: { locateFile: (file: string) => string }) => Promise<SqlJs>;
  }
}

// Settings

export function env(_name: string): string | undefined {
  return undefined;
}

export function apiKey(): string | null {
  if (typeof localStorage === "undefined") return null;
  return localStorage.getItem(KEY_ITEM);
}

export function setApiKey(key: string | null): void {
  if (key) localStorage.setItem(KEY_ITEM, key);
  else localStorage.removeItem(KEY_ITEM);
  client = undefined;
}

export function hasCredentials(): boolean {
  return Boolean(apiKey());
}

export function databasePath(): string {
  return "this-browser";
}

let client: { key: string; api: Anthropic } | undefined;

export function anthropic(): Anthropic {
  const key = apiKey();
  if (!key) throw new Error("No Claude API key is saved on this device.");
  if (client?.key !== key) client = { key, api: new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true }) };
  return client.api;
}

// Storage of the database file

function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(IDB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(IDB_STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function idbRun<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await idb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(IDB_STORE, mode);
      const request = work(transaction.objectStore(IDB_STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

// The database

let sqlJs: SqlJs | undefined;
let raw: RawDatabase | undefined;
let savePending = false;
let inTransaction = false;

function save(): void {
  if (!savePending || !raw) return;
  savePending = false;
  const bytes = raw.export();
  // Exporting reopens the file, which turns this back off.
  raw.exec("PRAGMA foreign_keys = ON");
  void idbRun("readwrite", (store) => store.put(bytes, IDB_KEY)).catch((error) => console.error("Could not save progress on this device", error));
}

/**
 * Saves as soon as the statements running right now have finished, so a
 * burst of writes costs one save and nothing waits on a timer: a tab can be
 * closed or reloaded at any moment.
 */
function changed(): void {
  if (inTransaction || savePending) return;
  savePending = true;
  queueMicrotask(save);
}

function connection(): RawDatabase {
  if (!raw) throw new Error("The database is not loaded yet. Await ready() first.");
  return raw;
}

function rows(sql: string, params: unknown[], limit: number): Record<string, unknown>[] {
  const statement = connection().prepare(sql);
  try {
    statement.bind(params.map((value) => (value === undefined ? null : value)));
    const found: Record<string, unknown>[] = [];
    while (found.length < limit && statement.step()) found.push(statement.getAsObject());
    return found;
  } finally {
    statement.free();
  }
}

const database: SqlDatabase = {
  prepare(sql: string): SqlStatement {
    return {
      run: (...params) => {
        connection().run(
          sql,
          params.map((value) => (value === undefined ? null : value)),
        );
        changed();
      },
      get: (...params) => rows(sql, params, 1)[0],
      all: (...params) => rows(sql, params, Infinity),
    };
  },
  exec(sql: string) {
    connection().exec(sql);
    changed();
  },
  transaction(fn) {
    return (...args) => {
      if (inTransaction) return fn(...args);
      connection().exec("BEGIN");
      inTransaction = true;
      try {
        const result = fn(...args);
        connection().exec("COMMIT");
        return result;
      } catch (error) {
        connection().exec("ROLLBACK");
        throw error;
      } finally {
        inTransaction = false;
        changed();
      }
    };
  },
  // The tab owns the one connection for as long as it is open.
  close() {},
};

export function openDatabase(_file: string): SqlDatabase {
  connection();
  return database;
}

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("The app could not finish loading. Check your connection and reload the page."));
    document.head.appendChild(script);
  });
}

let loading: Promise<void> | undefined;

/** Loads SQLite and this device's saved data. Await it before touching the database. */
export function ready(): Promise<void> {
  loading ??= (async () => {
    if (!window.initSqlJs) await loadScript(`${BASE_PATH}/sqljs/sql-wasm.js`);
    sqlJs = await window.initSqlJs!({ locateFile: (file) => `${BASE_PATH}/sqljs/${file}` });
    const saved = await idbRun<Uint8Array | undefined>("readonly", (store) => store.get(IDB_KEY));
    raw = new sqlJs.Database(saved);
    raw.exec("PRAGMA foreign_keys = ON");
  })().catch((error: unknown) => {
    loading = undefined;
    throw error;
  });
  return loading;
}

/** Removes every learner, session and setting stored in this browser. */
export async function eraseEverything(): Promise<void> {
  savePending = false;
  setApiKey(null);
  await idbRun("readwrite", (store) => store.delete(IDB_KEY));
  if (sqlJs) {
    raw?.close();
    raw = new sqlJs.Database();
    raw.exec("PRAGMA foreign_keys = ON");
  }
}
