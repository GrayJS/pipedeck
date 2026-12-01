import fs from "node:fs";
import http from "node:http";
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
    delete process.env.GITLAB_BASE_URL;
    delete process.env.GITLAB_SECRET_KEY_FILE;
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

  it("enforces one-time confirmation idempotency and never persists variable values", async () => {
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

    const first = await executeConfirmedAction({ userId: 7, confirmationToken: preview.token });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.deduplicated).toBe(false);
    expect(first.audit.variableKeys).toEqual(["SECRET_HINT"]);

    // Replay same confirmation token -> returns identical audit record
    const replay = await executeConfirmedAction({ userId: 7, confirmationToken: preview.token });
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

  it("calls real GitLab write APIs when DEMO_MODE=false and rejects read-only 403 tokens", async () => {
    const calls: Array<{ method: string; url: string; body: string }> = [];
    const server = http.createServer((req, res) => {
      let body = "";
      req.on("data", (chunk) => {
        body += chunk;
      });
      req.on("end", () => {
        calls.push({ method: req.method ?? "", url: req.url ?? "", body });
        const token = req.headers["private-token"];
        if (token === "glpat-readonly") {
          res.writeHead(403, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ message: "403 Forbidden - insufficient_scope" }));
          return;
        }
        if (req.method === "POST" && req.url === "/api/v4/projects/101/pipeline") {
          res.writeHead(201, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              id: 99001,
              ref: "main",
              sha: "realsha123456",
              status: "pending",
              source: "api",
              created_at: "2026-12-01T00:00:00Z",
              updated_at: "2026-12-01T00:00:00Z",
            }),
          );
          return;
        }
        if (req.method === "POST" && req.url === "/api/v4/projects/101/jobs/555/play") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              id: 555,
              name: "deploy_public",
              stage: "deploy",
              status: "pending",
              pipeline: { id: 99001 },
            }),
          );
          return;
        }
        res.writeHead(404, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ message: "Not Found" }));
      });
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("Failed to bind mock server");

    try {
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pipedeck-stage5-live-"));
      const secretFile = path.join(tmpDir, "token.txt");
      fs.writeFileSync(secretFile, "glpat-write-token", "utf8");

      process.env.DATA_DIR = tmpDir;
      process.env.DEMO_MODE = "false";
      process.env.GITLAB_BASE_URL = `http://127.0.0.1:${addr.port}`;
      process.env.GITLAB_SECRET_KEY_FILE = secretFile;
      resetConfigCacheForTest();

      const db = getDb();
      const instanceId = `http://127.0.0.1:${addr.port}`;
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO projects (instance_id, project_id, name, path_with_namespace, namespace_name, access_status, updated_at)
         VALUES (?, 101, 'pipedeck-test', 'GrayJS/pipedeck-test', 'GrayJS', 'active', ?)`,
      ).run(instanceId, now);

      // Out-of-scope project must be rejected at preview time
      expect(() =>
        createActionPreview({
          userId: 1,
          username: "ops",
          action: "create",
          projectId: 999,
          ref: "main",
          variables: [],
        }),
      ).toThrow(/active monitoring scope/);

      const createPreview = createActionPreview({
        userId: 1,
        username: "ops",
        action: "create",
        projectId: 101,
        ref: "main",
        variables: [{ key: "DEPLOY_TAG", value: "v0.1.0-secret" }],
      });
      expect(createPreview.projectPath).toBe("GrayJS/pipedeck-test");
      const created = await executeConfirmedAction({
        userId: 1,
        confirmationToken: createPreview.token,
      });
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      expect(created.audit.pipelineId).toBe(99001);
      expect(created.audit.actualSha).toBe("realsha123456");

      const playPreview = createActionPreview({
        userId: 1,
        username: "ops",
        action: "play",
        projectId: 101,
        ref: "main",
        pipelineId: 99001,
        jobId: 555,
        variables: [],
      });
      const played = await executeConfirmedAction({
        userId: 1,
        confirmationToken: playPreview.token,
      });
      expect(played.ok).toBe(true);
      expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
        "POST /api/v4/projects/101/pipeline",
        "POST /api/v4/projects/101/jobs/555/play",
      ]);

      // Switch to read-only token -> GitLab returns 403 -> must fail & audit as rejected
      fs.writeFileSync(secretFile, "glpat-readonly", "utf8");
      const roPreview = createActionPreview({
        userId: 1,
        username: "ops",
        action: "play",
        projectId: 101,
        ref: "main",
        pipelineId: 99001,
        jobId: 555,
        variables: [],
      });
      const rejected = await executeConfirmedAction({
        userId: 1,
        confirmationToken: roPreview.token,
      });
      expect(rejected.ok).toBe(false);
      if (rejected.ok) return;
      expect(rejected.code).toBe("forbidden");
      expect(rejected.audit?.outcome).toBe("rejected");
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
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
