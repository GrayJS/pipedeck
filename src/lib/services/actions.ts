import crypto from "node:crypto";
import { z } from "zod";
import { getConfig } from "@/lib/config";
import { getDb } from "@/lib/db";
import { GitLabApiError, GitLabClient } from "@/lib/gitlab/client";
import { publishRealtimeEvent } from "@/lib/realtime/events";
import { resolveActiveSecretKey } from "@/lib/services/monitoring";

export const variableEntrySchema = z.object({
  key: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_]+$/, "Variable key must match ^[A-Za-z0-9_]+$"),
  value: z.string(),
});

export const previewRequestSchema = z.object({
  action: z.enum(["create", "retry", "cancel", "play"]),
  projectId: z.number().int().positive(),
  ref: z.string().trim().min(1).max(255),
  pipelineId: z.number().int().positive().optional(),
  jobId: z.number().int().positive().optional(),
  variables: z.array(variableEntrySchema).max(50).default([]),
});

export const executeRequestSchema = z.object({
  confirmationToken: z.string().min(16),
});

export interface PreviewRecord {
  token: string;
  userId: number;
  username: string;
  action: "create" | "retry" | "cancel" | "play";
  projectId: number;
  projectPath: string;
  ref: string;
  refProtected: boolean;
  pipelineId?: number;
  jobId?: number;
  previewSha: string;
  commitTitle: string;
  variables: Array<{ key: string; value: string }>;
  expiresAt: number;
}

export interface ActionAuditRecord {
  id: string;
  action: string;
  projectId: number;
  username: string | null;
  ref: string | null;
  pipelineId: number | null;
  jobId: number | null;
  previewSha: string | null;
  actualSha: string | null;
  variableKeys: string[];
  outcome: string;
  message: string | null;
  createdAt: string;
}

const PREVIEW_TTL_MS = 2 * 60 * 1000; // 2 minutes

const globalForPreview = globalThis as typeof globalThis & {
  __pipedeckPreviews?: Map<string, PreviewRecord>;
};

function getPreviewStore(): Map<string, PreviewRecord> {
  if (!globalForPreview.__pipedeckPreviews) {
    globalForPreview.__pipedeckPreviews = new Map();
  }
  return globalForPreview.__pipedeckPreviews;
}

export function validateVariableList(
  variables: Array<{ key: string; value: string }>,
): { ok: true } | { ok: false; code: "invalid_key" | "duplicate_key"; message: string } {
  const seen = new Set<string>();
  for (const item of variables) {
    if (!/^[A-Za-z0-9_]+$/.test(item.key)) {
      return {
        ok: false,
        code: "invalid_key",
        message: `Invalid variable name: ${item.key}`,
      };
    }
    if (seen.has(item.key)) {
      return {
        ok: false,
        code: "duplicate_key",
        message: `Duplicate variable name: ${item.key}`,
      };
    }
    seen.add(item.key);
  }
  return { ok: true };
}

function matchesRefPattern(ref: string, pattern: string): boolean {
  if (pattern === "*") return true;
  if (!pattern.includes("*")) return ref === pattern;
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  return new RegExp(`^${escaped}$`).test(ref);
}

export function isActionTargetAllowed(params: {
  projectId: number;
  projectPath: string;
  ref: string;
  action: "create" | "retry" | "cancel" | "play";
}): boolean {
  const config = getConfig();
  if (config.DEMO_MODE) return true;
  const rules = config.GITLAB_ACTION_TARGETS;
  if (rules === null) return true;
  if (rules.length === 0) return false;

  const normalizedPath = params.projectPath.toLowerCase();
  const baseName = normalizedPath.split("/").pop() ?? normalizedPath;

  return rules.some((rule) => {
    const projectMatch =
      typeof rule.project === "number"
        ? rule.project === params.projectId
        : rule.project === "*" ||
          rule.project.toLowerCase() === normalizedPath ||
          rule.project.toLowerCase() === baseName;
    if (!projectMatch) return false;

    if (rule.refs && rule.refs.length > 0) {
      const refMatch = rule.refs.some((p) => matchesRefPattern(params.ref, p));
      if (!refMatch) return false;
    }

    if (rule.actions && rule.actions.length > 0) {
      if (!rule.actions.includes(params.action)) return false;
    }

    return true;
  });
}

export async function createActionPreview(params: {
  userId: number;
  username: string;
  accessToken?: string | null;
  action: "create" | "retry" | "cancel" | "play";
  projectId: number;
  ref: string;
  pipelineId?: number;
  jobId?: number;
  variables: Array<{ key: string; value: string }>;
}): Promise<PreviewRecord> {
  const validation = validateVariableList(params.variables);
  if (!validation.ok) {
    throw new Error(validation.message);
  }

  const config = getConfig();
  let projectPath =
    params.projectId === 101 ? "platform / api-gateway" : `project #${params.projectId}`;
  let previewSha = "6a18c2d";
  let commitTitle = "Update API health check";
  let refProtected = params.ref === "main" || params.ref === "master";

  if (!config.DEMO_MODE) {
    const db = getDb();
    const instanceId = new URL(config.GITLAB_BASE_URL).origin;
    const proj = db
      .prepare(
        "SELECT path_with_namespace FROM projects WHERE instance_id = ? AND project_id = ? AND access_status = 'active'",
      )
      .get(instanceId, params.projectId) as { path_with_namespace: string } | undefined;

    if (!proj) {
      throw new Error("Project is not in active monitoring scope");
    }
    projectPath = proj.path_with_namespace;

    if (
      !isActionTargetAllowed({
        projectId: params.projectId,
        projectPath,
        ref: params.ref,
        action: params.action,
      })
    ) {
      throw new Error(
        `Action "${params.action}" on ${projectPath} (${params.ref}) is not permitted by GITLAB_ACTION_TARGETS policy`,
      );
    }

    const pl = params.pipelineId
      ? (db
          .prepare(
            "SELECT sha, commit_title FROM pipelines WHERE instance_id = ? AND project_id = ? AND pipeline_id = ?",
          )
          .get(instanceId, params.projectId, params.pipelineId) as
          { sha: string; commit_title: string | null } | undefined)
      : (db
          .prepare(
            "SELECT sha, commit_title FROM pipelines WHERE instance_id = ? AND project_id = ? AND ref = ? ORDER BY pipeline_id DESC LIMIT 1",
          )
          .get(instanceId, params.projectId, params.ref) as
          { sha: string; commit_title: string | null } | undefined);

    previewSha = pl?.sha ?? "";
    commitTitle = pl?.commit_title ?? "";

    const tokenForBranch = params.accessToken || resolveActiveSecretKey();
    if (tokenForBranch && params.action === "create") {
      const client = new GitLabClient({
        baseUrl: config.GITLAB_BASE_URL,
        token: tokenForBranch,
        authMode: params.accessToken ? "bearer" : "private_token",
        maxConcurrency: config.GITLAB_REQUEST_CONCURRENCY,
      });
      const head = await client.getBranchHead(params.projectId, params.ref);
      if (head) {
        previewSha = head.sha;
        commitTitle = head.commitTitle || commitTitle;
        refProtected = head.protected;
      }
    }
  }

  const token = crypto.randomBytes(24).toString("hex");
  const record: PreviewRecord = {
    token,
    userId: params.userId,
    username: params.username,
    action: params.action,
    projectId: params.projectId,
    projectPath,
    ref: params.ref,
    refProtected,
    pipelineId: params.pipelineId,
    jobId: params.jobId,
    previewSha,
    commitTitle,
    variables: params.variables,
    expiresAt: Date.now() + PREVIEW_TTL_MS,
  };

  const store = getPreviewStore();
  // Prune expired previews opportunistically
  const now = Date.now();
  for (const [k, v] of store.entries()) {
    if (v.expiresAt <= now) store.delete(k);
  }
  store.set(token, record);
  return record;
}

export async function executeConfirmedAction(params: {
  userId: number;
  username?: string | null;
  accessToken?: string | null;
  confirmationToken: string;
}): Promise<
  | { ok: true; deduplicated: boolean; audit: ActionAuditRecord }
  | {
      ok: false;
      code: "expired" | "forbidden" | "conflict" | "upstream_error";
      message: string;
      audit?: ActionAuditRecord;
    }
> {
  const tokenDigest = crypto.createHash("sha256").update(params.confirmationToken).digest("hex");
  const db = getDb();

  // Check if this confirmation token was already consumed -> idempotent replay returns original audit
  const existing = db
    .prepare(
      `SELECT id, action, project_id, gitlab_username, ref, pipeline_id, job_id, preview_sha, actual_sha,
              variable_keys, outcome, message, created_at
       FROM action_audit WHERE token_digest = ? AND gitlab_user_id = ?`,
    )
    .get(tokenDigest, params.userId) as
    | {
        id: string;
        action: string;
        project_id: number;
        gitlab_username: string | null;
        ref: string | null;
        pipeline_id: number | null;
        job_id: number | null;
        preview_sha: string | null;
        actual_sha: string | null;
        variable_keys: string | null;
        outcome: string;
        message: string | null;
        created_at: string;
      }
    | undefined;

  if (existing) {
    return {
      ok: true,
      deduplicated: true,
      audit: {
        id: existing.id,
        action: existing.action,
        projectId: existing.project_id,
        username: existing.gitlab_username,
        ref: existing.ref,
        pipelineId: existing.pipeline_id,
        jobId: existing.job_id,
        previewSha: existing.preview_sha,
        actualSha: existing.actual_sha,
        variableKeys: existing.variable_keys
          ? (JSON.parse(existing.variable_keys) as string[])
          : [],
        outcome: existing.outcome,
        message: existing.message,
        createdAt: existing.created_at,
      },
    };
  }

  const store = getPreviewStore();
  const preview = store.get(params.confirmationToken);
  if (!preview || preview.expiresAt <= Date.now()) {
    store.delete(params.confirmationToken);
    return { ok: false, code: "expired", message: "Preview token expired; please preview again" };
  }

  if (preview.userId !== params.userId) {
    return {
      ok: false,
      code: "forbidden",
      message: "Preview token does not belong to current user",
    };
  }

  // Consume one-time token from memory
  store.delete(params.confirmationToken);

  const config = getConfig();
  const auditId = `act_${crypto.randomBytes(8).toString("hex")}`;
  const now = new Date().toISOString();
  // Store ONLY variable keys, NEVER variable values!
  const variableKeys = preview.variables.map((v) => v.key);

  let resultingPipelineId: number | null = preview.pipelineId ?? null;
  let actualSha: string | null = preview.previewSha;
  let outcome = "accepted";
  let message = "GitLab 已接受（演示模式）";
  let failureCode: "forbidden" | "conflict" | "upstream_error" | null = null;
  const actorUsername = params.username || preview.username;

  if (config.DEMO_MODE) {
    resultingPipelineId =
      preview.action === "create"
        ? 4822 + Math.floor(Math.random() * 50)
        : (preview.pipelineId ?? 4821);
  } else if (
    !isActionTargetAllowed({
      projectId: preview.projectId,
      projectPath: preview.projectPath,
      ref: preview.ref,
      action: preview.action,
    })
  ) {
    outcome = "rejected";
    message = `Action "${preview.action}" on ${preview.projectPath} (${preview.ref}) is not permitted by GITLAB_ACTION_TARGETS policy`;
    failureCode = "forbidden";
  } else {
    const oauthConfigured = Boolean(
      config.GITLAB_OAUTH_CLIENT_ID && config.GITLAB_OAUTH_CLIENT_SECRET,
    );
    const useBearer = Boolean(params.accessToken);
    const token = useBearer
      ? params.accessToken!
      : oauthConfigured
        ? null
        : resolveActiveSecretKey();

    if (!token) {
      outcome = "rejected";
      message = oauthConfigured
        ? "GitLab OAuth sign-in is required to execute pipeline actions under your personal identity"
        : "No GitLab access token is configured for live pipeline actions";
      failureCode = "forbidden";
    } else {
      const client = new GitLabClient({
        baseUrl: config.GITLAB_BASE_URL,
        token,
        authMode: useBearer ? "bearer" : "private_token",
        maxConcurrency: config.GITLAB_REQUEST_CONCURRENCY,
      });
      const instanceId = new URL(config.GITLAB_BASE_URL).origin;

      try {
        if (preview.action === "create") {
          // Re-verify live branch HEAD commit SHA before creating pipeline
          if (preview.previewSha) {
            const liveHead = await client.getBranchHead(preview.projectId, preview.ref);
            if (liveHead && liveHead.sha !== preview.previewSha) {
              actualSha = liveHead.sha;
              outcome = "rejected";
              message = `Branch ${preview.ref} commit changed (${preview.previewSha.slice(0, 7)} -> ${liveHead.sha.slice(0, 7)}); please preview again`;
              failureCode = "conflict";
            }
          }

          if (!failureCode) {
            const created = await client.createPipeline(
              preview.projectId,
              preview.ref,
              preview.variables,
            );
            resultingPipelineId = created.id;
            actualSha = created.sha || preview.previewSha;
            message = `GitLab created pipeline #${created.id}`;

            db.prepare(
              `INSERT INTO pipelines (
                 instance_id, project_id, pipeline_id, ref, sha, status, source, web_url,
                 created_at, updated_at, duration_seconds
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(instance_id, project_id, pipeline_id) DO UPDATE SET
                 status = excluded.status,
                 updated_at = excluded.updated_at`,
            ).run(
              instanceId,
              preview.projectId,
              created.id,
              created.ref ?? preview.ref,
              created.sha ?? "",
              created.status ?? "pending",
              created.source ?? "api",
              created.web_url ?? null,
              created.created_at ?? now,
              created.updated_at ?? now,
              created.duration ?? null,
            );
            publishRealtimeEvent({
              type: "pipeline.updated",
              projectId: preview.projectId,
              pipelineId: created.id,
              status: created.status ?? "pending",
            });
          }
        } else if (preview.action === "retry") {
          if (!preview.pipelineId) {
            throw new GitLabApiError("upstream_error", "Missing pipelineId for retry action");
          }
          const retried = await client.retryPipeline(preview.projectId, preview.pipelineId);
          resultingPipelineId = retried.id;
          actualSha = retried.sha || preview.previewSha;
          message = `GitLab retried pipeline #${retried.id}`;

          db.prepare(
            `UPDATE pipelines SET status = ?, updated_at = ?
             WHERE instance_id = ? AND project_id = ? AND pipeline_id = ?`,
          ).run(
            retried.status ?? "pending",
            retried.updated_at ?? now,
            instanceId,
            preview.projectId,
            retried.id,
          );
          publishRealtimeEvent({
            type: "pipeline.updated",
            projectId: preview.projectId,
            pipelineId: retried.id,
            status: retried.status ?? "pending",
          });
        } else if (preview.action === "cancel") {
          if (!preview.pipelineId) {
            throw new GitLabApiError("upstream_error", "Missing pipelineId for cancel action");
          }
          const canceled = await client.cancelPipeline(preview.projectId, preview.pipelineId);
          resultingPipelineId = canceled.id;
          actualSha = canceled.sha || preview.previewSha;
          message = `GitLab canceled pipeline #${canceled.id}`;

          db.prepare(
            `UPDATE pipelines SET status = ?, updated_at = ?
             WHERE instance_id = ? AND project_id = ? AND pipeline_id = ?`,
          ).run(
            canceled.status ?? "canceled",
            canceled.updated_at ?? now,
            instanceId,
            preview.projectId,
            canceled.id,
          );
          publishRealtimeEvent({
            type: "pipeline.updated",
            projectId: preview.projectId,
            pipelineId: canceled.id,
            status: canceled.status ?? "canceled",
          });
        } else if (preview.action === "play") {
          if (!preview.jobId) {
            throw new GitLabApiError("upstream_error", "Missing jobId for manual play action");
          }
          const played = await client.playJob(preview.projectId, preview.jobId, preview.variables);
          resultingPipelineId = played.pipeline?.id ?? preview.pipelineId ?? null;
          message = `GitLab started manual job ${played.name} (#${played.id})`;

          db.prepare(
            `UPDATE jobs SET status = ?, updated_at = ?
             WHERE instance_id = ? AND project_id = ? AND job_id = ?`,
          ).run(played.status ?? "pending", now, instanceId, preview.projectId, played.id);
          publishRealtimeEvent({
            type: "job.updated",
            projectId: preview.projectId,
            pipelineId: resultingPipelineId ?? undefined,
            jobId: played.id,
            status: played.status ?? "pending",
          });
        }
      } catch (err) {
        if (err instanceof GitLabApiError) {
          outcome = err.kind === "network_error" ? "needs_verification" : "rejected";
          message = err.message;
          failureCode =
            err.kind === "forbidden" || err.kind === "invalid_credentials"
              ? "forbidden"
              : "upstream_error";
        } else {
          outcome = "needs_verification";
          message = err instanceof Error ? err.message : "Unexpected error calling GitLab";
          failureCode = "upstream_error";
        }
      }
    }
  }

  db.prepare(
    `INSERT INTO action_audit (
       id, token_digest, gitlab_user_id, gitlab_username, project_id, ref, action, pipeline_id, job_id,
       preview_sha, actual_sha, variable_keys, outcome, message, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    auditId,
    tokenDigest,
    params.userId,
    actorUsername,
    preview.projectId,
    preview.ref,
    preview.action,
    resultingPipelineId,
    preview.jobId ?? null,
    preview.previewSha,
    actualSha,
    JSON.stringify(variableKeys),
    outcome,
    message,
    now,
  );

  const auditRecord: ActionAuditRecord = {
    id: auditId,
    action: preview.action,
    projectId: preview.projectId,
    username: actorUsername,
    ref: preview.ref,
    pipelineId: resultingPipelineId,
    jobId: preview.jobId ?? null,
    previewSha: preview.previewSha,
    actualSha,
    variableKeys,
    outcome,
    message,
    createdAt: now,
  };

  if (failureCode) {
    return {
      ok: false,
      code: failureCode,
      message,
      audit: auditRecord,
    };
  }

  return {
    ok: true,
    deduplicated: false,
    audit: auditRecord,
  };
}

export function listUserActionAudit(userId?: number): ActionAuditRecord[] {
  const db = getDb();
  const rows = (
    userId !== undefined
      ? db
          .prepare(
            `SELECT id, action, project_id, gitlab_username, ref, pipeline_id, job_id, preview_sha, actual_sha,
                    variable_keys, outcome, message, created_at
             FROM action_audit
             WHERE gitlab_user_id = ?
             ORDER BY created_at DESC
             LIMIT 30`,
          )
          .all(userId)
      : db
          .prepare(
            `SELECT id, action, project_id, gitlab_username, ref, pipeline_id, job_id, preview_sha, actual_sha,
                    variable_keys, outcome, message, created_at
             FROM action_audit
             ORDER BY created_at DESC
             LIMIT 30`,
          )
          .all()
  ) as Array<{
    id: string;
    action: string;
    project_id: number;
    gitlab_username: string | null;
    ref: string | null;
    pipeline_id: number | null;
    job_id: number | null;
    preview_sha: string | null;
    actual_sha: string | null;
    variable_keys: string | null;
    outcome: string;
    message: string | null;
    created_at: string;
  }>;

  if (rows.length === 0 && getConfig().DEMO_MODE) {
    return [
      {
        id: "act_demo_1",
        action: "retry",
        projectId: 103,
        username: "lin",
        ref: "develop",
        pipelineId: 4811,
        jobId: null,
        previewSha: "3c8e12d",
        actualSha: "3c8e12d",
        variableKeys: [],
        outcome: "accepted",
        message: "worker · #4811",
        createdAt: "2026-11-26T14:10:00.000Z",
      },
      {
        id: "act_demo_2",
        action: "cancel",
        projectId: 104,
        username: "lin",
        ref: "main",
        pipelineId: 4793,
        jobId: null,
        previewSha: "c77a9e1",
        actualSha: "c77a9e1",
        variableKeys: [],
        outcome: "needs_verification",
        message: "web-store · #4793",
        createdAt: "2026-11-26T13:47:00.000Z",
      },
      {
        id: "act_demo_3",
        action: "play",
        projectId: 101,
        username: "lin",
        ref: "main",
        pipelineId: 4821,
        jobId: 904,
        previewSha: "6a18c2d",
        actualSha: "6a18c2d",
        variableKeys: [],
        outcome: "rejected",
        message: "api-gateway · deploy_production",
        createdAt: "2026-11-26T13:28:00.000Z",
      },
    ];
  }

  return rows.map((r) => ({
    id: r.id,
    action: r.action,
    projectId: r.project_id,
    username: r.gitlab_username,
    ref: r.ref,
    pipelineId: r.pipeline_id,
    jobId: r.job_id,
    previewSha: r.preview_sha,
    actualSha: r.actual_sha,
    variableKeys: r.variable_keys ? (JSON.parse(r.variable_keys) as string[]) : [],
    outcome: r.outcome,
    message: r.message,
    createdAt: r.created_at,
  }));
}
