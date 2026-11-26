import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, afterEach } from "vitest";
import { getConfig, resetConfigCacheForTest } from "@/lib/config";
import { checkDbHealth, closeDbForTest, getDb } from "@/lib/db";
import { API_ERROR_CODES } from "@/shared/errors";

describe("runtime config & SQLite bootstrap", () => {
  let tmpDir: string | null = null;

  afterEach(() => {
    closeDbForTest();
    delete process.env.DEFAULT_LOCALE;
    delete process.env.DATA_DIR;
    resetConfigCacheForTest();
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      tmpDir = null;
    }
  });

  it("defaults locale to zh-CN and initializes SQLite WAL with migrations", () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pipedeck-test-"));
    process.env.DATA_DIR = tmpDir;
    resetConfigCacheForTest();

    const config = getConfig();
    expect(config.DEFAULT_LOCALE).toBe("zh-CN");
    expect(config.GITLAB_REQUEST_CONCURRENCY).toBe(4);
    expect(config.dbPath).toBe(path.join(tmpDir, "pipedeck.db"));

    expect(checkDbHealth()).toBe(true);
    const db = getDb();
    const journalMode = db.prepare("PRAGMA journal_mode").get() as { journal_mode: string };
    expect(journalMode.journal_mode.toLowerCase()).toBe("wal");

    const migrations = db.prepare("SELECT version, name FROM schema_migrations").all() as Array<{
      version: number;
      name: string;
    }>;
    expect(migrations.length).toBeGreaterThanOrEqual(2);
    expect(migrations[0]?.name).toBe("initial_schema");
    expect(migrations[1]?.name).toBe("sync_state_and_runs");
  });

  it("exposes stable API error codes", () => {
    expect(API_ERROR_CODES.NOT_FOUND).toBe("ERR_NOT_FOUND");
    expect(API_ERROR_CODES.RATE_LIMITED).toBe("ERR_RATE_LIMITED");
  });
});
