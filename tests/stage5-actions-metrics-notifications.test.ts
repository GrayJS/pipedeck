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
import { computeMetricsFromRows, getAggregateMetrics } from "@/lib/services/metrics";
import { listNotifications } from "@/lib/services/notifications";

describe("Stage 5: actions idempotency, metrics formulas, and notification cursors", () => {
  let tmpDir = "";

  afterEach(() => {
    closeDbForTest();
    delete process.env.DATA_DIR;
    delete process.env.DEMO_MODE;
    delete process.env.GITLAB_BASE_URL;
    delete process.env.GITLAB_SECRET_KEY_FILE;
    delete process.env.GITLAB_ACTION_TARGETS;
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

    const preview = await createActionPreview({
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

  it("calls real GitLab write APIs with per-user OAuth Bearer token, detects commit drift, and rejects 403 tokens", async () => {
    const calls: Array<{ method: string; url: string; auth: string }> = [];
    let currentBranchSha = "realsha123456";
    const server = http.createServer((req, res) => {
      req.resume();
      req.on("end", () => {
        const auth = String(req.headers.authorization || req.headers["private-token"] || "");
        calls.push({ method: req.method ?? "", url: req.url ?? "", auth });
        if (auth === "glpat-readonly") {
          res.writeHead(403, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ message: "403 Forbidden - insufficient_scope" }));
          return;
        }
        if (req.method === "GET" && req.url === "/api/v4/projects/101/repository/branches/main") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              name: "main",
              protected: true,
              commit: { id: currentBranchSha, title: "feat: release v0.1.1" },
            }),
          );
          return;
        }
        if (req.method === "POST" && req.url === "/api/v4/projects/101/pipeline") {
          res.writeHead(201, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              id: 99001,
              ref: "main",
              sha: currentBranchSha,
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
      await expect(
        createActionPreview({
          userId: 42,
          username: "alice",
          accessToken: "gloauth-alice",
          action: "create",
          projectId: 999,
          ref: "main",
          variables: [],
        }),
      ).rejects.toThrow(/active monitoring scope/);

      const createPreview = await createActionPreview({
        userId: 42,
        username: "alice",
        accessToken: "gloauth-alice",
        action: "create",
        projectId: 101,
        ref: "main",
        variables: [{ key: "DEPLOY_TAG", value: "v0.1.0-secret" }],
      });
      expect(createPreview.projectPath).toBe("GrayJS/pipedeck-test");
      expect(createPreview.previewSha).toBe("realsha123456");

      const created = await executeConfirmedAction({
        userId: 42,
        username: "alice",
        accessToken: "gloauth-alice",
        confirmationToken: createPreview.token,
      });
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      expect(created.audit.pipelineId).toBe(99001);
      expect(created.audit.username).toBe("alice");
      expect(created.audit.actualSha).toBe("realsha123456");
      expect(
        calls.some(
          (c) =>
            c.method === "POST" &&
            c.url === "/api/v4/projects/101/pipeline" &&
            c.auth === "Bearer gloauth-alice",
        ),
      ).toBe(true);

      // If branch HEAD moves between preview and execute -> must abort with conflict!
      const driftPreview = await createActionPreview({
        userId: 42,
        username: "alice",
        accessToken: "gloauth-alice",
        action: "create",
        projectId: 101,
        ref: "main",
        variables: [],
      });
      currentBranchSha = "newersha999999";
      const drifted = await executeConfirmedAction({
        userId: 42,
        username: "alice",
        accessToken: "gloauth-alice",
        confirmationToken: driftPreview.token,
      });
      expect(drifted.ok).toBe(false);
      if (drifted.ok) return;
      expect(drifted.code).toBe("conflict");
      expect(drifted.audit?.outcome).toBe("rejected");

      // Play manual job
      const playPreview = await createActionPreview({
        userId: 42,
        username: "alice",
        accessToken: "gloauth-alice",
        action: "play",
        projectId: 101,
        ref: "main",
        pipelineId: 99001,
        jobId: 555,
        variables: [],
      });
      const played = await executeConfirmedAction({
        userId: 42,
        username: "alice",
        accessToken: "gloauth-alice",
        confirmationToken: playPreview.token,
      });
      expect(played.ok).toBe(true);

      // Read-only fallback token -> GitLab returns 403 -> must fail & audit as rejected
      fs.writeFileSync(secretFile, "glpat-readonly", "utf8");
      const roPreview = await createActionPreview({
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
        username: "ops",
        confirmationToken: roPreview.token,
      });
      expect(rejected.ok).toBe(false);
      if (rejected.ok) return;
      expect(rejected.code).toBe("forbidden");
      expect(rejected.audit?.outcome).toBe("rejected");

      // GITLAB_ACTION_TARGETS=[] -> zero projects permitted
      process.env.GITLAB_ACTION_TARGETS = "[]";
      resetConfigCacheForTest();
      await expect(
        createActionPreview({
          userId: 42,
          username: "alice",
          accessToken: "gloauth-alice",
          action: "create",
          projectId: 101,
          ref: "main",
          variables: [],
        }),
      ).rejects.toThrow(/GITLAB_ACTION_TARGETS/);

      // Allow only develop branch on pipedeck-test -> main blocked, develop allowed
      process.env.GITLAB_ACTION_TARGETS = JSON.stringify([
        { project: "GrayJS/pipedeck-test", refs: ["develop"] },
      ]);
      resetConfigCacheForTest();
      await expect(
        createActionPreview({
          userId: 42,
          username: "alice",
          accessToken: "gloauth-alice",
          action: "create",
          projectId: 101,
          ref: "main",
          variables: [],
        }),
      ).rejects.toThrow(/GITLAB_ACTION_TARGETS/);

      const devAllowed = await createActionPreview({
        userId: 42,
        username: "alice",
        accessToken: "gloauth-alice",
        action: "create",
        projectId: 101,
        ref: "develop",
        variables: [],
      });
      expect(devAllowed.ref).toBe("develop");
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

  it("aggregates metrics across all active projects and filters by group prefix", () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pipedeck-metrics-agg-"));
    process.env.DATA_DIR = tmpDir;
    process.env.DEMO_MODE = "false";
    process.env.GITLAB_BASE_URL = "https://gitlab.example.com";
    resetConfigCacheForTest();

    const db = getDb();
    const instanceId = "https://gitlab.example.com";
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO projects (instance_id, project_id, name, path_with_namespace, namespace_name, access_status, updated_at)
       VALUES (?, 1, 'svc-a', 'org/teamA/svc-a', 'org/teamA', 'active', ?),
              (?, 2, 'svc-b', 'org/teamB/svc-b', 'org/teamB', 'active', ?)`,
    ).run(instanceId, now, instanceId, now);

    db.prepare(
      `INSERT INTO pipelines (instance_id, project_id, pipeline_id, ref, sha, status, duration_seconds, created_at, updated_at)
       VALUES (?, 1, 10, 'main', 'aaa', 'success', 120, ?, ?),
              (?, 2, 20, 'main', 'bbb', 'failed', 60, ?, ?)`,
    ).run(instanceId, now, now, instanceId, now, now);

    const allAgg = getAggregateMetrics({ days: 7 });
    expect(allAgg.totalRuns).toBe(2);
    expect(allAgg.successCount).toBe(1);
    expect(allAgg.failedCount).toBe(1);

    const orgAgg = getAggregateMetrics({ days: 7, group: "org" });
    expect(orgAgg.totalRuns).toBe(2);

    const teamAAgg = getAggregateMetrics({ days: 7, group: "org/teamA" });
    expect(teamAAgg.totalRuns).toBe(1);
    expect(teamAAgg.successRate).toBe(100);
  });

  it("filters notifications incrementally by afterId", () => {
    process.env.DEMO_MODE = "true";
    resetConfigCacheForTest();
    const res = listNotifications(102);
    expect(res.items.map((i) => i.id)).toEqual([103]);
    expect(res.nextAfterId).toBe(103);
  });
});
