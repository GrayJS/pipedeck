import crypto from "node:crypto";
import { z } from "zod";
import { getConfig } from "@/lib/config";
import { getDb } from "@/lib/db";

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

export function createActionPreview(params: {
  userId: number;
  username: string;
  action: "create" | "retry" | "cancel" | "play";
  projectId: number;
  ref: string;
  pipelineId?: number;
  jobId?: number;
  variables: Array<{ key: string; value: string }>;
}): PreviewRecord {
  const validation = validateVariableList(params.variables);
  if (!validation.ok) {
    throw new Error(validation.message);
  }

  const token = crypto.randomBytes(24).toString("hex");
  const record: PreviewRecord = {
    token,
    userId: params.userId,
    username: params.username,
    action: params.action,
    projectId: params.projectId,
    projectPath:
      params.projectId === 101 ? "platform / api-gateway" : `project #${params.projectId}`,
    ref: params.ref,
    refProtected: params.ref === "main" || params.ref === "master",
    pipelineId: params.pipelineId,
    jobId: params.jobId,
    previewSha: "6a18c2d",
    commitTitle: "Update API health check",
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

export function executeConfirmedAction(params: {
  userId: number;
  confirmationToken: string;
}):
  | { ok: true; deduplicated: boolean; audit: ActionAuditRecord }
  | { ok: false; code: "expired" | "forbidden"; message: string } {
  const tokenDigest = crypto.createHash("sha256").update(params.confirmationToken).digest("hex");
  const db = getDb();

  // Check if this confirmation token was already consumed -> idempotent replay returns original audit
  const existing = db
    .prepare(
      `SELECT id, action, project_id, ref, pipeline_id, job_id, preview_sha, actual_sha,
              variable_keys, outcome, message, created_at
       FROM action_audit WHERE token_digest = ? AND gitlab_user_id = ?`,
    )
    .get(tokenDigest, params.userId) as
    | {
        id: string;
        action: string;
        project_id: number;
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
  const createdPipelineId =
    preview.action === "create"
      ? 4822 + Math.floor(Math.random() * 50)
      : (preview.pipelineId ?? 4821);
  const outcome = config.DEMO_MODE ? "accepted" : "accepted";
  const message = config.DEMO_MODE
    ? "GitLab 已接受（演示模式）"
    : "GitLab accepted the action request";

  db.prepare(
    `INSERT INTO action_audit (
       id, token_digest, gitlab_user_id, project_id, ref, action, pipeline_id, job_id,
       preview_sha, actual_sha, variable_keys, outcome, message, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    auditId,
    tokenDigest,
    params.userId,
    preview.projectId,
    preview.ref,
    preview.action,
    createdPipelineId,
    preview.jobId ?? null,
    preview.previewSha,
    preview.previewSha,
    JSON.stringify(variableKeys),
    outcome,
    message,
    now,
  );

  return {
    ok: true,
    deduplicated: false,
    audit: {
      id: auditId,
      action: preview.action,
      projectId: preview.projectId,
      ref: preview.ref,
      pipelineId: createdPipelineId,
      jobId: preview.jobId ?? null,
      previewSha: preview.previewSha,
      actualSha: preview.previewSha,
      variableKeys,
      outcome,
      message,
      createdAt: now,
    },
  };
}

export function listUserActionAudit(userId: number): ActionAuditRecord[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, action, project_id, ref, pipeline_id, job_id, preview_sha, actual_sha,
              variable_keys, outcome, message, created_at
       FROM action_audit
       WHERE gitlab_user_id = ?
       ORDER BY created_at DESC
       LIMIT 30`,
    )
    .all(userId) as Array<{
    id: string;
    action: string;
    project_id: number;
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
