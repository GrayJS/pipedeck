import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { resetConfigCacheForTest } from "@/lib/config";
import { closeDbForTest, getDb } from "@/lib/db";
import { getRealtimeBus, type RealtimeEventPayload } from "@/lib/realtime/events";
import { saveMonitoringSettings } from "@/lib/services/monitoring";
import { runSyncCycle } from "@/lib/services/sync";
import { createWebhookSource, ingestGitLabWebhook } from "@/lib/services/webhook";

const VALID_TOKEN = "glpat-stage3-test-token";

describe("Stage 3: Webhook ingestion, deduplication, out-of-order protection, and incremental sync", () => {
  let server: http.Server;
  let baseUrl = "";
  let tmpDir = "";

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      if (req.headers["private-token"] !== VALID_TOKEN) {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ message: "Unauthorized" }));
        return;
      }

      const reqUrl = new URL(req.url ?? "/", "http://127.0.0.1");
      if (reqUrl.pathname === "/api/v4/projects/platform%2Fapi-gateway") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            id: 101,
            name: "api-gateway",
            path_with_namespace: "platform/api-gateway",
            namespace: { full_path: "platform" },
            default_branch: "main",
            archived: false,
          }),
        );
        return;
      }

      if (reqUrl.pathname === "/api/v4/projects/101/pipelines") {
        res.writeHead(200, { "Content-Type": "application/json", "x-next-page": "" });
        res.end(
          JSON.stringify([
            {
              id: 4821,
              ref: "main",
              sha: "6a18c2d",
              status: "manual",
              source: "push",
              duration: 140,
              created_at: "2026-11-26T14:18:36.000Z",
              updated_at: "2026-11-26T14:26:00.000Z",
            },
          ]),
        );
        return;
      }

      if (reqUrl.pathname === "/api/v4/projects/101/pipelines/4821/jobs") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify([
            {
              id: 901,
              name: "package",
              stage: "build",
              status: "success",
              duration: 92,
              finished_at: "2026-11-26T14:20:08.000Z",
            },
            {
              id: 902,
              name: "deploy_test",
              stage: "deploy",
              status: "manual",
              duration: null,
              created_at: "2026-11-26T14:20:09.000Z",
            },
          ]),
        );
        return;
      }

      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ message: "Not Found" }));
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("Failed to bind mock GitLab server");
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  afterEach(() => {
    closeDbForTest();
    delete process.env.GITLAB_BASE_URL;
    delete process.env.DATA_DIR;
    delete process.env.DASHBOARD_CONFIG_KEY_FILE;
    resetConfigCacheForTest();
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      tmpDir = "";
    }
  });

  async function setupProject101() {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pipedeck-stage3-"));
    const keyFile = path.join(tmpDir, "config.key");
    fs.writeFileSync(keyFile, "stage3-master-encryption-key", "utf8");
    process.env.DATA_DIR = tmpDir;
    process.env.GITLAB_BASE_URL = baseUrl;
    process.env.DASHBOARD_CONFIG_KEY_FILE = keyFile;
    resetConfigCacheForTest();

    const saved = await saveMonitoringSettings({
      configVersion: 1,
      secretKey: VALID_TOKEN,
      targets: [{ type: "project", identifier: "platform/api-gateway", includeSubgroups: false }],
    });
    expect(saved.saved).toBe(true);
  }

  it("verifies webhook credentials, deduplicates replays, prevents out-of-order overwrites, and emits SSE", async () => {
    await setupProject101();

    const source = createWebhookSource({
      targetType: "project",
      targetGitlabId: 101,
      authMode: "hmac",
      secret: "whsec-test-123",
    });

    const receivedEvents: RealtimeEventPayload[] = [];
    const listener = (evt: RealtimeEventPayload) => receivedEvents.push(evt);
    getRealtimeBus().on("event", listener);

    try {
      const newerBody = JSON.stringify({
        object_kind: "pipeline",
        project: { id: 101 },
        object_attributes: {
          id: 4821,
          ref: "main",
          sha: "6a18c2d",
          status: "success",
          created_at: "2026-11-26T14:18:36Z",
          finished_at: "2026-11-26T14:30:00Z",
        },
      });

      // Invalid HMAC -> unauthorized
      const badRes = ingestGitLabWebhook({
        sourceId: source.id,
        headers: new Headers({ "x-gitlab-webhook-signature": "bad-sig" }),
        rawBody: newerBody,
      });
      expect(badRes.kind).toBe("unauthorized");

      // Valid HMAC -> accepted and applied
      const goodSig = crypto
        .createHmac("sha256", source.secret)
        .update(newerBody, "utf8")
        .digest("hex");

      const first = ingestGitLabWebhook({
        sourceId: source.id,
        headers: new Headers({
          "x-gitlab-webhook-signature": `sha256=${goodSig}`,
          "x-gitlab-event-uuid": "evt-uuid-1",
        }),
        rawBody: newerBody,
      });
      expect(first).toEqual({
        kind: "accepted",
        deduplicated: false,
        applied: true,
        eventType: "pipeline",
      });

      // Replay same UUID -> deduplicated
      const replay = ingestGitLabWebhook({
        sourceId: source.id,
        headers: new Headers({
          "x-gitlab-webhook-signature": `sha256=${goodSig}`,
          "x-gitlab-event-uuid": "evt-uuid-1",
        }),
        rawBody: newerBody,
      });
      expect(replay).toEqual({
        kind: "accepted",
        deduplicated: true,
        applied: false,
        eventType: "pipeline",
      });

      // Older event (running at 14:22) must NOT overwrite success at 14:30
      const olderBody = JSON.stringify({
        object_kind: "pipeline",
        project: { id: 101 },
        object_attributes: {
          id: 4821,
          ref: "main",
          sha: "6a18c2d",
          status: "running",
          created_at: "2026-11-26T14:18:36Z",
          updated_at: "2026-11-26T14:22:00Z",
        },
      });
      const olderSig = crypto
        .createHmac("sha256", source.secret)
        .update(olderBody, "utf8")
        .digest("hex");

      const outOfOrder = ingestGitLabWebhook({
        sourceId: source.id,
        headers: new Headers({
          "x-gitlab-webhook-signature": olderSig,
          "x-gitlab-event-uuid": "evt-uuid-2",
        }),
        rawBody: olderBody,
      });
      expect(outOfOrder).toEqual({
        kind: "accepted",
        deduplicated: false,
        applied: false,
        eventType: "pipeline",
      });

      const db = getDb();
      const row = db
        .prepare("SELECT status FROM pipelines WHERE project_id = 101 AND pipeline_id = 4821")
        .get() as { status: string };
      expect(row.status).toBe("success");

      const notices = db.prepare("SELECT id FROM notification_events").all();
      expect(notices).toHaveLength(1);
      expect(
        receivedEvents.some((e) => e.type === "pipeline.updated" && e.status === "success"),
      ).toBe(true);
    } finally {
      getRealtimeBus().off("event", listener);
    }
  });

  it("recovers pipelines and active jobs via incremental sync when webhooks are absent", async () => {
    await setupProject101();

    const result = await runSyncCycle("manual");
    expect(result.status).toBe("completed");
    expect(result.projectsChecked).toBe(1);
    expect(result.pipelinesUpdated).toBe(1);

    const db = getDb();
    const pipeline = db
      .prepare("SELECT status, sha FROM pipelines WHERE project_id = 101 AND pipeline_id = 4821")
      .get() as { status: string; sha: string };
    expect(pipeline).toEqual({ status: "manual", sha: "6a18c2d" });

    const jobs = db
      .prepare(
        "SELECT name, stage, status FROM jobs WHERE project_id = 101 AND pipeline_id = 4821 ORDER BY job_id",
      )
      .all() as Array<{ name: string; stage: string; status: string }>;
    expect(jobs).toEqual([
      { name: "package", stage: "build", status: "success" },
      { name: "deploy_test", stage: "deploy", status: "manual" },
    ]);

    const syncState = db
      .prepare("SELECT checkpoint_at FROM sync_state WHERE project_id = 101")
      .get() as { checkpoint_at: string | null };
    expect(syncState.checkpoint_at).toBeTruthy();
  });
});
