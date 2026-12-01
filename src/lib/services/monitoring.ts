import { z } from "zod";
import { getConfig } from "@/lib/config";
import {
  decryptSecret,
  encryptSecret,
  loadConfigEncryptionKey,
  loadFileSecretKey,
} from "@/lib/crypto";
import { getDb } from "@/lib/db";
import { GitLabApiError, GitLabClient, type GitLabProjectSummary } from "@/lib/gitlab/client";

export const monitoringTargetInputSchema = z.object({
  type: z.enum(["group", "project"]),
  identifier: z.string().trim().min(1).max(255),
  includeSubgroups: z.boolean().default(true),
});

export const monitoringTestPayloadSchema = z.object({
  secretKey: z.string().trim().optional(),
  targets: z.array(monitoringTargetInputSchema).max(50),
});

export const monitoringSavePayloadSchema = monitoringTestPayloadSchema.extend({
  configVersion: z.number().int().min(1),
});

export type MonitoringTargetInput = z.infer<typeof monitoringTargetInputSchema>;

export interface TargetTestResult {
  type: "group" | "project";
  identifier: string;
  includeSubgroups: boolean;
  ok: boolean;
  gitlabId?: number;
  fullPath?: string;
  projectCount?: number;
  errorKind?: string;
  message: string;
}

export interface MonitoringSettingsView {
  gitlabBaseUrl: string;
  configVersion: number;
  credentialSource: "file" | "ui" | "none";
  secretConfigured: boolean;
  canEditSecretInUi: boolean;
  lastVerifiedAt: string | null;
  demoMode: boolean;
  webhookPublicOrigin: string;
  targets: Array<{
    id: number;
    type: "group" | "project";
    gitlabId: number;
    fullPath: string;
    includeSubgroups: boolean;
    status: string;
    lastVerifiedAt: string | null;
  }>;
}

export class MonitoringConflictError extends Error {
  constructor() {
    super("Monitoring settings were updated by another request");
    this.name = "MonitoringConflictError";
  }
}

export class MissingConfigKeyError extends Error {
  constructor() {
    super("DASHBOARD_CONFIG_KEY_FILE is required to store Secret Key in UI");
    this.name = "MissingConfigKeyError";
  }
}

function ensureSettingsRow(): {
  config_version: number;
  credential_source: string;
  encrypted_secret_key: string | null;
  last_verified_at: string | null;
} {
  const db = getDb();
  const existing = db
    .prepare(
      "SELECT config_version, credential_source, encrypted_secret_key, last_verified_at FROM monitoring_settings WHERE id = 1",
    )
    .get() as
    | {
        config_version: number;
        credential_source: string;
        encrypted_secret_key: string | null;
        last_verified_at: string | null;
      }
    | undefined;

  if (existing) return existing;

  const now = new Date().toISOString();
  db.prepare(
    "INSERT INTO monitoring_settings (id, config_version, credential_source, encrypted_secret_key, last_verified_at, updated_at) VALUES (1, 1, 'none', NULL, NULL, ?)",
  ).run(now);
  return {
    config_version: 1,
    credential_source: "none",
    encrypted_secret_key: null,
    last_verified_at: null,
  };
}

export function resolveActiveSecretKey(): string | null {
  const fileKey = loadFileSecretKey();
  if (fileKey) return fileKey;

  const row = ensureSettingsRow();
  if (!row.encrypted_secret_key) return null;

  const encKey = loadConfigEncryptionKey();
  if (!encKey) return null;
  try {
    return decryptSecret(row.encrypted_secret_key, encKey);
  } catch {
    return null;
  }
}

export function getMonitoringSettingsView(): MonitoringSettingsView {
  const config = getConfig();
  const row = ensureSettingsRow();
  const fileSecret = loadFileSecretKey();
  const db = getDb();

  const targets = db
    .prepare(
      "SELECT id, type, gitlab_id, full_path, include_subgroups, status, last_verified_at FROM monitoring_targets ORDER BY id ASC",
    )
    .all() as Array<{
    id: number;
    type: "group" | "project";
    gitlab_id: number;
    full_path: string;
    include_subgroups: number;
    status: string;
    last_verified_at: string | null;
  }>;

  const credentialSource: "file" | "ui" | "none" = fileSecret
    ? "file"
    : row.encrypted_secret_key
      ? "ui"
      : "none";

  return {
    gitlabBaseUrl: config.GITLAB_BASE_URL,
    configVersion: row.config_version,
    credentialSource,
    secretConfigured: credentialSource !== "none",
    canEditSecretInUi: !fileSecret,
    lastVerifiedAt: row.last_verified_at,
    demoMode: config.DEMO_MODE,
    webhookPublicOrigin: config.GITLAB_WEBHOOK_PUBLIC_ORIGIN ?? config.DASHBOARD_ORIGIN,
    targets: targets.map((t) => ({
      id: t.id,
      type: t.type,
      gitlabId: t.gitlab_id,
      fullPath: t.full_path,
      includeSubgroups: t.include_subgroups === 1,
      status: t.status,
      lastVerifiedAt: t.last_verified_at,
    })),
  };
}

function resolveEffectiveToken(overrideSecretKey?: string): string | null {
  const fileSecret = loadFileSecretKey();
  if (fileSecret) return fileSecret;

  if (overrideSecretKey && overrideSecretKey.trim()) {
    return overrideSecretKey.trim();
  }

  const row = ensureSettingsRow();
  if (!row.encrypted_secret_key) return null;

  const key = loadConfigEncryptionKey();
  if (!key) throw new MissingConfigKeyError();
  return decryptSecret(row.encrypted_secret_key, key);
}

export async function testMonitoringTargets(
  targets: MonitoringTargetInput[],
  overrideSecretKey?: string,
): Promise<{
  ok: boolean;
  results: TargetTestResult[];
  discoveredProjects: GitLabProjectSummary[];
}> {
  const config = getConfig();
  const token = resolveEffectiveToken(overrideSecretKey);
  if (!token) {
    return {
      ok: false,
      results: targets.map((t) => ({
        type: t.type,
        identifier: t.identifier,
        includeSubgroups: t.includeSubgroups,
        ok: false,
        errorKind: "invalid_credentials",
        message: "GitLab Secret Key is not configured",
      })),
      discoveredProjects: [],
    };
  }

  const client = new GitLabClient({
    baseUrl: config.GITLAB_BASE_URL,
    token,
    maxConcurrency: config.GITLAB_REQUEST_CONCURRENCY,
  });

  if (targets.length === 0) {
    try {
      await client.verifyToken();
      return { ok: true, results: [], discoveredProjects: [] };
    } catch (err) {
      const kind = err instanceof GitLabApiError ? err.kind : "network_error";
      const message = err instanceof Error ? err.message : "Failed to verify GitLab token";
      return {
        ok: false,
        results: [
          {
            type: "project",
            identifier: "GitLab Token",
            includeSubgroups: false,
            ok: false,
            errorKind: kind,
            message,
          },
        ],
        discoveredProjects: [],
      };
    }
  }

  const results: TargetTestResult[] = [];
  const projectMap = new Map<number, GitLabProjectSummary>();

  for (const target of targets) {
    try {
      if (target.type === "group") {
        const group = await client.getGroup(target.identifier);
        const projects = await client.listGroupProjects(group.id, target.includeSubgroups);
        for (const p of projects) {
          if (!p.archived) projectMap.set(p.id, p);
        }
        results.push({
          type: "group",
          identifier: target.identifier,
          includeSubgroups: target.includeSubgroups,
          ok: true,
          gitlabId: group.id,
          fullPath: group.full_path,
          projectCount: projects.length,
          message: `OK (${projects.length} projects)`,
        });
      } else {
        const project = await client.getProject(target.identifier);
        if (project.archived) {
          results.push({
            type: "project",
            identifier: target.identifier,
            includeSubgroups: false,
            ok: false,
            gitlabId: project.id,
            fullPath: project.path_with_namespace,
            errorKind: "archived",
            message: "Project is archived",
          });
          continue;
        }
        await client.verifyProjectPipelinesReadable(project.id);
        projectMap.set(project.id, project);
        results.push({
          type: "project",
          identifier: target.identifier,
          includeSubgroups: false,
          ok: true,
          gitlabId: project.id,
          fullPath: project.path_with_namespace,
          projectCount: 1,
          message: "OK",
        });
      }
    } catch (err) {
      if (err instanceof GitLabApiError) {
        results.push({
          type: target.type,
          identifier: target.identifier,
          includeSubgroups: target.includeSubgroups,
          ok: false,
          errorKind: err.kind,
          message: err.message,
        });
      } else {
        results.push({
          type: target.type,
          identifier: target.identifier,
          includeSubgroups: target.includeSubgroups,
          ok: false,
          errorKind: "network_error",
          message: "Unexpected error testing GitLab target",
        });
      }
    }
  }

  return {
    ok: results.every((r) => r.ok),
    results,
    discoveredProjects: [...projectMap.values()],
  };
}

export async function saveMonitoringSettings(params: {
  configVersion: number;
  targets: MonitoringTargetInput[];
  secretKey?: string;
}): Promise<{
  saved: boolean;
  results: TargetTestResult[];
  view?: MonitoringSettingsView;
}> {
  const config = getConfig();
  const fileSecret = loadFileSecretKey();
  const currentRow = ensureSettingsRow();

  if (currentRow.config_version !== params.configVersion) {
    throw new MonitoringConflictError();
  }

  let nextEncryptedSecret = currentRow.encrypted_secret_key;
  let nextCredentialSource = fileSecret ? "file" : currentRow.credential_source;

  if (!fileSecret && params.secretKey && params.secretKey.trim()) {
    const encKey = loadConfigEncryptionKey();
    if (!encKey) throw new MissingConfigKeyError();
    nextEncryptedSecret = encryptSecret(params.secretKey.trim(), encKey);
    nextCredentialSource = "ui";
  }

  const testOutcome = await testMonitoringTargets(params.targets, params.secretKey);
  if (!testOutcome.ok) {
    return { saved: false, results: testOutcome.results };
  }

  const dedupedTargets = new Map<
    string,
    { type: "group" | "project"; gitlabId: number; fullPath: string; includeSubgroups: boolean }
  >();
  for (const r of testOutcome.results) {
    if (r.gitlabId && r.fullPath) {
      dedupedTargets.set(`${r.type}:${r.gitlabId}`, {
        type: r.type,
        gitlabId: r.gitlabId,
        fullPath: r.fullPath,
        includeSubgroups: r.type === "group" ? r.includeSubgroups : false,
      });
    }
  }

  const db = getDb();
  const now = new Date().toISOString();
  const instanceId = new URL(config.GITLAB_BASE_URL).origin;

  db.exec("BEGIN IMMEDIATE");
  try {
    const latest = db
      .prepare("SELECT config_version FROM monitoring_settings WHERE id = 1")
      .get() as { config_version: number };
    if (latest.config_version !== params.configVersion) {
      db.exec("ROLLBACK");
      throw new MonitoringConflictError();
    }

    db.prepare(
      `UPDATE monitoring_settings
       SET config_version = config_version + 1,
           credential_source = ?,
           encrypted_secret_key = ?,
           last_verified_at = ?,
           updated_at = ?
       WHERE id = 1`,
    ).run(nextCredentialSource, nextEncryptedSecret, now, now);

    db.prepare("DELETE FROM monitoring_targets").run();
    const insertTarget = db.prepare(
      `INSERT INTO monitoring_targets (type, gitlab_id, full_path, include_subgroups, status, last_verified_at, created_at)
       VALUES (?, ?, ?, ?, 'verified', ?, ?)`,
    );
    for (const target of dedupedTargets.values()) {
      insertTarget.run(
        target.type,
        target.gitlabId,
        target.fullPath,
        target.includeSubgroups ? 1 : 0,
        now,
        now,
      );
    }

    // Reconcile effective project scope (deduplicated by projectId)
    const activeProjectIds = new Set<number>(testOutcome.discoveredProjects.map((p) => p.id));
    const upsertProject = db.prepare(
      `INSERT INTO projects (
         instance_id, project_id, name, path_with_namespace, namespace_name,
         default_branch, web_url, ci_config_path, access_status, last_verified_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
       ON CONFLICT(instance_id, project_id) DO UPDATE SET
         name = excluded.name,
         path_with_namespace = excluded.path_with_namespace,
         namespace_name = excluded.namespace_name,
         default_branch = excluded.default_branch,
         web_url = excluded.web_url,
         ci_config_path = excluded.ci_config_path,
         access_status = 'active',
         last_verified_at = excluded.last_verified_at,
         updated_at = excluded.updated_at`,
    );

    for (const proj of testOutcome.discoveredProjects) {
      upsertProject.run(
        instanceId,
        proj.id,
        proj.name,
        proj.path_with_namespace,
        proj.namespace?.full_path ?? proj.namespace?.name ?? "",
        proj.default_branch ?? null,
        proj.web_url ?? null,
        proj.ci_config_path ?? null,
        now,
        now,
      );
    }

    // Mark projects outside the new effective scope as removed
    const existingProjects = db
      .prepare("SELECT project_id FROM projects WHERE instance_id = ? AND access_status = 'active'")
      .all(instanceId) as Array<{ project_id: number }>;

    const markRemoved = db.prepare(
      "UPDATE projects SET access_status = 'removed', updated_at = ? WHERE instance_id = ? AND project_id = ?",
    );
    for (const row of existingProjects) {
      if (!activeProjectIds.has(row.project_id)) {
        markRemoved.run(now, instanceId, row.project_id);
      }
    }

    db.exec("COMMIT");
  } catch (err) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // already rolled back
    }
    throw err;
  }

  return {
    saved: true,
    results: testOutcome.results,
    view: getMonitoringSettingsView(),
  };
}
