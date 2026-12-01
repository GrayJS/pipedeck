import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { resetConfigCacheForTest } from "@/lib/config";
import { closeDbForTest, getDb } from "@/lib/db";
import {
  getPipelineDetail,
  listOverviewProjects,
  listProjectPipelineHistory,
} from "@/lib/services/dashboard";
import { sanitizeJobTrace } from "@/lib/services/trace";

describe("Stage 4: trace sanitization and active scope isolation", () => {
  let tmpDir = "";

  afterEach(() => {
    closeDbForTest();
    delete process.env.DEMO_MODE;
    delete process.env.DATA_DIR;
    delete process.env.GITLAB_BASE_URL;
    resetConfigCacheForTest();
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      tmpDir = "";
    }
  });

  it("strips ANSI escape sequences and masks GitLab tokens, Bearer headers, and passwords", () => {
    const raw = [
      "\u001B[32;1mStep 1:\u001B[0m auth with glpat-SecretTokenValue12345",
      "Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.abc",
      "PRIVATE-TOKEN: my-super-secret-token",
      "export DB_PASSWORD=hunter2",
    ].join("\n");

    const sanitized = sanitizeJobTrace(raw);
    expect(sanitized.truncated).toBe(false);
    expect(sanitized.text).not.toContain("\u001B[");
    expect(sanitized.text).not.toContain("SecretTokenValue12345");
    expect(sanitized.text).not.toContain("eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9");
    expect(sanitized.text).not.toContain("my-super-secret-token");
    expect(sanitized.text).not.toContain("hunter2");
    expect(sanitized.text).toContain("[MASKED]");
  });

  it("enforces active monitoring scope and hides removed projects from overview, history, and detail", () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pipedeck-stage4-"));
    process.env.DEMO_MODE = "false";
    process.env.DATA_DIR = tmpDir;
    process.env.GITLAB_BASE_URL = "https://gitlab.example.com";
    resetConfigCacheForTest();

    const db = getDb();
    const now = new Date().toISOString();
    const instanceId = "https://gitlab.example.com";

    db.prepare(
      `INSERT INTO projects (instance_id, project_id, name, path_with_namespace, namespace_name, access_status, updated_at)
       VALUES (?, 101, 'api-gateway', 'platform/api-gateway', 'platform', 'active', ?),
              (?, 999, 'removed-repo', 'secret/removed-repo', 'secret', 'removed', ?)`,
    ).run(instanceId, now, instanceId, now);

    db.prepare(
      `INSERT INTO pipelines (instance_id, project_id, pipeline_id, ref, sha, status, created_at, updated_at)
       VALUES (?, 101, 4821, 'main', '6a18c2d', 'manual', ?, ?),
              (?, 999, 5001, 'main', 'deadbee', 'success', ?, ?)`,
    ).run(instanceId, now, now, instanceId, now, now);

    const overview = listOverviewProjects();
    expect(overview.items.map((p) => p.projectId)).toEqual([101]);

    expect(listProjectPipelineHistory(101)?.items).toHaveLength(1);
    expect(listProjectPipelineHistory(999)).toBeNull();

    expect(getPipelineDetail(101, 4821)?.pipelineId).toBe(4821);
    expect(getPipelineDetail(999, 5001)).toBeNull();
  });

  it("returns all synced projects when includeAll is enabled instead of truncating at 50", () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pipedeck-stage4-all-"));
    process.env.DEMO_MODE = "false";
    process.env.DATA_DIR = tmpDir;
    process.env.GITLAB_BASE_URL = "https://gitlab.example.com";
    resetConfigCacheForTest();

    const db = getDb();
    const now = new Date().toISOString();
    const instanceId = "https://gitlab.example.com";
    const insertProj = db.prepare(
      `INSERT INTO projects (instance_id, project_id, name, path_with_namespace, namespace_name, access_status, updated_at)
       VALUES (?, ?, ?, ?, 'platform', 'active', ?)`,
    );
    for (let i = 1; i <= 65; i += 1) {
      insertProj.run(instanceId, 1000 + i, `service-${i}`, `platform/service-${i}`, now);
    }

    const paginated = listOverviewProjects();
    expect(paginated.items).toHaveLength(50);
    expect(paginated.total).toBe(65);

    const all = listOverviewProjects({ includeAll: true });
    expect(all.items).toHaveLength(65);
    expect(all.total).toBe(65);
    expect(all.items.some((p) => p.name === "service-65")).toBe(true);
    // Unchecked projects stay 'unknown' until repo CI config file is actually verified
    expect(all.items[0]?.ciConfigStatus).toBe("unknown");

    // Even if historical pipelines exist, deleted/missing CI config must stay accurately reported
    db.prepare(
      `UPDATE projects SET ci_config_status = 'missing' WHERE instance_id = ? AND project_id = 1001`,
    ).run(instanceId);
    db.prepare(
      `INSERT INTO pipelines (instance_id, project_id, pipeline_id, ref, sha, status, created_at, updated_at)
       VALUES (?, 1001, 7001, 'main', 'abc1234', 'success', ?, ?)`,
    ).run(instanceId, now, now);
    const updated = listOverviewProjects({ includeAll: true });
    expect(updated.items.find((p) => p.projectId === 1001)?.ciConfigStatus).toBe("missing");
  });
});
