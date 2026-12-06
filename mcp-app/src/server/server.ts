import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  RESOURCE_MIME_TYPE,
  registerAppResource,
  registerAppTool,
} from "@modelcontextprotocol/ext-apps/server";
import { z } from "zod";
import type {
  AppViewMode,
  InitialAppPayload,
  MetricDaysWindow,
} from "../shared/types.js";
import { PipeDeckClient } from "./client.js";

export const APP_RESOURCE_URI = "ui://pipedeck/app.html";

const PANE_META = {
  ui: {
    resourceUri: APP_RESOURCE_URI,
    visibility: ["model", "app"] as Array<"model" | "app">,
  },
  "com.google.antigravity/ui": {
    entrypoints: [
      { type: "aux_pane", title: "PipeDeck" },
      { type: "global", title: "PipeDeck" },
    ],
  },
};

const INLINE_META = {
  ui: {
    resourceUri: APP_RESOURCE_URI,
    visibility: ["model", "app"] as Array<"model" | "app">,
  },
};

const APP_ONLY_META = {
  ui: {
    visibility: ["app"] as Array<"model" | "app">,
  },
};

export interface CreateServerOptions {
  client: PipeDeckClient;
  appHtmlPath?: string;
}

function resolveDefaultHtmlPath(): string {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  // When running from dist/server/server.js -> dist/ui/index.html
  const fromDist = path.resolve(currentDir, "../ui/index.html");
  if (fs.existsSync(fromDist)) {
    return fromDist;
  }
  // When running from src/server/server.ts (e.g. vitest) -> dist/ui/index.html
  return path.resolve(currentDir, "../../dist/ui/index.html");
}

export function loadAppHtml(overridePath?: string): string {
  const targetPath = overridePath?.trim() || process.env.PIPEDECK_APP_HTML?.trim() || resolveDefaultHtmlPath();
  if (!fs.existsSync(targetPath)) {
    return [
      "<!doctype html>",
      "<html><head><meta charset=\"utf-8\"><title>PipeDeck MCP App</title></head>",
      "<body style=\"font-family:system-ui,sans-serif;padding:24px\">",
      "<h2>PipeDeck UI bundle not found</h2>",
      `<p>Expected single-file HTML at <code>${targetPath}</code>. Run <code>pnpm --dir mcp-app run build</code> first.</p>`,
      "</body></html>",
    ].join("");
  }
  return fs.readFileSync(targetPath, "utf8");
}

function formatOverviewSummary(payload: InitialAppPayload): string {
  const overview = payload.overview;
  if (!overview) return "PipeDeck dashboard opened.";
  const modeTag =
    payload.connection.mode === "live"
      ? `Live (${payload.connection.baseUrl})`
      : payload.connection.mode === "fallback-demo"
        ? `Fallback Demo (${payload.connection.fallbackReason ?? "server unreachable"})`
        : "Demo Mode";

  const lines = [
    `PipeDeck Overview [${modeTag}] — ${overview.total} project(s)`,
    `Status counts: ${
      Object.entries(overview.statusCounts)
        .map(([k, v]) => `${k}=${v}`)
        .join(", ") || "none"
    }`,
  ];

  for (const item of overview.items.slice(0, 15)) {
    const stagesText = item.stages.map((s) => `${s.name}:${s.status}`).join(" -> ");
    lines.push(
      `- [${item.status}] ${item.pathWithNamespace} (projectId=${item.projectId}, pipelineId=${item.pipelineId ?? "n/a"}, ref=${item.ref}) ${stagesText ? `[${stagesText}]` : ""}`,
    );
  }
  if (overview.items.length > 15) {
    lines.push(`...and ${overview.items.length - 15} more project(s).`);
  }
  return lines.join("\n");
}

function trimTraceForModel(text: string, maxLines: number, maxBytes = 120_000): {
  text: string;
  trimmed: boolean;
} {
  const lines = text.split("\n");
  let selected = lines.length > maxLines ? lines.slice(-maxLines).join("\n") : text;
  let trimmed = lines.length > maxLines;

  if (Buffer.byteLength(selected, "utf8") > maxBytes) {
    const buf = Buffer.from(selected, "utf8");
    selected = buf.subarray(buf.length - maxBytes).toString("utf8");
    trimmed = true;
  }
  return { text: selected, trimmed };
}

function toStructured<T extends object>(value: T): Record<string, unknown> {
  return value as unknown as Record<string, unknown>;
}

export function createPipeDeckMcpServer(options: CreateServerOptions): McpServer {
  const { client, appHtmlPath } = options;

  const server = new McpServer(
    {
      name: "pipedeck-mcp-app",
      version: "0.1.0",
    },
    {
      capabilities: {
        tools: {},
        resources: {},
      },
    },
  );

  // 1. Register the single-file interactive UI resource
  registerAppResource(
    server,
    "PipeDeck Dashboard UI",
    APP_RESOURCE_URI,
    {
      description: "Interactive GitLab CI/CD monitoring, logs, metrics, notifications, and operations UI for PipeDeck",
      mimeType: RESOURCE_MIME_TYPE,
      _meta: {
        ui: {
          prefersBorder: false,
        },
      },
    },
    async () => ({
      contents: [
        {
          uri: APP_RESOURCE_URI,
          mimeType: RESOURCE_MIME_TYPE,
          text: loadAppHtml(appHtmlPath),
          _meta: {
            ui: {
              prefersBorder: false,
            },
          },
        },
      ],
    }),
  );

  // 2. Primary entrypoint tool (supports empty `{}` for aux_pane / global launches)
  registerAppTool(
    server,
    "open_pipedeck",
    {
      title: "PipeDeck",
      description:
        "Open the interactive PipeDeck GitLab CI/CD dashboard. All arguments are optional; calling with {} opens the multi-project overview.",
      inputSchema: {
        view: z
          .enum(["overview", "detail", "metrics", "notifications", "operations"])
          .optional()
          .describe("Initial view to open (default: overview)"),
        projectId: z.number().int().positive().optional().describe("Optional project ID to focus"),
        pipelineId: z.number().int().positive().optional().describe("Optional pipeline ID to inspect"),
        q: z.string().optional().describe("Optional search filter for projects"),
        group: z.string().optional().describe("Optional group filter"),
        status: z.string().optional().describe("Optional pipeline status filter"),
        days: z.union([z.literal(7), z.literal(30), z.literal(90)]).optional().describe("Metrics window in days"),
      },
      _meta: PANE_META,
    },
    async (args) => {
      const view: AppViewMode = args.view ?? "overview";
      const overviewRes = await client.getOverview({
        q: args.q,
        group: args.group,
        status: args.status,
      });

      const resolvedProjectId =
        args.projectId ?? overviewRes.data.items[0]?.projectId;
      const resolvedPipelineId =
        args.pipelineId ??
        overviewRes.data.items.find((p) => p.projectId === resolvedProjectId)?.pipelineId ??
        undefined;

      const payload: InitialAppPayload = {
        view,
        connection: overviewRes.connection,
        projectId: resolvedProjectId,
        pipelineId: resolvedPipelineId,
        overview: overviewRes.data,
        filters: {
          q: args.q,
          group: args.group,
          status: args.status,
          days: args.days,
        },
      };

      if (view === "detail" && resolvedProjectId && resolvedPipelineId) {
        const detailRes = await client.getPipelineDetail(resolvedProjectId, resolvedPipelineId);
        payload.detail = detailRes.data;
      } else if (view === "metrics" && resolvedProjectId) {
        const metricsRes = await client.getMetrics(resolvedProjectId, (args.days ?? 7) as MetricDaysWindow);
        payload.metrics = metricsRes.data;
      } else if (view === "notifications") {
        const notifRes = await client.getNotifications();
        payload.notifications = notifRes.data;
      } else if (view === "operations") {
        const auditRes = await client.getActionAudit();
        payload.audit = auditRes.data;
      }

      return {
        content: [{ type: "text", text: formatOverviewSummary(payload) }],
        structuredContent: toStructured(payload),
      };
    },
  );

  // 3. Model-facing inline tools
  registerAppTool(
    server,
    "pipedeck_overview",
    {
      title: "PipeDeck Overview",
      description:
        "List GitLab projects and their latest CI/CD pipeline statuses, stages, and branches from PipeDeck.",
      inputSchema: {
        q: z.string().optional().describe("Search by project name, path, or branch"),
        group: z.string().optional().describe("Filter by GitLab group name"),
        status: z
          .string()
          .optional()
          .describe("Filter by pipeline status (e.g. failed, running, manual, success, canceled)"),
      },
      _meta: INLINE_META,
    },
    async (args) => {
      const res = await client.getOverview(args);
      const payload: InitialAppPayload = {
        view: "overview",
        connection: res.connection,
        overview: res.data,
        filters: { q: args.q, group: args.group, status: args.status },
      };
      return {
        content: [{ type: "text", text: formatOverviewSummary(payload) }],
        structuredContent: toStructured(payload),
      };
    },
  );

  registerAppTool(
    server,
    "pipedeck_pipeline_detail",
    {
      title: "PipeDeck Pipeline Detail",
      description:
        "Inspect stages and jobs of a specific GitLab pipeline in PipeDeck, including failed or manual jobs.",
      inputSchema: {
        projectId: z.number().int().positive().describe("PipeDeck/GitLab numeric project ID"),
        pipelineId: z.number().int().positive().describe("GitLab numeric pipeline ID"),
      },
      _meta: INLINE_META,
    },
    async ({ projectId, pipelineId }) => {
      const [overviewRes, detailRes] = await Promise.all([
        client.getOverview(),
        client.getPipelineDetail(projectId, pipelineId),
      ]);

      const payload: InitialAppPayload = {
        view: "detail",
        connection: detailRes.connection,
        projectId,
        pipelineId,
        overview: overviewRes.data,
        detail: detailRes.data,
      };

      const detail = detailRes.data;
      const summary = detail
        ? [
            `Pipeline #${detail.pipelineId} (${detail.projectPath} @ ${detail.ref}) — Status: ${detail.status}`,
            `Commit: ${detail.sha.slice(0, 8)} — ${detail.commitTitle}`,
            ...detail.stages.map(
              (s) =>
                `- Stage ${s.name}: ${s.jobs.map((j) => `${j.name} (#${j.jobId}, ${j.status})`).join(", ")}`,
            ),
          ].join("\n")
        : `Pipeline #${pipelineId} not found for project ${projectId}.`;

      return {
        content: [{ type: "text", text: summary }],
        structuredContent: toStructured(payload),
      };
    },
  );

  registerAppTool(
    server,
    "pipedeck_job_trace",
    {
      title: "PipeDeck Job Trace",
      description:
        "Fetch sanitized (ANSI-stripped & secret-masked) CI job logs from PipeDeck for root-cause analysis.",
      inputSchema: {
        projectId: z.number().int().positive().describe("Numeric project ID"),
        pipelineId: z.number().int().positive().describe("Numeric pipeline ID"),
        jobId: z.number().int().positive().describe("Numeric job ID"),
        tailLines: z
          .number()
          .int()
          .min(20)
          .max(1000)
          .optional()
          .describe("Maximum number of trailing log lines to return (default: 200)"),
      },
      _meta: INLINE_META,
    },
    async ({ projectId, pipelineId, jobId, tailLines = 200 }) => {
      const [overviewRes, detailRes, traceRes] = await Promise.all([
        client.getOverview(),
        client.getPipelineDetail(projectId, pipelineId),
        client.getJobTrace(projectId, pipelineId, jobId),
      ]);

      const trimmed = trimTraceForModel(traceRes.data.text, tailLines);
      const payload: InitialAppPayload = {
        view: "detail",
        connection: traceRes.connection,
        projectId,
        pipelineId,
        jobId,
        overview: overviewRes.data,
        detail: detailRes.data,
        trace: {
          text: trimmed.text,
          byteLength: traceRes.data.byteLength,
          truncated: traceRes.data.truncated || trimmed.trimmed,
        },
      };

      const summary = [
        `Sanitized trace for project ${projectId} / pipeline #${pipelineId} / job #${jobId}${trimmed.trimmed ? ` (last ${tailLines} lines)` : ""}:`,
        "```",
        trimmed.text,
        "```",
      ].join("\n");

      return {
        content: [{ type: "text", text: summary }],
        structuredContent: toStructured(payload),
      };
    },
  );

  registerAppTool(
    server,
    "pipedeck_metrics",
    {
      title: "PipeDeck Metrics",
      description:
        "View CI/CD execution volume, success rate, average duration, and status breakdown for a project over 7, 30, or 90 days.",
      inputSchema: {
        projectId: z.number().int().positive().describe("Numeric project ID"),
        days: z.union([z.literal(7), z.literal(30), z.literal(90)]).optional().describe("Time window: 7, 30, or 90 days"),
        ref: z.string().optional().describe("Branch ref filter (default: all)"),
      },
      _meta: INLINE_META,
    },
    async ({ projectId, days = 7, ref = "all" }) => {
      const [overviewRes, metricsRes] = await Promise.all([
        client.getOverview(),
        client.getMetrics(projectId, days, ref),
      ]);

      const payload: InitialAppPayload = {
        view: "metrics",
        connection: metricsRes.connection,
        projectId,
        overview: overviewRes.data,
        metrics: metricsRes.data,
        filters: { days },
      };

      const m = metricsRes.data;
      const summary = m
        ? `Metrics for ${m.projectPath} (${m.days}d, ref=${m.ref}): total=${m.totalRuns}, success=${m.successCount}, failed=${m.failedCount}, successRate=${m.successRate ?? "n/a"}%, avgDuration=${m.avgDurationSeconds ?? "n/a"}s`
        : `Metrics not found for project ${projectId}.`;

      return {
        content: [{ type: "text", text: summary }],
        structuredContent: toStructured(payload),
      };
    },
  );

  registerAppTool(
    server,
    "pipedeck_notifications",
    {
      title: "PipeDeck Notifications",
      description:
        "List recent GitLab CI/CD alerts from PipeDeck (failed pipelines, manual approval gates, timeouts, and recoveries).",
      inputSchema: {
        afterId: z.number().int().min(0).optional().describe("Optional event cursor ID"),
      },
      _meta: INLINE_META,
    },
    async ({ afterId = 0 }) => {
      const [overviewRes, notifRes] = await Promise.all([
        client.getOverview(),
        client.getNotifications(afterId),
      ]);

      const payload: InitialAppPayload = {
        view: "notifications",
        connection: notifRes.connection,
        overview: overviewRes.data,
        notifications: notifRes.data,
      };

      const summary =
        notifRes.data.items.length > 0
          ? notifRes.data.items
              .slice(0, 15)
              .map(
                (n) =>
                  `- [${n.status}] ${n.projectName} #${n.pipelineId} (${n.ref}) at ${n.observedAt}`,
              )
              .join("\n")
          : "No recent CI/CD notifications.";

      return {
        content: [{ type: "text", text: summary }],
        structuredContent: toStructured(payload),
      };
    },
  );

  // 4. App-only interactive tools (hidden from the model; called by the UI via app.callServerTool)
  registerAppTool(
    server,
    "app_get_overview",
    {
      description: "App-only: fetch filtered overview projects",
      inputSchema: {
        q: z.string().optional(),
        group: z.string().optional(),
        status: z.string().optional(),
      },
      _meta: APP_ONLY_META,
    },
    async (args) => {
      const res = await client.getOverview(args);
      return {
        content: [{ type: "text", text: "ok" }],
        structuredContent: toStructured({ overview: res.data, connection: res.connection }),
      };
    },
  );

  registerAppTool(
    server,
    "app_get_history",
    {
      description: "App-only: fetch project pipeline history",
      inputSchema: {
        projectId: z.number().int().positive(),
        ref: z.string().optional(),
        status: z.string().optional(),
        page: z.number().int().positive().optional(),
      },
      _meta: APP_ONLY_META,
    },
    async ({ projectId, ref, status, page }) => {
      const res = await client.getHistory(projectId, { ref, status, page });
      return {
        content: [{ type: "text", text: "ok" }],
        structuredContent: toStructured({ history: res.data, connection: res.connection }),
      };
    },
  );

  registerAppTool(
    server,
    "app_get_pipeline_detail",
    {
      description: "App-only: fetch pipeline detail and jobs",
      inputSchema: {
        projectId: z.number().int().positive(),
        pipelineId: z.number().int().positive(),
      },
      _meta: APP_ONLY_META,
    },
    async ({ projectId, pipelineId }) => {
      const res = await client.getPipelineDetail(projectId, pipelineId);
      return {
        content: [{ type: "text", text: "ok" }],
        structuredContent: toStructured({ detail: res.data, connection: res.connection }),
      };
    },
  );

  registerAppTool(
    server,
    "app_get_job_trace",
    {
      description: "App-only: fetch sanitized job log trace",
      inputSchema: {
        projectId: z.number().int().positive(),
        pipelineId: z.number().int().positive(),
        jobId: z.number().int().positive(),
      },
      _meta: APP_ONLY_META,
    },
    async ({ projectId, pipelineId, jobId }) => {
      const res = await client.getJobTrace(projectId, pipelineId, jobId);
      const trimmed = trimTraceForModel(res.data.text, 600, 500_000);
      return {
        content: [{ type: "text", text: "ok" }],
        structuredContent: toStructured({
          trace: {
            text: trimmed.text,
            byteLength: res.data.byteLength,
            truncated: res.data.truncated || trimmed.trimmed,
          },
          connection: res.connection,
        }),
      };
    },
  );

  registerAppTool(
    server,
    "app_get_metrics",
    {
      description: "App-only: fetch project metrics",
      inputSchema: {
        projectId: z.number().int().positive(),
        days: z.union([z.literal(7), z.literal(30), z.literal(90)]).optional(),
        ref: z.string().optional(),
      },
      _meta: APP_ONLY_META,
    },
    async ({ projectId, days = 7, ref = "all" }) => {
      const res = await client.getMetrics(projectId, days, ref);
      return {
        content: [{ type: "text", text: "ok" }],
        structuredContent: toStructured({ metrics: res.data, connection: res.connection }),
      };
    },
  );

  registerAppTool(
    server,
    "app_get_notifications",
    {
      description: "App-only: fetch recent notifications",
      inputSchema: {
        afterId: z.number().int().min(0).optional(),
      },
      _meta: APP_ONLY_META,
    },
    async ({ afterId = 0 }) => {
      const res = await client.getNotifications(afterId);
      return {
        content: [{ type: "text", text: "ok" }],
        structuredContent: toStructured({ notifications: res.data, connection: res.connection }),
      };
    },
  );

  registerAppTool(
    server,
    "app_trigger_sync",
    {
      description: "App-only: trigger manual PipeDeck sync",
      inputSchema: {},
      _meta: APP_ONLY_META,
    },
    async () => {
      const res = await client.triggerSync();
      return {
        content: [{ type: "text", text: "ok" }],
        structuredContent: toStructured({ sync: res.data, connection: res.connection }),
      };
    },
  );

  registerAppTool(
    server,
    "app_action_preview",
    {
      description: "App-only: create a two-step preview confirmation token for a pipeline write action",
      inputSchema: {
        action: z.enum(["create", "retry", "cancel", "play"]),
        projectId: z.number().int().positive(),
        ref: z.string().trim().min(1).max(255),
        pipelineId: z.number().int().positive().optional(),
        jobId: z.number().int().positive().optional(),
        variables: z
          .array(
            z.object({
              key: z.string().trim().regex(/^[A-Za-z0-9_]+$/),
              value: z.string(),
            }),
          )
          .max(50)
          .optional(),
      },
      _meta: APP_ONLY_META,
    },
    async (args) => {
      const res = await client.previewAction(args);
      return {
        content: [{ type: "text", text: "ok" }],
        structuredContent: toStructured({ preview: res.data, connection: res.connection }),
      };
    },
  );

  registerAppTool(
    server,
    "app_action_execute",
    {
      description: "App-only: execute a previously previewed pipeline write action using its one-time token",
      inputSchema: {
        confirmationToken: z.string().min(16),
      },
      _meta: APP_ONLY_META,
    },
    async ({ confirmationToken }) => {
      const res = await client.executeAction(confirmationToken);
      return {
        content: [{ type: "text", text: "ok" }],
        structuredContent: toStructured({ result: res.data, connection: res.connection }),
      };
    },
  );

  registerAppTool(
    server,
    "app_action_audit",
    {
      description: "App-only: list recent write-action audit records",
      inputSchema: {},
      _meta: APP_ONLY_META,
    },
    async () => {
      const res = await client.getActionAudit();
      return {
        content: [{ type: "text", text: "ok" }],
        structuredContent: toStructured({ audit: res.data, connection: res.connection }),
      };
    },
  );

  return server;
}
