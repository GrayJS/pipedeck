import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { getConfig } from "@/lib/config";
import { logger } from "@/lib/logger";
import { runMigrations } from "./migrations";

const globalForDb = globalThis as typeof globalThis & {
  __pipedeckSqlite?: DatabaseSync;
};

export function getDb(): DatabaseSync {
  if (globalForDb.__pipedeckSqlite) return globalForDb.__pipedeckSqlite;

  const config = getConfig();
  fs.mkdirSync(config.DATA_DIR, { recursive: true });

  const sqlite = new DatabaseSync(config.dbPath);
  sqlite.exec("PRAGMA journal_mode = WAL;");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  sqlite.exec("PRAGMA busy_timeout = 5000;");

  const appliedCount = runMigrations(sqlite);
  globalForDb.__pipedeckSqlite = sqlite;

  logger.info({ dbPath: config.dbPath, appliedCount }, "SQLite (node:sqlite) ready in WAL mode");
  return sqlite;
}

export function checkDbHealth(): boolean {
  try {
    const sqlite = getDb();
    const row = sqlite.prepare("SELECT 1 AS ok").get() as { ok: number } | undefined;
    return row?.ok === 1;
  } catch (err) {
    logger.error({ err }, "SQLite health check failed");
    return false;
  }
}

export function closeDbForTest(): void {
  if (globalForDb.__pipedeckSqlite) {
    globalForDb.__pipedeckSqlite.close();
    delete globalForDb.__pipedeckSqlite;
  }
}
