import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { resetConfigCacheForTest } from "@/lib/config";
import { decryptSecret, encryptSecret, loadConfigEncryptionKey } from "@/lib/crypto";
import { closeDbForTest, getDb } from "@/lib/db";
import { GitLabApiError, GitLabClient } from "@/lib/gitlab/client";
import {
  getMonitoringSettingsView,
  MonitoringConflictError,
  saveMonitoringSettings,
  testMonitoringTargets,
} from "@/lib/services/monitoring";

const VALID_TOKEN = "glpat-mock-read-api-token";

describe("Stage 2: monitoring connection, encryption, and scope deduplication", () => {
  let server: http.Server;
  let baseUrl = "";
  let tmpDir = "";
  let keyFile = "";

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      const token = req.headers["private-token"];
      const reqUrl = new URL(req.url ?? "/", "http://127.0.0.1");

      if (token === "rate-limit-token") {
        res.writeHead(429, { "Content-Type": "application/json", "Retry-After": "42" });
        res.end(JSON.stringify({ message: "Too Many Requests" }));
        return;
      }

      if (token !== VALID_TOKEN) {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ message: "401 Unauthorized" }));
        return;
      }

      if (reqUrl.pathname === "/api/v4/groups/platform") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ id: 10, name: "platform", full_path: "platform" }));
        return;
      }

      if (reqUrl.pathname === "/api/v4/groups/10/projects") {
        const includeSubgroups = reqUrl.searchParams.get("include_subgroups") === "true";
        const page = reqUrl.searchParams.get("page") ?? "1";
        if (page === "1") {
          res.writeHead(200, {
            "Content-Type": "application/json",
            "x-next-page": includeSubgroups ? "2" : "",
          });
          res.end(
            JSON.stringify([
              {
                id: 101,
                name: "api-gateway",
                path_with_namespace: "platform/api-gateway",
                namespace: { full_path: "platform" },
                default_branch: "main",
                archived: false,
              },
            ]),
          );
          return;
        }
        if (page === "2" && includeSubgroups) {
          res.writeHead(200, { "Content-Type": "application/json", "x-next-page": "" });
          res.end(
            JSON.stringify([
              {
                id: 102,
                name: "release-agent",
                path_with_namespace: "platform/sub/release-agent",
                namespace: { full_path: "platform/sub" },
                default_branch: "develop",
                archived: false,
              },
            ]),
          );
          return;
        }
      }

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

      if (reqUrl.pathname === "/api/v4/projects/apps%2Fweb-store") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            id: 201,
            name: "web-store",
            path_with_namespace: "apps/web-store",
            namespace: { full_path: "apps" },
            default_branch: "main",
            archived: false,
          }),
        );
        return;
      }

      if (
        reqUrl.pathname === "/api/v4/projects/101/pipelines" ||
        reqUrl.pathname === "/api/v4/projects/201/pipelines"
      ) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify([]));
        return;
      }

      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ message: "404 Not Found" }));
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
    delete process.env.GITLAB_SECRET_KEY_FILE;
    resetConfigCacheForTest();
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      tmpDir = "";
    }
  });

  function setupIsolatedEnv() {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pipedeck-stage2-"));
    keyFile = path.join(tmpDir, "config.key");
    fs.writeFileSync(keyFile, "super-secret-master-key-for-tests", "utf8");
    process.env.DATA_DIR = tmpDir;
    process.env.GITLAB_BASE_URL = baseUrl;
    process.env.DASHBOARD_CONFIG_KEY_FILE = keyFile;
    resetConfigCacheForTest();
  }

  it("encrypts and decrypts secrets cleanly with AES-256-GCM", () => {
    setupIsolatedEnv();
    const key = loadConfigEncryptionKey();
    expect(key).not.toBeNull();
    const encrypted = encryptSecret(VALID_TOKEN, key!);
    expect(encrypted).not.toContain(VALID_TOKEN);
    expect(decryptSecret(encrypted, key!)).toBe(VALID_TOKEN);
  });

  it("handles mixed group + project targets, deduplicates overlapping projects, and enforces optimistic locking", async () => {
    setupIsolatedEnv();

    const initial = getMonitoringSettingsView();
    expect(initial.configVersion).toBe(1);
    expect(initial.secretConfigured).toBe(false);

    // Save mixed targets: group platform (with subgroups -> 101, 102) + overlapping project 101 + project 201
    const saved = await saveMonitoringSettings({
      configVersion: 1,
      secretKey: VALID_TOKEN,
      targets: [
        { type: "group", identifier: "platform", includeSubgroups: true },
        { type: "project", identifier: "platform/api-gateway", includeSubgroups: false },
        { type: "project", identifier: "apps/web-store", includeSubgroups: false },
      ],
    });

    expect(saved.saved).toBe(true);
    expect(saved.view?.configVersion).toBe(2);
    expect(saved.view?.secretConfigured).toBe(true);
    expect(saved.view?.credentialSource).toBe("ui");
    expect(JSON.stringify(saved.view)).not.toContain(VALID_TOKEN);

    const db = getDb();
    const activeRows = db
      .prepare("SELECT project_id FROM projects WHERE access_status = 'active' ORDER BY project_id")
      .all() as Array<{ project_id: number }>;
    // 101 appears in both group and project target, but must be deduplicated to [101, 102, 201]
    expect(activeRows.map((r) => r.project_id)).toEqual([101, 102, 201]);

    // Stale configVersion must throw conflict
    await expect(
      saveMonitoringSettings({
        configVersion: 1,
        targets: [{ type: "project", identifier: "apps/web-store", includeSubgroups: false }],
      }),
    ).rejects.toBeInstanceOf(MonitoringConflictError);

    // Remove group platform; project 101 stays active because of explicit project target, 102 is removed
    const updated = await saveMonitoringSettings({
      configVersion: 2,
      targets: [
        { type: "project", identifier: "platform/api-gateway", includeSubgroups: false },
        { type: "project", identifier: "apps/web-store", includeSubgroups: false },
      ],
    });
    expect(updated.saved).toBe(true);

    const remainingActive = db
      .prepare("SELECT project_id FROM projects WHERE access_status = 'active' ORDER BY project_id")
      .all() as Array<{ project_id: number }>;
    expect(remainingActive.map((r) => r.project_id)).toEqual([101, 201]);

    const removed102 = db
      .prepare("SELECT access_status FROM projects WHERE project_id = 102")
      .get() as { access_status: string };
    expect(removed102.access_status).toBe("removed");
  });

  it("classifies 401 invalid credentials, 404 missing targets, and 429 rate limits", async () => {
    setupIsolatedEnv();

    const invalidResult = await testMonitoringTargets(
      [{ type: "group", identifier: "platform", includeSubgroups: true }],
      "wrong-token",
    );
    expect(invalidResult.ok).toBe(false);
    expect(invalidResult.results[0]?.errorKind).toBe("invalid_credentials");

    const notFoundResult = await testMonitoringTargets(
      [{ type: "project", identifier: "missing/repo", includeSubgroups: false }],
      VALID_TOKEN,
    );
    expect(notFoundResult.ok).toBe(false);
    expect(notFoundResult.results[0]?.errorKind).toBe("not_found");

    const client = new GitLabClient({ baseUrl, token: "rate-limit-token" });
    await expect(client.getGroup("platform")).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof GitLabApiError &&
        err.kind === "rate_limited" &&
        err.retryAfterSeconds === 42,
    );
  });
});
