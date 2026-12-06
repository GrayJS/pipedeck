import crypto from "node:crypto";
import type {
  ActionAuditRecord,
  ActionExecuteResponse,
  ActionPreviewRequest,
  ActionPreviewResponse,
  JobTraceResponse,
  MetricDaysWindow,
  NotificationItem,
  NotificationsResponse,
  OverviewResponse,
  PipelineDetailView,
  PipelineHistoryItem,
  PipelineHistoryResponse,
  ProjectMetricsView,
  ProjectOverviewItem,
  SyncTriggerResponse,
} from "../shared/types.js";

const DEMO_GITLAB_BASE = "https://gitlab.example.com";

const DEMO_PROJECTS: ProjectOverviewItem[] = [
  {
    projectId: 101,
    name: "api-gateway",
    pathWithNamespace: "platform/api-gateway",
    repoUrl: `${DEMO_GITLAB_BASE}/platform/api-gateway`,
    pipelineUrl: `${DEMO_GITLAB_BASE}/platform/api-gateway/-/pipelines/4821`,
    group: "platform",
    pipelineId: 4821,
    ref: "main",
    sha: "6a18c2d9",
    status: "manual",
    updatedAt: "2026-12-04T08:26:00.000Z",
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
    repoUrl: `${DEMO_GITLAB_BASE}/platform/release-agent`,
    pipelineUrl: `${DEMO_GITLAB_BASE}/platform/release-agent/-/pipelines/4818`,
    group: "platform",
    pipelineId: 4818,
    ref: "develop",
    sha: "91f0b4a2",
    status: "running",
    updatedAt: "2026-12-04T08:23:00.000Z",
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
    repoUrl: `${DEMO_GITLAB_BASE}/platform/worker`,
    pipelineUrl: `${DEMO_GITLAB_BASE}/platform/worker/-/pipelines/4811`,
    group: "platform",
    pipelineId: 4811,
    ref: "develop",
    sha: "3c8e12df",
    status: "failed",
    updatedAt: "2026-12-04T07:52:00.000Z",
    ciConfigStatus: "configured",
    stages: [
      { name: "build", status: "ok", duration: "54s" },
      { name: "test", status: "err", duration: "1m 18s" },
      { name: "deploy", status: "pending" },
    ],
  },
  {
    projectId: 104,
    name: "web-console",
    pathWithNamespace: "frontend/web-console",
    repoUrl: `${DEMO_GITLAB_BASE}/frontend/web-console`,
    pipelineUrl: `${DEMO_GITLAB_BASE}/frontend/web-console/-/pipelines/4809`,
    group: "frontend",
    pipelineId: 4809,
    ref: "main",
    sha: "c42d991a",
    status: "success",
    updatedAt: "2026-12-04T07:35:00.000Z",
    ciConfigStatus: "configured",
    stages: [
      { name: "build", status: "ok", duration: "1m 12s" },
      { name: "test", status: "ok", duration: "36s" },
      { name: "deploy", status: "ok", duration: "44s" },
    ],
  },
  {
    projectId: 105,
    name: "etl-pipeline",
    pathWithNamespace: "data/etl-pipeline",
    repoUrl: `${DEMO_GITLAB_BASE}/data/etl-pipeline`,
    pipelineUrl: `${DEMO_GITLAB_BASE}/data/etl-pipeline/-/pipelines/4795`,
    group: "data",
    pipelineId: 4795,
    ref: "release/v2.4",
    sha: "77be301c",
    status: "failed",
    updatedAt: "2026-12-04T06:40:00.000Z",
    ciConfigStatus: "configured",
    stages: [
      { name: "lint", status: "ok", duration: "22s" },
      { name: "integration", status: "err", duration: "3m 11s" },
      { name: "publish", status: "pending" },
    ],
  },
  {
    projectId: 106,
    name: "k8s-manifests",
    pathWithNamespace: "infra/k8s-manifests",
    repoUrl: `${DEMO_GITLAB_BASE}/infra/k8s-manifests`,
    pipelineUrl: `${DEMO_GITLAB_BASE}/infra/k8s-manifests/-/pipelines/4788`,
    group: "infra",
    pipelineId: 4788,
    ref: "main",
    sha: "110fa82b",
    status: "success",
    updatedAt: "2026-12-04T05:18:00.000Z",
    ciConfigStatus: "configured",
    stages: [
      { name: "validate", status: "ok", duration: "18s" },
      { name: "plan", status: "ok", duration: "29s" },
    ],
  },
];

const DEMO_TRACES: Record<number, string> = {
  901: [
    "14:18:38 Running with gitlab-runner 17.6.0 on runner-14 (docker)",
    "14:18:42 $ pnpm install --frozen-lockfile",
    "14:19:15 $ pnpm build",
    "14:19:54 Using registry token [MASKED] for container push",
    "14:20:09 ✓ Artifact dist/ uploaded (14.2 MB) · Job succeeded in 1m 32s",
  ].join("\n"),
  902: [
    "14:20:14 Running with gitlab-runner 17.6.0 on runner-08 (docker)",
    "14:20:18 $ pnpm test",
    "14:20:51 Test Files  14 passed (14)",
    "14:20:51      Tests  142 passed (142)",
    "14:21:02 ✓ Job succeeded in 48s",
  ].join("\n"),
  903: [
    "Manual job awaiting operator approval for environment: production.",
    "Run `deploy-production` when ready to roll out commit 6a18c2d9.",
  ].join("\n"),
  911: [
    "13:50:12 Running with gitlab-runner 17.6.0 on runner-03 (docker)",
    "13:50:16 $ pnpm install --frozen-lockfile",
    "13:50:48 $ pnpm build",
    "13:51:06 ✓ Build completed in 54s",
  ].join("\n"),
  912: [
    "13:51:10 Running with gitlab-runner 17.6.0 on runner-03 (docker)",
    "13:51:14 $ pnpm test:unit",
    "13:51:28  FAIL  src/queue/retry-scheduler.test.ts > RetryScheduler > backs off exponentially on 429",
    "13:51:28 AssertionError: expected 1500 to be greater than or equal to 2000",
    "13:51:28   ❯ src/queue/retry-scheduler.test.ts:84:24",
    "13:51:28     82|     const delay = scheduler.nextDelayMs(2, { retryAfter: null });",
    "13:51:28     83|     expect(delay).toBeLessThanOrEqual(4000);",
    "13:51:28     84|     expect(delay).toBeGreaterThanOrEqual(2000);",
    "13:51:28       |                        ^",
    "13:51:29  FAIL  src/queue/consumer.test.ts > Consumer > releases lock when handler rejects",
    "13:51:29 TypeError: Cannot read properties of undefined (reading 'release')",
    "13:51:29   ❯ src/queue/consumer.ts:141:19",
    "13:51:29   ❯ src/queue/consumer.test.ts:62:5",
    "13:51:30 ENV: REDIS_PASSWORD=[MASKED] GITLAB_TOKEN=[MASKED]",
    "13:51:30 Test Files  2 failed | 19 passed (21)",
    "13:51:30      Tests  2 failed | 184 passed (186)",
    "13:52:28 ERROR: Job failed: exit code 1",
  ].join("\n"),
  921: [
    "06:36:40 Running with gitlab-runner 17.6.0 on runner-data-02 (kubernetes)",
    "06:36:45 $ pytest tests/integration --maxfail=3",
    "06:39:42 FAILED tests/integration/test_clickhouse_sink.py::test_batch_flush_timeout",
    "06:39:42 sqlalchemy.exc.OperationalError: (psycopg2.OperationalError) connection to server at \"pg-staging.internal\" (10.24.8.15), port 5432 failed: timeout expired",
    "06:39:43 Authorization: Bearer [MASKED]",
    "06:39:51 ERROR: Job failed: exit code 1",
  ].join("\n"),
};

interface StoredDemoPreview {
  token: string;
  request: ActionPreviewRequest;
  projectPath: string;
  previewSha: string;
  expiresAt: number;
}

const demoPreviews = new Map<string, StoredDemoPreview>();
const demoAuditLog: ActionAuditRecord[] = [
  {
    id: "aud-demo-1001",
    action: "retry",
    projectId: 103,
    username: "alex",
    ref: "develop",
    pipelineId: 4804,
    jobId: null,
    previewSha: "2f91ab0c",
    actualSha: "2f91ab0c",
    variableKeys: [],
    outcome: "succeeded",
    message: "Retried failed jobs on pipeline #4804",
    createdAt: "2026-12-04T06:15:00.000Z",
  },
  {
    id: "aud-demo-1000",
    action: "play",
    projectId: 101,
    username: "maya",
    ref: "main",
    pipelineId: 4799,
    jobId: 889,
    previewSha: "5e120f88",
    actualSha: "5e120f88",
    variableKeys: ["DEPLOY_RING"],
    outcome: "succeeded",
    message: "Triggered manual deploy-staging job",
    createdAt: "2026-12-03T18:42:00.000Z",
  },
];

export function getDemoOverview(filters?: {
  q?: string;
  group?: string;
  status?: string;
  page?: number;
  pageSize?: number;
}): OverviewResponse {
  const q = filters?.q?.trim().toLowerCase() ?? "";
  const group = filters?.group?.trim() ?? "";
  const status = filters?.status?.trim() ?? "";

  const groups = [...new Set(DEMO_PROJECTS.map((p) => p.group))].sort();
  const statusCounts: Record<string, number> = {};
  for (const item of DEMO_PROJECTS) {
    statusCounts[item.status] = (statusCounts[item.status] ?? 0) + 1;
  }

  const filtered = DEMO_PROJECTS.filter((p) => {
    if (group && group !== "all" && p.group !== group) return false;
    if (status && status !== "all" && p.status !== status) return false;
    if (
      q &&
      !p.name.toLowerCase().includes(q) &&
      !p.pathWithNamespace.toLowerCase().includes(q) &&
      !p.ref.toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });

  const page = Math.max(1, filters?.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, filters?.pageSize ?? 50));
  const start = (page - 1) * pageSize;

  return {
    items: filtered.slice(start, start + pageSize),
    groups,
    statusCounts,
    total: filtered.length,
    page,
    pageSize,
    demoMode: true,
  };
}

export function getDemoHistory(
  projectId: number,
  filters?: { ref?: string; status?: string; page?: number; pageSize?: number },
): PipelineHistoryResponse | null {
  const project = DEMO_PROJECTS.find((p) => p.projectId === projectId);
  if (!project) return null;

  const baseId = project.pipelineId ?? 4800;
  const allItems: PipelineHistoryItem[] = [
    {
      pipelineId: baseId,
      projectId,
      ref: project.ref,
      sha: project.sha ?? "6a18c2d9",
      commitTitle:
        project.status === "failed"
          ? "fix(queue): tighten retry backoff calculation"
          : "feat(release): prepare v1.14 rollout artifacts",
      source: "push",
      status: project.status,
      createdAt: project.updatedAt ?? "2026-12-04T08:00:00.000Z",
      updatedAt: project.updatedAt ?? "2026-12-04T08:02:00.000Z",
      durationSeconds: project.status === "running" ? null : 142,
    },
    {
      pipelineId: baseId - 7,
      projectId,
      ref: project.ref,
      sha: "8b31e04f",
      commitTitle: "chore(deps): bump vitest and typescript",
      source: "merge_request_event",
      status: "success",
      createdAt: "2026-12-03T16:12:00.000Z",
      updatedAt: "2026-12-03T16:14:25.000Z",
      durationSeconds: 145,
    },
    {
      pipelineId: baseId - 15,
      projectId,
      ref: "main",
      sha: "51a7cc20",
      commitTitle: "fix(auth): validate OAuth callback state parameter",
      source: "push",
      status: "failed",
      createdAt: "2026-12-02T11:30:00.000Z",
      updatedAt: "2026-12-02T11:32:10.000Z",
      durationSeconds: 130,
    },
    {
      pipelineId: baseId - 24,
      projectId,
      ref: "main",
      sha: "19de40ab",
      commitTitle: "feat(metrics): add 90-day backfill support",
      source: "schedule",
      status: "success",
      createdAt: "2026-12-01T02:00:00.000Z",
      updatedAt: "2026-12-01T02:02:38.000Z",
      durationSeconds: 158,
    },
  ];

  const filtered = allItems.filter((item) => {
    if (filters?.ref && filters.ref !== "all" && item.ref !== filters.ref) return false;
    if (filters?.status && filters.status !== "all" && item.status !== filters.status) return false;
    return true;
  });

  const page = Math.max(1, filters?.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, filters?.pageSize ?? 20));
  const start = (page - 1) * pageSize;

  return {
    projectId,
    projectName: project.name,
    projectPath: project.pathWithNamespace,
    items: filtered.slice(start, start + pageSize),
    total: filtered.length,
    page,
    pageSize,
  };
}

export function getDemoPipelineDetail(
  projectId: number,
  pipelineId: number,
): PipelineDetailView | null {
  const project = DEMO_PROJECTS.find((p) => p.projectId === projectId);
  if (!project) return null;

  const sha = project.sha ?? "6a18c2d9";
  const baseDetail = {
    projectId: project.projectId,
    projectPath: project.pathWithNamespace,
    repoUrl: project.repoUrl,
    pipelineUrl: `${project.repoUrl}/-/pipelines/${pipelineId}`,
    commitUrl: `${project.repoUrl}/-/commit/${sha}`,
    pipelineId,
    ref: project.ref,
    refProtected: project.ref === "main",
    sha,
    source: "push",
    createdAt: project.updatedAt ?? "2026-12-04T08:00:00.000Z",
  };

  if (projectId === 103) {
    return {
      ...baseDetail,
      commitTitle: "fix(queue): tighten retry backoff calculation",
      status: "failed",
      durationSeconds: 132,
      stages: [
        {
          name: "build",
          jobs: [
            {
              jobId: 911,
              name: "compile-worker",
              stage: "build",
              status: "success",
              durationSeconds: 54,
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
              jobId: 912,
              name: "unit-test",
              stage: "test",
              status: "failed",
              durationSeconds: 78,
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
              jobId: 913,
              name: "deploy-staging",
              stage: "deploy",
              status: "skipped",
              durationSeconds: null,
              environmentName: "staging",
              canPlay: false,
              denialReason: "Blocked by failed upstream stage",
            },
          ],
        },
      ],
    };
  }

  if (projectId === 105) {
    return {
      ...baseDetail,
      commitTitle: "feat(etl): batch ClickHouse sink flush",
      status: "failed",
      durationSeconds: 213,
      stages: [
        {
          name: "lint",
          jobs: [
            {
              jobId: 920,
              name: "ruff-check",
              stage: "lint",
              status: "success",
              durationSeconds: 22,
              environmentName: null,
              canPlay: false,
              denialReason: null,
            },
          ],
        },
        {
          name: "integration",
          jobs: [
            {
              jobId: 921,
              name: "clickhouse-integration",
              stage: "integration",
              status: "failed",
              durationSeconds: 191,
              environmentName: "staging",
              canPlay: false,
              denialReason: null,
            },
          ],
        },
      ],
    };
  }

  return {
    ...baseDetail,
    commitTitle: "feat(gateway): add rate-limit burst header",
    status: project.status,
    durationSeconds: 140,
    stages: [
      {
        name: "build",
        jobs: [
          {
            jobId: 901,
            name: "docker-build",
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
            name: "vitest-suite",
            stage: "test",
            status: project.status === "running" ? "running" : "success",
            durationSeconds: project.status === "running" ? null : 48,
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
            name: "deploy-production",
            stage: "deploy",
            status: project.status === "success" ? "success" : "manual",
            durationSeconds: project.status === "success" ? 44 : null,
            environmentName: "production",
            canPlay: project.status === "manual",
            denialReason: null,
          },
        ],
      },
    ],
  };
}

export function getDemoJobTrace(jobId: number): JobTraceResponse {
  const text =
    DEMO_TRACES[jobId] ??
    `14:00:00 Running job #${jobId} in PipeDeck demo mode.\n14:00:12 ✓ Job completed without additional output.`;
  return {
    text,
    byteLength: Buffer.byteLength(text, "utf8"),
    truncated: false,
  };
}

export function getDemoMetrics(
  projectId: number,
  days: MetricDaysWindow = 7,
  ref = "all",
): ProjectMetricsView | null {
  const project = DEMO_PROJECTS.find((p) => p.projectId === projectId);
  if (!project) return null;

  const pointsCount = days === 7 ? 7 : days === 30 ? 14 : 18;
  const daily = Array.from({ length: pointsCount }, (_, idx) => {
    const dayNum = idx + 1;
    const seed = (projectId * 7 + idx * 13) % 9;
    const passed = 3 + (seed % 5);
    const failed = seed === 2 || seed === 7 ? 2 : seed % 3 === 0 ? 1 : 0;
    const other = seed % 4 === 0 ? 1 : 0;
    const month = days === 90 ? (idx < 6 ? "10" : idx < 12 ? "11" : "12") : "11";
    const dd = String(((dayNum * 2) % 28) + 1).padStart(2, "0");
    return {
      date: `${month}-${dd}`,
      passed,
      failed,
      other,
    };
  });

  const successCount = daily.reduce((sum, d) => sum + d.passed, 0);
  const failedCount = daily.reduce((sum, d) => sum + d.failed, 0);
  const otherCount = daily.reduce((sum, d) => sum + d.other, 0);
  const totalRuns = successCount + failedCount + otherCount;
  const decided = successCount + failedCount;

  return {
    projectId,
    projectPath: project.pathWithNamespace,
    days,
    ref,
    timeZone: "Asia/Shanghai",
    totalRuns,
    successCount,
    failedCount,
    successRate: decided > 0 ? Math.round((successCount / decided) * 1000) / 10 : null,
    avgDurationSeconds: 118 + (projectId % 5) * 19,
    durationSampleCount: decided,
    coveredDays: days,
    daily,
    statusCounts: {
      success: successCount,
      failed: failedCount,
      manual: Math.max(1, Math.floor(otherCount / 2)),
      canceled: otherCount - Math.max(1, Math.floor(otherCount / 2)),
    },
    computedAt: new Date().toISOString(),
    backfillWarning: null,
  };
}

export function getDemoNotifications(afterId = 0): NotificationsResponse {
  const items: NotificationItem[] = [
    {
      id: 105,
      projectId: 101,
      projectName: "api-gateway",
      pipelineId: 4821,
      ref: "main",
      status: "manual",
      observedAt: "2026-12-04T08:26:00.000Z",
    },
    {
      id: 104,
      projectId: 103,
      projectName: "worker",
      pipelineId: 4811,
      ref: "develop",
      status: "failed",
      observedAt: "2026-12-04T07:52:00.000Z",
    },
    {
      id: 103,
      projectId: 105,
      projectName: "etl-pipeline",
      pipelineId: 4795,
      ref: "release/v2.4",
      status: "failed",
      observedAt: "2026-12-04T06:40:00.000Z",
    },
    {
      id: 102,
      projectId: 104,
      projectName: "web-console",
      pipelineId: 4809,
      ref: "main",
      status: "recovered",
      observedAt: "2026-12-04T07:35:00.000Z",
    },
    {
      id: 101,
      projectId: 102,
      projectName: "release-agent",
      pipelineId: 4818,
      ref: "develop",
      status: "timeout",
      observedAt: "2026-12-04T08:23:00.000Z",
    },
  ];

  const filtered = items.filter((item) => item.id > afterId);
  return {
    items: filtered,
    nextAfterId: items[0]?.id ?? afterId,
    earliestAvailableId: 101,
    cursorExpired: afterId > 0 && afterId < 100,
  };
}

export function triggerDemoSync(): SyncTriggerResponse {
  return {
    accepted: true,
    mode: "demo",
    taskId: `demo-sync-${Date.now()}`,
    scheduledAt: new Date().toISOString(),
  };
}

export function previewDemoAction(req: ActionPreviewRequest): ActionPreviewResponse {
  const project = DEMO_PROJECTS.find((p) => p.projectId === req.projectId) ?? DEMO_PROJECTS[0];
  const token = `demo_confirm_${crypto.randomBytes(12).toString("hex")}`;
  const expiresAtMs = Date.now() + 2 * 60 * 1000;
  const previewSha = project.sha ?? "6a18c2d9";

  demoPreviews.set(token, {
    token,
    request: req,
    projectPath: project.pathWithNamespace,
    previewSha,
    expiresAt: expiresAtMs,
  });

  return {
    confirmationToken: token,
    expiresAt: new Date(expiresAtMs).toISOString(),
    action: req.action,
    projectId: project.projectId,
    projectPath: project.pathWithNamespace,
    ref: req.ref,
    refProtected: req.ref === "main",
    pipelineId: req.pipelineId ?? project.pipelineId ?? undefined,
    jobId: req.jobId,
    previewSha,
    commitTitle:
      project.projectId === 103
        ? "fix(queue): tighten retry backoff calculation"
        : "feat(gateway): add rate-limit burst header",
    variableKeys: (req.variables ?? []).map((v) => v.key),
    allowed: true,
    denialReason: null,
  };
}

export function executeDemoAction(confirmationToken: string): ActionExecuteResponse {
  const record = demoPreviews.get(confirmationToken);
  if (!record) {
    return {
      ok: false,
      code: "expired",
      message: "Confirmation token not found or already consumed. Please preview again.",
    };
  }
  demoPreviews.delete(confirmationToken);

  if (Date.now() > record.expiresAt) {
    return {
      ok: false,
      code: "expired",
      message: "Confirmation token expired (2 minute limit). Please preview again.",
    };
  }

  const newPipelineId =
    record.request.action === "create"
      ? 4900 + demoAuditLog.length
      : (record.request.pipelineId ?? 4821);

  const audit: ActionAuditRecord = {
    id: `aud-demo-${Date.now()}`,
    action: record.request.action,
    projectId: record.request.projectId,
    username: "demo-operator",
    ref: record.request.ref,
    pipelineId: newPipelineId,
    jobId: record.request.jobId ?? null,
    previewSha: record.previewSha,
    actualSha: record.previewSha,
    variableKeys: (record.request.variables ?? []).map((v) => v.key),
    outcome: "succeeded",
    message: `[Demo] Executed ${record.request.action} on ${record.projectPath} (${record.request.ref})`,
    createdAt: new Date().toISOString(),
  };

  demoAuditLog.unshift(audit);
  if (demoAuditLog.length > 50) {
    demoAuditLog.length = 50;
  }

  return {
    ok: true,
    pipelineId: newPipelineId,
    webUrl: `${DEMO_GITLAB_BASE}/${record.projectPath}/-/pipelines/${newPipelineId}`,
    message: audit.message ?? undefined,
    audit,
  };
}

export function getDemoActionAudit(): ActionAuditRecord[] {
  return [...demoAuditLog];
}
