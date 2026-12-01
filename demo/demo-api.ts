import type {
  PipelineDetailView,
  PipelineHistoryItem,
  ProjectOverviewItem,
} from "@/lib/services/dashboard";
import type { NotificationItem } from "@/lib/services/notifications";
import type { MonitoringSettingsView } from "@/lib/services/monitoring";
import type { ActionAuditRecord } from "@/lib/services/actions";
import type { ProjectMetricsView } from "@/lib/services/metrics";

export type DemoLocale = "zh-CN" | "en";

let activeLocale: DemoLocale = "zh-CN";
const localeListeners = new Set<(locale: DemoLocale) => void>();

export function getDemoLocale(): DemoLocale {
  return activeLocale;
}

export function subscribeDemoLocale(cb: (locale: DemoLocale) => void): () => void {
  localeListeners.add(cb);
  return () => {
    localeListeners.delete(cb);
  };
}

export function setDemoLocale(next: DemoLocale) {
  activeLocale = next;
  document.documentElement.lang = next;
  for (const cb of localeListeners) cb(next);
}

export const DEMO_PROJECTS: ProjectOverviewItem[] = [
  {
    projectId: 101,
    name: "api-gateway",
    pathWithNamespace: "platform/api-gateway",
    repoUrl: "https://gitlab.example.com/platform/api-gateway",
    pipelineUrl: "https://gitlab.example.com/platform/api-gateway/-/pipelines/4821",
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
    repoUrl: "https://gitlab.example.com/platform/release-agent",
    pipelineUrl: "https://gitlab.example.com/platform/release-agent/-/pipelines/4818",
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
    repoUrl: "https://gitlab.example.com/platform/worker",
    pipelineUrl: "https://gitlab.example.com/platform/worker/-/pipelines/4811",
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
    repoUrl: "https://gitlab.example.com/apps/web-store",
    pipelineUrl: "https://gitlab.example.com/apps/web-store/-/pipelines/4816",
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
    repoUrl: "https://gitlab.example.com/apps/docs-site",
    pipelineUrl: "https://gitlab.example.com/apps/docs-site/-/pipelines/4804",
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
    repoUrl: "https://gitlab.example.com/platform/cache-tools",
    pipelineUrl: null,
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

export const DEMO_GROUPS = ["platform", "apps"];

export const DEMO_HISTORY: PipelineHistoryItem[] = [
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

export function getDemoPipelineDetail(projectId: number, pipelineId: number): PipelineDetailView {
  const proj = DEMO_PROJECTS.find((p) => p.projectId === projectId) ?? DEMO_PROJECTS[0];
  const pid = pipelineId || proj.pipelineId || 4821;
  return {
    projectId: proj.projectId,
    projectPath: proj.pathWithNamespace,
    repoUrl: proj.repoUrl,
    pipelineUrl: `${proj.repoUrl}/-/pipelines/${pid}`,
    commitUrl: `${proj.repoUrl}/-/commit/${proj.sha ?? "6a18c2d"}`,
    pipelineId: pid,
    ref: proj.ref,
    refProtected: proj.ref === "main",
    sha: proj.sha ?? "6a18c2d",
    commitTitle: "Update API health check",
    source: "push",
    status: proj.status === "none" ? "manual" : proj.status,
    createdAt: proj.updatedAt ?? "2026-11-26T14:18:36.000Z",
    durationSeconds: 140,
    stages: [
      {
        name: "build",
        jobs: [
          {
            jobId: 9001,
            name: "build-image",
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
            jobId: 9002,
            name: "unit-test",
            stage: "test",
            status: proj.status === "failed" ? "failed" : "success",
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
            jobId: 9003,
            name: "deploy-staging",
            stage: "deploy",
            status: "manual",
            durationSeconds: null,
            environmentName: "staging",
            canPlay: true,
            denialReason: null,
          },
          {
            jobId: 9004,
            name: "deploy-prod",
            stage: "deploy",
            status: "manual",
            durationSeconds: null,
            environmentName: "production",
            canPlay: false,
            denialReason: "Protected environment requires Maintainer approval",
          },
        ],
      },
    ],
  };
}

export function getDemoMetrics(projectId: number, days: 7 | 30 | 90): ProjectMetricsView {
  const proj = DEMO_PROJECTS.find((p) => p.projectId === projectId) ?? DEMO_PROJECTS[0];
  const daily = Array.from({ length: days }, (_, idx) => {
    const d = new Date(Date.UTC(2026, 10, 26 - (days - 1 - idx)));
    const passed = 4 + ((idx * 3) % 6);
    const failed = idx % 4 === 0 ? 1 : 0;
    const other = idx % 3 === 0 ? 1 : 0;
    return {
      date: d.toISOString().slice(0, 10),
      passed,
      failed,
      other,
    };
  });
  const successCount = daily.reduce((s, d) => s + d.passed, 0);
  const failedCount = daily.reduce((s, d) => s + d.failed, 0);
  const totalOther = daily.reduce((s, d) => s + d.other, 0);
  const totalRuns = successCount + failedCount + totalOther;
  return {
    projectId: proj.projectId,
    projectPath: proj.pathWithNamespace,
    days,
    ref: proj.ref,
    timeZone: "UTC",
    totalRuns,
    successCount,
    failedCount,
    successRate: Number(((successCount / Math.max(1, successCount + failedCount)) * 100).toFixed(1)),
    avgDurationSeconds: 158,
    durationSampleCount: successCount + failedCount,
    coveredDays: days,
    computedAt: "2026-11-26T14:32:08.000Z",
    statusCounts: {
      success: successCount,
      failed: failedCount,
      manual: Math.ceil(totalOther / 2),
      canceled: Math.floor(totalOther / 2),
    },
    daily,
  };
}

const demoNotifications: NotificationItem[] = [
  {
    id: 103,
    projectId: 101,
    projectName: "api-gateway",
    pipelineId: 4821,
    ref: "main",
    status: "manual",
    observedAt: "2026-11-26T14:26:00.000Z",
  },
  {
    id: 102,
    projectId: 103,
    projectName: "worker",
    pipelineId: 4811,
    ref: "develop",
    status: "failed",
    observedAt: "2026-11-26T13:52:00.000Z",
  },
  {
    id: 101,
    projectId: 104,
    projectName: "web-store",
    pipelineId: 4816,
    ref: "main",
    status: "success",
    observedAt: "2026-11-26T14:18:00.000Z",
  },
];

let demoAudit: ActionAuditRecord[] = [
  {
    id: "audit-1",
    action: "create",
    projectId: 101,
    username: "lin",
    ref: "main",
    pipelineId: 4821,
    jobId: null,
    previewSha: "6a18c2d",
    actualSha: "6a18c2d",
    variableKeys: ["DEPLOY_ENV"],
    outcome: "succeeded",
    message: "Demo pipeline created",
    createdAt: "2026-11-26T14:18:36.000Z",
  },
  {
    id: "audit-2",
    action: "retry",
    projectId: 103,
    username: "lin",
    ref: "develop",
    pipelineId: 4811,
    jobId: null,
    previewSha: "3c8e12d",
    actualSha: "3c8e12d",
    variableKeys: [],
    outcome: "succeeded",
    message: "Demo pipeline retried",
    createdAt: "2026-11-26T13:55:12.000Z",
  },
];

let demoMonitoring: MonitoringSettingsView = {
  gitlabBaseUrl: "https://gitlab.example.com",
  configVersion: 1,
  credentialSource: "ui",
  secretConfigured: true,
  canEditSecretInUi: true,
  lastVerifiedAt: "2026-11-26T14:30:00.000Z",
  demoMode: true,
  webhookPublicOrigin: "https://pipedeck.example.com",
  targets: [
    {
      id: 1,
      type: "group",
      gitlabId: 10,
      fullPath: "platform",
      includeSubgroups: true,
      status: "active",
      lastVerifiedAt: "2026-11-26T14:30:00.000Z",
    },
    {
      id: 2,
      type: "project",
      gitlabId: 104,
      fullPath: "apps/web-store",
      includeSubgroups: false,
      status: "active",
      lastVerifiedAt: "2026-11-26T14:30:00.000Z",
    },
    {
      id: 3,
      type: "project",
      gitlabId: 105,
      fullPath: "apps/docs-site",
      includeSubgroups: false,
      status: "active",
      lastVerifiedAt: "2026-11-26T14:30:00.000Z",
    },
  ],
};

export function getInitialDemoNotifications() {
  return demoNotifications;
}

export function getInitialDemoAudit() {
  return demoAudit;
}

export function getInitialDemoMonitoring() {
  return demoMonitoring;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

let installed = false;

export function installDemoRuntime() {
  if (installed) return;
  installed = true;

  class DemoEventSource {
    onmessage: ((ev: MessageEvent) => void) | null = null;
    onerror: ((ev: Event) => void) | null = null;
    addEventListener() {}
    removeEventListener() {}
    close() {}
  }
  (window as unknown as { EventSource: unknown }).EventSource = DemoEventSource;

  const originalFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const urlStr = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(urlStr, window.location.origin);
    const pathname = url.pathname;
    const method = (init?.method ?? "GET").toUpperCase();

    if (!pathname.startsWith("/api/v1/")) {
      return originalFetch(input, init);
    }

    const bodyText = typeof init?.body === "string" ? init.body : "";
    const parsedBody = bodyText ? (JSON.parse(bodyText) as Record<string, unknown>) : {};

    if (pathname === "/api/v1/locale" && method === "POST") {
      const next = parsedBody.locale === "en" ? "en" : "zh-CN";
      setDemoLocale(next);
      return jsonResponse({ locale: next });
    }

    if (pathname === "/api/v1/projects" && method === "GET") {
      return jsonResponse({
        items: DEMO_PROJECTS,
        groups: DEMO_GROUPS,
        total: DEMO_PROJECTS.length,
        page: 1,
        pageSize: 50,
        demoMode: true,
      });
    }

    if (pathname === "/api/v1/sync" && method === "POST") {
      return jsonResponse({ accepted: true, scheduledAt: new Date().toISOString() }, 202);
    }

    if (/^\/api\/v1\/projects\/\d+\/pipelines\/\d+\/jobs\/\d+\/trace$/.test(pathname)) {
      return jsonResponse({
        text: [
          "2026-11-26T14:24:11.102Z 00O Running with gitlab-runner 19.7.0 (e7a8f01d)",
          '2026-11-26T14:24:11.421Z 00O Preparing the "kubernetes" executor',
          "2026-11-26T14:24:13.884Z 00O Using image node:24-alpine ...",
          "2026-11-26T14:24:15.012Z 00O $ pnpm install --frozen-lockfile",
          "2026-11-26T14:24:19.205Z 00O $ pnpm test",
          "2026-11-26T14:24:20.410Z 00O ✓ 13 passed (5 test files) in 312ms",
          "2026-11-26T14:24:20.422Z 00O Connecting with Authorization: Bearer [MASKED]",
          "2026-11-26T14:24:20.991Z 00O Job succeeded",
        ].join("\n"),
        truncated: false,
      });
    }

    if (pathname === "/api/v1/notifications" && method === "GET") {
      const afterId = Number.parseInt(url.searchParams.get("afterId") ?? "0", 10) || 0;
      const items = demoNotifications.filter((n) => n.id > afterId);
      return jsonResponse({
        items,
        nextAfterId: demoNotifications[0]?.id ?? 0,
        earliestAvailableId: demoNotifications[demoNotifications.length - 1]?.id ?? 0,
        cursorExpired: false,
      });
    }

    if (pathname === "/api/v1/actions/preview" && method === "POST") {
      const token = `demo-preview-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const projectId = Number(parsedBody.projectId ?? 101);
      const proj = DEMO_PROJECTS.find((p) => p.projectId === projectId) ?? DEMO_PROJECTS[0];
      const ref = String(parsedBody.ref ?? "main");
      const variables = Array.isArray(parsedBody.variables)
        ? (parsedBody.variables as Array<{ key: string }>).map((v) => v.key)
        : [];
      return jsonResponse({
        confirmationToken: token,
        expiresAt: new Date(Date.now() + 120_000).toISOString(),
        preview: {
          action: String(parsedBody.action ?? "create"),
          projectId,
          projectPath: proj.pathWithNamespace,
          ref,
          refProtected: ref === "main",
          previewSha: proj.sha ?? "6a18c2d",
          commitTitle: "Update API health check",
          variableKeys: variables,
        },
      });
    }

    if (pathname === "/api/v1/actions/execute" && method === "POST") {
      const nextEntry: ActionAuditRecord = {
        id: `audit-${demoAudit.length + 1}`,
        action: "create",
        projectId: 101,
        username: "lin",
        ref: "main",
        pipelineId: 4822 + demoAudit.length,
        jobId: null,
        previewSha: "6a18c2d",
        actualSha: "6a18c2d",
        variableKeys: [],
        outcome: "succeeded",
        message: "Executed in interactive demo mode",
        createdAt: new Date().toISOString(),
      };
      demoAudit = [nextEntry, ...demoAudit];
      return jsonResponse({
        executed: true,
        idempotentReplay: false,
        audit: nextEntry,
      });
    }

    if (pathname === "/api/v1/actions/audit" && method === "GET") {
      return jsonResponse({ items: demoAudit });
    }

    if (pathname === "/api/v1/monitoring/settings") {
      if (method === "GET") {
        return jsonResponse(demoMonitoring);
      }
      if (method === "PUT") {
        const incoming = Array.isArray(parsedBody.targets)
          ? (parsedBody.targets as Array<{
              type: "group" | "project";
              identifier: string;
              includeSubgroups: boolean;
            }>)
          : [];
        const now = new Date().toISOString();
        demoMonitoring = {
          ...demoMonitoring,
          configVersion: demoMonitoring.configVersion + 1,
          lastVerifiedAt: now,
          targets: incoming.map((t, idx) => ({
            id: idx + 1,
            type: t.type,
            gitlabId: 100 + idx,
            fullPath: t.identifier,
            includeSubgroups: t.includeSubgroups,
            status: "active",
            lastVerifiedAt: now,
          })),
        };
        return jsonResponse({ saved: true, view: demoMonitoring });
      }
    }

    if (pathname === "/api/v1/monitoring/test" && method === "POST") {
      const incoming = Array.isArray(parsedBody.targets)
        ? (parsedBody.targets as Array<{
            type: "group" | "project";
            identifier: string;
            includeSubgroups: boolean;
          }>)
        : [];
      return jsonResponse({
        ok: true,
        results: incoming.map((t, idx) => ({
          type: t.type,
          identifier: t.identifier,
          includeSubgroups: Boolean(t.includeSubgroups),
          ok: true,
          gitlabId: 100 + idx,
          fullPath: t.identifier,
          projectCount: t.type === "group" ? 4 : 1,
          message: "Connected (Demo Mode)",
        })),
      });
    }

    return jsonResponse({ ok: true });
  };
}
