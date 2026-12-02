import { getConfig } from "@/lib/config";
import { getDb } from "@/lib/db";
import { GitLabClient } from "@/lib/gitlab/client";
import { resolveActiveSecretKey } from "@/lib/services/monitoring";
import type { StageNode, StageStatus } from "@/components/stage-stepper";

export interface ProjectOverviewItem {
  projectId: number;
  name: string;
  pathWithNamespace: string;
  repoUrl: string;
  pipelineUrl: string | null;
  group: string;
  pipelineId: number | null;
  ref: string;
  sha: string | null;
  status: string;
  updatedAt: string | null;
  ciConfigStatus: string;
  stages: StageNode[];
}

export interface PipelineHistoryItem {
  pipelineId: number;
  projectId: number;
  ref: string;
  sha: string;
  commitTitle: string;
  source: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  durationSeconds: number | null;
}

export interface PipelineJobItem {
  jobId: number;
  name: string;
  stage: string;
  status: string;
  durationSeconds: number | null;
  environmentName: string | null;
  canPlay: boolean;
  denialReason: string | null;
}

export interface PipelineDetailView {
  projectId: number;
  projectPath: string;
  repoUrl: string;
  pipelineUrl: string;
  commitUrl: string;
  pipelineId: number;
  ref: string;
  refProtected: boolean;
  sha: string;
  commitTitle: string;
  source: string;
  status: string;
  createdAt: string;
  durationSeconds: number | null;
  stages: Array<{
    name: string;
    jobs: PipelineJobItem[];
  }>;
}

const DEMO_OVERVIEW: Omit<ProjectOverviewItem, "repoUrl" | "pipelineUrl">[] = [
  {
    projectId: 101,
    name: "api-gateway",
    pathWithNamespace: "platform/api-gateway",
    group: "platform",
    pipelineId: 4821,
    ref: "main",
    sha: "6a18c2d",
    status: "manual",
    updatedAt: "2026-11-26T14:26:00.000Z",
    ciConfigStatus: "configured",
    stages: [
      { name: "build", status: "ok", duration: "1m 32s" },
      { name: "test", status: "ok", duration: "48s" },
      { name: "deploy", status: "wait" },
    ],
  },
  {
    projectId: 102,
    name: "release-agent",
    pathWithNamespace: "platform/release-agent",
    group: "platform",
    pipelineId: 4818,
    ref: "develop",
    sha: "91f0b4a",
    status: "running",
    updatedAt: "2026-11-26T14:23:00.000Z",
    ciConfigStatus: "configured",
    stages: [
      { name: "build", status: "ok", duration: "1m 05s" },
      { name: "test", status: "run" },
      { name: "deploy", status: "pending" },
    ],
  },
  {
    projectId: 103,
    name: "worker",
    pathWithNamespace: "platform/worker",
    group: "platform",
    pipelineId: 4811,
    ref: "develop",
    sha: "3c8e12d",
    status: "failed",
    updatedAt: "2026-11-26T13:52:00.000Z",
    ciConfigStatus: "configured",
    stages: [
      { name: "build", status: "ok", duration: "54s" },
      { name: "test", status: "err", duration: "1m 18s" },
      { name: "deploy", status: "pending" },
    ],
  },
  {
    projectId: 104,
    name: "web-store",
    pathWithNamespace: "apps/web-store",
    group: "apps",
    pipelineId: 4816,
    ref: "main",
    sha: "c77a9e1",
    status: "success",
    updatedAt: "2026-11-26T14:18:00.000Z",
    ciConfigStatus: "configured",
    stages: [
      { name: "build", status: "ok", duration: "1m 12s" },
      { name: "test", status: "ok", duration: "36s" },
      { name: "deploy", status: "ok", duration: "24s" },
    ],
  },
  {
    projectId: 105,
    name: "docs-site",
    pathWithNamespace: "apps/docs-site",
    group: "apps",
    pipelineId: 4804,
    ref: "main",
    sha: "44b19f0",
    status: "success",
    updatedAt: "2026-11-26T13:36:00.000Z",
    ciConfigStatus: "configured",
    stages: [
      { name: "build", status: "ok", duration: "42s" },
      { name: "deploy", status: "ok", duration: "15s" },
    ],
  },
  {
    projectId: 106,
    name: "cache-tools",
    pathWithNamespace: "platform/cache-tools",
    group: "platform",
    pipelineId: null,
    ref: "main",
    sha: null,
    status: "none",
    updatedAt: null,
    ciConfigStatus: "missing",
    stages: [],
  },
];

const DEMO_HISTORY: PipelineHistoryItem[] = [
  {
    pipelineId: 4821,
    projectId: 101,
    ref: "main",
    sha: "6a18c2d",
    commitTitle: "Update API health check",
    source: "push",
    status: "manual",
    createdAt: "2026-11-26T14:18:36.000Z",
    updatedAt: "2026-11-26T14:26:00.000Z",
    durationSeconds: 140,
  },
  {
    pipelineId: 4809,
    projectId: 101,
    ref: "main",
    sha: "e8423c1",
    commitTitle: "Add request tracing",
    source: "api",
    status: "success",
    createdAt: "2026-11-26T10:15:00.000Z",
    updatedAt: "2026-11-26T10:18:08.000Z",
    durationSeconds: 188,
  },
  {
    pipelineId: 4798,
    projectId: 101,
    ref: "main",
    sha: "fa7321b",
    commitTitle: "Update integration tests",
    source: "push",
    status: "failed",
    createdAt: "2026-11-25T16:20:00.000Z",
    updatedAt: "2026-11-25T16:22:16.000Z",
    durationSeconds: 136,
  },
  {
    pipelineId: 4786,
    projectId: 101,
    ref: "develop",
    sha: "98c4d7f",
    commitTitle: "Update lint rules",
    source: "web",
    status: "canceled",
    createdAt: "2026-11-25T13:48:00.000Z",
    updatedAt: "2026-11-25T13:49:10.000Z",
    durationSeconds: null,
  },
  {
    pipelineId: 4771,
    projectId: 101,
    ref: "main",
    sha: "a8135be",
    commitTitle: "Add API timeout settings",
    source: "schedule",
    status: "success",
    createdAt: "2026-11-24T09:30:00.000Z",
    updatedAt: "2026-11-24T09:34:05.000Z",
    durationSeconds: 245,
  },
];

function mapJobStatusToStageStatus(status: string): StageStatus {
  if (status === "success") return "ok";
  if (status === "manual") return "wait";
  if (status === "running" || status === "pending" || status === "preparing") return "run";
  if (status === "failed") return "err";
  return "pending";
}

function summarizeStagesFromJobs(
  jobs: Array<{ stage: string; status: string; duration_seconds: number | null }>,
): StageNode[] {
  const stageMap = new Map<string, { statuses: string[]; duration: number }>();
  for (const job of jobs) {
    const entry = stageMap.get(job.stage) ?? { statuses: [], duration: 0 };
    entry.statuses.push(job.status);
    if (job.duration_seconds) entry.duration += job.duration_seconds;
    stageMap.set(job.stage, entry);
  }

  return [...stageMap.entries()].map(([name, info]) => {
    let status: StageStatus = "pending";
    if (info.statuses.includes("failed")) status = "err";
    else if (info.statuses.includes("running") || info.statuses.includes("pending")) status = "run";
    else if (info.statuses.includes("manual")) status = "wait";
    else if (info.statuses.every((s) => s === "success")) status = "ok";
    else status = mapJobStatusToStageStatus(info.statuses[0] ?? "created");

    return {
      name,
      status,
      duration: info.duration > 0 ? `${info.duration}s` : undefined,
    };
  });
}

export function listOverviewProjects(filters?: {
  q?: string;
  group?: string;
  status?: string;
  page?: number;
  pageSize?: number;
  includeAll?: boolean;
}): {
  items: ProjectOverviewItem[];
  groups: string[];
  statusCounts: Record<string, number>;
  total: number;
  page: number;
  pageSize: number;
  demoMode: boolean;
} {
  const config = getConfig();
  const includeAll = filters?.includeAll === true;
  const page = includeAll ? 1 : Math.max(1, filters?.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, filters?.pageSize ?? 50));

  const baseUrl = config.GITLAB_BASE_URL.replace(/\/+$/, "");
  let allItems: ProjectOverviewItem[];
  if (config.DEMO_MODE) {
    allItems = DEMO_OVERVIEW.map((item) => ({
      ...item,
      repoUrl: `${baseUrl}/${item.pathWithNamespace}`,
      pipelineUrl: item.pipelineId
        ? `${baseUrl}/${item.pathWithNamespace}/-/pipelines/${item.pipelineId}`
        : null,
    }));
  } else {
    const db = getDb();
    const instanceId = new URL(config.GITLAB_BASE_URL).origin;
    const rows = db
      .prepare(
        `SELECT p.project_id, p.name, p.path_with_namespace, p.namespace_name,
                p.default_branch, p.ci_config_status,
                pl.pipeline_id, pl.ref, pl.sha, pl.status, pl.updated_at
         FROM projects p
         LEFT JOIN pipelines pl
           ON pl.instance_id = p.instance_id
          AND pl.project_id = p.project_id
          AND pl.pipeline_id = (
            SELECT MAX(p2.pipeline_id) FROM pipelines p2
            WHERE p2.instance_id = p.instance_id AND p2.project_id = p.project_id
          )
         WHERE p.instance_id = ? AND p.access_status = 'active'
         ORDER BY COALESCE(pl.updated_at, '') DESC, p.project_id ASC`,
      )
      .all(instanceId) as Array<{
      project_id: number;
      name: string;
      path_with_namespace: string;
      namespace_name: string;
      default_branch: string | null;
      ci_config_status: string;
      pipeline_id: number | null;
      ref: string | null;
      sha: string | null;
      status: string | null;
      updated_at: string | null;
    }>;

    const latestJobRows = db
      .prepare(
        `SELECT j.project_id, j.pipeline_id, j.stage, j.status, j.duration_seconds
         FROM jobs j
         INNER JOIN (
           SELECT p.project_id, MAX(pl.pipeline_id) AS latest_pipeline_id
           FROM projects p
           INNER JOIN pipelines pl
             ON pl.instance_id = p.instance_id AND pl.project_id = p.project_id
           WHERE p.instance_id = ? AND p.access_status = 'active'
           GROUP BY p.project_id
         ) latest
           ON latest.project_id = j.project_id
          AND latest.latest_pipeline_id = j.pipeline_id
         WHERE j.instance_id = ?
         ORDER BY j.job_id ASC`,
      )
      .all(instanceId, instanceId) as Array<{
      project_id: number;
      pipeline_id: number;
      stage: string;
      status: string;
      duration_seconds: number | null;
    }>;

    const jobsByPipelineKey = new Map<
      string,
      Array<{ stage: string; status: string; duration_seconds: number | null }>
    >();
    for (const j of latestJobRows) {
      const key = `${j.project_id}:${j.pipeline_id}`;
      const list = jobsByPipelineKey.get(key) ?? [];
      list.push({ stage: j.stage, status: j.status, duration_seconds: j.duration_seconds });
      jobsByPipelineKey.set(key, list);
    }

    allItems = rows.map((r) => {
      const stages = r.pipeline_id
        ? summarizeStagesFromJobs(jobsByPipelineKey.get(`${r.project_id}:${r.pipeline_id}`) ?? [])
        : [];
      return {
        projectId: r.project_id,
        name: r.name,
        pathWithNamespace: r.path_with_namespace,
        repoUrl: `${baseUrl}/${r.path_with_namespace}`,
        pipelineUrl: r.pipeline_id
          ? `${baseUrl}/${r.path_with_namespace}/-/pipelines/${r.pipeline_id}`
          : null,
        group: r.namespace_name,
        pipelineId: r.pipeline_id,
        ref: r.ref ?? r.default_branch ?? "main",
        sha: r.sha,
        status: r.status ?? "none",
        updatedAt: r.updated_at,
        ciConfigStatus: r.ci_config_status,
        stages,
      };
    });
  }

  const groups = [...new Set(allItems.map((i) => i.group).filter(Boolean))].sort();

  const q = filters?.q?.trim().toLowerCase();
  const group = filters?.group && filters.group !== "all" ? filters.group : null;
  const scoped = allItems.filter((item) => {
    if (group && item.group !== group) return false;
    if (
      q &&
      !item.name.toLowerCase().includes(q) &&
      !item.pathWithNamespace.toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });

  const statusCounts: Record<string, number> = { all: scoped.length };
  for (const item of scoped) {
    statusCounts[item.status] = (statusCounts[item.status] ?? 0) + 1;
  }

  const status = filters?.status && filters.status !== "all" ? filters.status : null;
  const filtered = status ? scoped.filter((item) => item.status === status) : scoped;
  const start = (page - 1) * pageSize;

  return {
    items: includeAll ? filtered : filtered.slice(start, start + pageSize),
    groups,
    statusCounts,
    total: filtered.length,
    page,
    pageSize: includeAll ? filtered.length : pageSize,
    demoMode: config.DEMO_MODE,
  };
}

export function listProjectPipelineHistory(
  projectId: number,
  filters?: {
    ref?: string;
    status?: string;
    page?: number;
    pageSize?: number;
  },
): {
  projectPath: string;
  items: PipelineHistoryItem[];
  total: number;
  page: number;
  pageSize: number;
} | null {
  const config = getConfig();
  const page = Math.max(1, filters?.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, filters?.pageSize ?? 50));

  if (config.DEMO_MODE) {
    const project = DEMO_OVERVIEW.find((p) => p.projectId === projectId) ?? DEMO_OVERVIEW[0];
    let list = DEMO_HISTORY.map((h) => ({ ...h, projectId: project.projectId }));
    if (filters?.ref && filters.ref !== "all") list = list.filter((i) => i.ref === filters.ref);
    if (filters?.status && filters.status !== "all") {
      list = list.filter((i) => i.status === filters.status);
    }
    const start = (page - 1) * pageSize;
    return {
      projectPath: project.pathWithNamespace,
      items: list.slice(start, start + pageSize),
      total: list.length,
      page,
      pageSize,
    };
  }

  const db = getDb();
  const instanceId = new URL(config.GITLAB_BASE_URL).origin;
  const proj = db
    .prepare(
      "SELECT path_with_namespace FROM projects WHERE instance_id = ? AND project_id = ? AND access_status = 'active'",
    )
    .get(instanceId, projectId) as { path_with_namespace: string } | undefined;

  if (!proj) return null;

  const where = ["instance_id = ?", "project_id = ?"];
  const args: Array<string | number> = [instanceId, projectId];
  if (filters?.ref && filters.ref !== "all") {
    where.push("ref = ?");
    args.push(filters.ref);
  }
  if (filters?.status && filters.status !== "all") {
    where.push("status = ?");
    args.push(filters.status);
  }

  const totalRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM pipelines WHERE ${where.join(" AND ")}`)
    .get(...args) as { cnt: number };

  const rows = db
    .prepare(
      `SELECT pipeline_id, project_id, ref, sha, commit_title, source, status,
              created_at, updated_at, duration_seconds
       FROM pipelines
       WHERE ${where.join(" AND ")}
       ORDER BY created_at DESC, pipeline_id DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...args, pageSize, (page - 1) * pageSize) as Array<{
    pipeline_id: number;
    project_id: number;
    ref: string;
    sha: string;
    commit_title: string | null;
    source: string | null;
    status: string;
    created_at: string;
    updated_at: string;
    duration_seconds: number | null;
  }>;

  return {
    projectPath: proj.path_with_namespace,
    items: rows.map((r) => ({
      pipelineId: r.pipeline_id,
      projectId: r.project_id,
      ref: r.ref,
      sha: r.sha,
      commitTitle: r.commit_title ?? "",
      source: r.source ?? "push",
      status: r.status,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      durationSeconds: r.duration_seconds,
    })),
    total: totalRow.cnt,
    page,
    pageSize,
  };
}

export function getPipelineDetail(
  projectId: number,
  pipelineId: number,
): PipelineDetailView | null {
  const config = getConfig();
  const baseUrl = config.GITLAB_BASE_URL.replace(/\/+$/, "");
  if (config.DEMO_MODE) {
    return {
      projectId: 101,
      projectPath: "platform / api-gateway",
      repoUrl: `${baseUrl}/platform/api-gateway`,
      pipelineUrl: `${baseUrl}/platform/api-gateway/-/pipelines/4821`,
      commitUrl: `${baseUrl}/platform/api-gateway/-/commit/6a18c2d`,
      pipelineId: 4821,
      ref: "main",
      refProtected: true,
      sha: "6a18c2d",
      commitTitle: "Update API health check",
      source: "push",
      status: "manual",
      createdAt: "2026-11-26T14:18:36.000Z",
      durationSeconds: 140,
      stages: [
        {
          name: "build",
          jobs: [
            {
              jobId: 901,
              name: "package",
              stage: "build",
              status: "success",
              durationSeconds: 92,
              environmentName: null,
              canPlay: false,
              denialReason: null,
            },
          ],
        },
        {
          name: "test",
          jobs: [
            {
              jobId: 902,
              name: "unit_tests",
              stage: "test",
              status: "success",
              durationSeconds: 48,
              environmentName: null,
              canPlay: false,
              denialReason: null,
            },
          ],
        },
        {
          name: "deploy",
          jobs: [
            {
              jobId: 903,
              name: "deploy_test",
              stage: "deploy",
              status: "manual",
              durationSeconds: null,
              environmentName: "test",
              canPlay: true,
              denialReason: null,
            },
            {
              jobId: 904,
              name: "deploy_production",
              stage: "deploy",
              status: "manual",
              durationSeconds: null,
              environmentName: "production",
              canPlay: false,
              denialReason: "GitLab 已拒绝，当前账号没有 production 环境的部署权限。",
            },
          ],
        },
      ],
    };
  }

  const db = getDb();
  const instanceId = new URL(config.GITLAB_BASE_URL).origin;
  const proj = db
    .prepare(
      "SELECT path_with_namespace FROM projects WHERE instance_id = ? AND project_id = ? AND access_status = 'active'",
    )
    .get(instanceId, projectId) as { path_with_namespace: string } | undefined;

  if (!proj) return null;

  const pl = db
    .prepare(
      `SELECT pipeline_id, ref, sha, commit_title, source, status, created_at, duration_seconds
       FROM pipelines
       WHERE instance_id = ? AND project_id = ? AND pipeline_id = ?`,
    )
    .get(instanceId, projectId, pipelineId) as
    | {
        pipeline_id: number;
        ref: string;
        sha: string;
        commit_title: string | null;
        source: string | null;
        status: string;
        created_at: string;
        duration_seconds: number | null;
      }
    | undefined;

  if (!pl) return null;

  const jobRows = db
    .prepare(
      `SELECT job_id, name, stage, status, duration_seconds, environment_name
       FROM jobs
       WHERE instance_id = ? AND project_id = ? AND pipeline_id = ?
       ORDER BY job_id ASC`,
    )
    .all(instanceId, projectId, pipelineId) as Array<{
    job_id: number;
    name: string;
    stage: string;
    status: string;
    duration_seconds: number | null;
    environment_name: string | null;
  }>;

  const stageGroups = new Map<string, PipelineJobItem[]>();
  for (const j of jobRows) {
    const arr = stageGroups.get(j.stage) ?? [];
    arr.push({
      jobId: j.job_id,
      name: j.name,
      stage: j.stage,
      status: j.status,
      durationSeconds: j.duration_seconds,
      environmentName: j.environment_name,
      canPlay: j.status === "manual",
      denialReason: null,
    });
    stageGroups.set(j.stage, arr);
  }

  return {
    projectId,
    projectPath: proj.path_with_namespace,
    repoUrl: `${baseUrl}/${proj.path_with_namespace}`,
    pipelineUrl: `${baseUrl}/${proj.path_with_namespace}/-/pipelines/${pl.pipeline_id}`,
    commitUrl: `${baseUrl}/${proj.path_with_namespace}/-/commit/${pl.sha}`,
    pipelineId: pl.pipeline_id,
    ref: pl.ref,
    refProtected: pl.ref === "main" || pl.ref === "master",
    sha: pl.sha,
    commitTitle: pl.commit_title ?? "",
    source: pl.source ?? "push",
    status: pl.status,
    createdAt: pl.created_at,
    durationSeconds: pl.duration_seconds,
    stages: [...stageGroups.entries()].map(([name, jobs]) => ({ name, jobs })),
  };
}

export async function getPipelineDetailWithLiveJobs(
  projectId: number,
  pipelineId: number,
): Promise<PipelineDetailView | null> {
  const config = getConfig();
  let detail = getPipelineDetail(projectId, pipelineId);
  if (config.DEMO_MODE) return detail;

  const db = getDb();
  const instanceId = new URL(config.GITLAB_BASE_URL).origin;
  const activeProj = db
    .prepare(
      "SELECT project_id FROM projects WHERE instance_id = ? AND project_id = ? AND access_status = 'active'",
    )
    .get(instanceId, projectId);
  if (!activeProj) return null;

  const token = resolveActiveSecretKey();
  if (!token) return detail;

  const client = new GitLabClient({
    baseUrl: config.GITLAB_BASE_URL,
    token,
    maxConcurrency: config.GITLAB_REQUEST_CONCURRENCY,
  });

  // 1. If this historical pipeline was not synced locally yet (or lacks duration), fetch it live from GitLab
  if (
    !detail ||
    (detail.durationSeconds === null && ["success", "failed"].includes(detail.status))
  ) {
    try {
      const livePl = await client.getPipelineDetail(projectId, pipelineId);
      const nowIso = new Date().toISOString();
      db.prepare(
        `INSERT INTO pipelines (
           instance_id, project_id, pipeline_id, ref, sha, source, status,
           duration_seconds, web_url, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(instance_id, project_id, pipeline_id) DO UPDATE SET
           status = excluded.status,
           duration_seconds = COALESCE(excluded.duration_seconds, pipelines.duration_seconds),
           web_url = COALESCE(excluded.web_url, pipelines.web_url),
           updated_at = excluded.updated_at`,
      ).run(
        instanceId,
        projectId,
        livePl.id,
        livePl.ref,
        livePl.sha,
        livePl.source ?? null,
        livePl.status,
        typeof livePl.duration === "number" ? Math.round(livePl.duration) : null,
        livePl.web_url ?? null,
        livePl.created_at ?? nowIso,
        livePl.updated_at ?? nowIso,
      );
      detail = getPipelineDetail(projectId, pipelineId);
    } catch {
      if (!detail) return null;
    }
  }

  if (!detail || detail.stages.length > 0) {
    return detail;
  }

  // 2. Fetch live jobs for this pipeline and cache them in SQLite
  try {
    const jobs = await client.listPipelineJobs(projectId, pipelineId);
    if (jobs.length === 0) return detail;

    const nowIso = new Date().toISOString();
    db.exec("BEGIN IMMEDIATE");
    try {
      for (const j of jobs) {
        const statusAt = j.finished_at ?? j.started_at ?? j.created_at ?? nowIso;
        db.prepare(
          `INSERT INTO jobs (
             instance_id, project_id, job_id, pipeline_id, name, stage, status,
             duration_seconds, status_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(instance_id, project_id, job_id) DO UPDATE SET
             status = excluded.status,
             duration_seconds = COALESCE(excluded.duration_seconds, jobs.duration_seconds),
             status_at = excluded.status_at,
             updated_at = excluded.updated_at`,
        ).run(
          instanceId,
          projectId,
          j.id,
          pipelineId,
          j.name,
          j.stage,
          j.status,
          typeof j.duration === "number" ? Math.round(j.duration) : null,
          statusAt,
          nowIso,
        );
      }
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }

    return getPipelineDetail(projectId, pipelineId);
  } catch {
    return detail;
  }
}
