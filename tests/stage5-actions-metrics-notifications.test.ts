import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { resetConfigCacheForTest } from "@/lib/config";
import { closeDbForTest, getDb } from "@/lib/db";
import {
  createActionPreview,
  executeConfirmedAction,
  validateVariableList,
} from "@/lib/services/actions";
import { computeMetricsFromRows } from "@/lib/services/metrics";
import { listNotifications } from "@/lib/services/notifications";

describe("Stage 5: actions idempotency, metrics formulas, and notification cursors", () => {
  let tmpDir = "";

  afterEach(() => {
    closeDbForTest();
    delete process.env.DATA_DIR;
    delete process.env.DEMO_MODE;
    resetConfigCacheForTest();
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      tmpDir = "";
    }
  });

  it("validates pipeline variable names and rejects duplicates", () => {
    expect(validateVariableList([{ key: "DEPLOY_ENV", value: "staging" }]).ok).toBe(true);
    expect(validateVariableList([{ key: "BAD-KEY", value: "1" }]).ok).toBe(false);
    expect(
      validateVariableList([
        { key: "DUP", value: "1" },
        { key: "DUP", value: "2" },
      ]).ok,
    ).toBe(false);
  });

  it("enforces one-time confirmation idempotency and never persists variable values", () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pipedeck-stage5-"));
    process.env.DATA_DIR = tmpDir;
    process.env.DEMO_MODE = "true";
    resetConfigCacheForTest();

    const preview = createActionPreview({
      userId: 7,
      username: "lin",
      action: "create",
      projectId: 101,
      ref: "main",
      variables: [{ key: "SECRET_HINT", value: "never-store-this-value" }],
    });

    const first = executeConfirmedAction({ userId: 7, confirmationToken: preview.token });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.deduplicated).toBe(false);
    expect(first.audit.variableKeys).toEqual(["SECRET_HINT"]);

    // Replay same confirmation token -> returns identical audit record
    const replay = executeConfirmedAction({ userId: 7, confirmationToken: preview.token });
    expect(replay.ok).toBe(true);
    if (!replay.ok) return;
    expect(replay.deduplicated).toBe(true);
    expect(replay.audit.id).toBe(first.audit.id);

    // Ensure variable value is NOT anywhere in action_audit
    const db = getDb();
    const rawRows = db.prepare("SELECT * FROM action_audit").all();
    expect(JSON.stringify(rawRows)).not.toContain("never-store-this-value");
    expect(rawRows).toHaveLength(1);
  });

  it("computes success rate and null-safe duration averages accurately", () => {
    const empty = computeMetricsFromRows({
      projectId: 101,
      projectPath: "platform/api-gateway",
      days: 7,
      ref: "main",
      timeZone: "UTC",
      rows: [],
    });
    expect(empty.successRate).toBeNull();
    expect(empty.avgDurationSeconds).toBeNull();
    expect(empty.durationSampleCount).toBe(0);

    const sample = computeMetricsFromRows({
      projectId: 101,
      projectPath: "platform/api-gateway",
      days: 7,
      ref: "main",
      timeZone: "UTC",
      rows: [
        { status: "success", duration_seconds: 100, created_at: "2026-11-25T10:00:00Z" },
        { status: "success", duration_seconds: 200, created_at: "2026-11-26T10:00:00Z" },
        { status: "failed", duration_seconds: 300, created_at: "2026-11-26T12:00:00Z" },
        { status: "canceled", duration_seconds: 50, created_at: "2026-11-26T13:00:00Z" },
      ],
    });
    expect(sample.totalRuns).toBe(4);
    expect(sample.successRate).toBe(66.7);
    expect(sample.durationSampleCount).toBe(3);
    expect(sample.avgDurationSeconds).toBe(200);
  });

  it("filters notifications incrementally by afterId", () => {
    process.env.DEMO_MODE = "true";
    resetConfigCacheForTest();
    const res = listNotifications(102);
    expect(res.items.map((i) => i.id)).toEqual([103]);
    expect(res.nextAfterId).toBe(103);
  });
});
