import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  useApp,
  useDocumentTheme,
  useHostFonts,
  useHostStyleVariables,
} from "@modelcontextprotocol/ext-apps/react";
import {
  Activity,
  BarChart3,
  Bell,
  FileTerminal,
  Layers,
  Wrench,
} from "lucide-react";
import type {
  ActionAuditRecord,
  ActionExecuteResponse,
  ActionPreviewRequest,
  ActionPreviewResponse,
  AppViewMode,
  ConnectionInfo,
  InitialAppPayload,
  JobTraceResponse,
  MetricDaysWindow,
  NotificationItem,
  NotificationsResponse,
  OverviewResponse,
  PipelineDetailView,
  PipelineHistoryItem,
  PipelineHistoryResponse,
  PipelineJobItem,
  ProjectMetricsView,
  ProjectOverviewItem,
  SyncTriggerResponse,
} from "../shared/types";
import { DetailView } from "./components/DetailView";
import { MetricsView } from "./components/MetricsView";
import { NotificationsView } from "./components/NotificationsView";
import { OperationDraft, OperationsView } from "./components/OperationsView";
import { OverviewView } from "./components/OverviewView";
import { extractStructured } from "./utils";

export const App: React.FC = () => {
  const [view, setView] = useState<AppViewMode>("overview");
  const [connection, setConnection] = useState<ConnectionInfo>({
    mode: "demo",
    baseUrl: null,
  });

  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  const [detail, setDetail] = useState<PipelineDetailView | null>(null);
  const [history, setHistory] = useState<PipelineHistoryItem[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<number | null>(null);
  const [trace, setTrace] = useState<JobTraceResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [loadingTrace, setLoadingTrace] = useState(false);

  const [metricsProjectId, setMetricsProjectId] = useState<number | null>(null);
  const [metricsDays, setMetricsDays] = useState<MetricDaysWindow>(7);
  const [metrics, setMetrics] = useState<ProjectMetricsView | null>(null);
  const [loadingMetrics, setLoadingMetrics] = useState(false);

  const [notifications, setNotifications] = useState<NotificationsResponse | null>(null);
  const [loadingNotif, setLoadingNotif] = useState(false);

  const [audit, setAudit] = useState<ActionAuditRecord[]>([]);
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [opDraft, setOpDraft] = useState<OperationDraft | null>(null);

  const [globalError, setGlobalError] = useState<string | null>(null);
  const hydratedFromToolRef = useRef(false);

  const { app, isConnected, error: connectError } = useApp({
    appInfo: { name: "PipeDeck", version: "0.1.0" },
    capabilities: {},
    onAppCreated: (mcpApp) => {
      mcpApp.ontoolinput = () => {
        setGlobalError(null);
      };
      mcpApp.ontoolresult = (result) => {
        const payload = extractStructured<InitialAppPayload>(result);
        if (!payload) return;
        hydratedFromToolRef.current = true;
        setGlobalError(null);
        if (payload.connection) setConnection(payload.connection);
        if (payload.view) setView(payload.view);
        if (payload.overview) setOverview(payload.overview);
        if (payload.detail !== undefined) setDetail(payload.detail);
        if (payload.trace !== undefined) setTrace(payload.trace);
        if (payload.jobId) setSelectedJobId(payload.jobId);
        if (payload.metrics !== undefined) setMetrics(payload.metrics);
        if (payload.projectId) setMetricsProjectId(payload.projectId);
        if (payload.filters?.days) setMetricsDays(payload.filters.days);
        if (payload.notifications !== undefined) setNotifications(payload.notifications);
        if (payload.audit) setAudit(payload.audit);
      };
    },
  });

  const hostContext = app?.getHostContext();
  useHostStyleVariables(app, hostContext);
  useHostFonts(app, hostContext);
  useDocumentTheme();

  const capabilities = app?.getHostCapabilities();
  const canMessageAi = Boolean(capabilities?.message);
  const canUpdateContext = Boolean(capabilities?.updateModelContext);
  const canOpenLinks = Boolean(capabilities?.openLinks);

  const callTool = useCallback(
    async <T,>(name: string, args: Record<string, unknown> = {}): Promise<T> => {
      if (!app) {
        throw new Error("MCP App bridge is not connected yet.");
      }
      const res = await app.callServerTool({ name, arguments: args });
      if (res.isError) {
        const msg =
          res.content
            ?.map((c) => (c.type === "text" ? c.text : ""))
            .filter(Boolean)
            .join(" ") || `Tool ${name} failed`;
        throw new Error(msg);
      }
      const structured = extractStructured<T>(res);
      if (!structured) {
        throw new Error(`Tool ${name} returned empty structuredContent`);
      }
      return structured;
    },
    [app],
  );

  const fetchOverview = useCallback(
    async (filters: { q?: string; group?: string; status?: string } = {}) => {
      setLoadingOverview(true);
      setGlobalError(null);
      try {
        const res = await callTool<{ overview: OverviewResponse; connection: ConnectionInfo }>(
          "app_get_overview",
          filters,
        );
        setOverview(res.overview);
        setConnection(res.connection);
      } catch (err) {
        setGlobalError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoadingOverview(false);
      }
    },
    [callTool],
  );

  // If mounted directly without an initial tool result yet, fetch overview once connected
  useEffect(() => {
    if (!isConnected || !app) return;
    const timer = window.setTimeout(() => {
      if (!hydratedFromToolRef.current && !overview) {
        void fetchOverview();
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [isConnected, app, overview, fetchOverview]);

  const fetchJobTrace = useCallback(
    async (projectId: number, pipelineId: number, jobId: number) => {
      setLoadingTrace(true);
      setGlobalError(null);
      try {
        const res = await callTool<{ trace: JobTraceResponse; connection: ConnectionInfo }>(
          "app_get_job_trace",
          { projectId, pipelineId, jobId },
        );
        setTrace(res.trace);
        setConnection(res.connection);
      } catch (err) {
        setGlobalError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoadingTrace(false);
      }
    },
    [callTool],
  );

  const openPipelineDetail = useCallback(
    async (projectId: number, pipelineId: number) => {
      setView("detail");
      setLoadingDetail(true);
      setTrace(null);
      setSelectedJobId(null);
      setGlobalError(null);
      try {
        const [detailRes, historyRes] = await Promise.all([
          callTool<{ detail: PipelineDetailView | null; connection: ConnectionInfo }>(
            "app_get_pipeline_detail",
            { projectId, pipelineId },
          ),
          callTool<{ history: PipelineHistoryResponse | null; connection: ConnectionInfo }>(
            "app_get_history",
            { projectId },
          ).catch(() => null),
        ]);
        setDetail(detailRes.detail);
        setConnection(detailRes.connection);
        setHistory(historyRes?.history?.items ?? []);

        // Automatically select the first failed job, or the first job overall
        const allJobs = detailRes.detail?.stages.flatMap((s) => s.jobs) ?? [];
        const preferredJob =
          allJobs.find((j) => j.status === "failed") ?? allJobs[0] ?? null;
        if (preferredJob && detailRes.detail) {
          setSelectedJobId(preferredJob.jobId);
          void fetchJobTrace(detailRes.detail.projectId, detailRes.detail.pipelineId, preferredJob.jobId);
        }
      } catch (err) {
        setGlobalError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoadingDetail(false);
      }
    },
    [callTool, fetchJobTrace],
  );

  const fetchMetrics = useCallback(
    async (projectId: number, days: MetricDaysWindow) => {
      setMetricsProjectId(projectId);
      setMetricsDays(days);
      setLoadingMetrics(true);
      setGlobalError(null);
      try {
        const res = await callTool<{ metrics: ProjectMetricsView | null; connection: ConnectionInfo }>(
          "app_get_metrics",
          { projectId, days },
        );
        setMetrics(res.metrics);
        setConnection(res.connection);
      } catch (err) {
        setGlobalError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoadingMetrics(false);
      }
    },
    [callTool],
  );

  const fetchNotifications = useCallback(async () => {
    setLoadingNotif(true);
    setGlobalError(null);
    try {
      const res = await callTool<{
        notifications: NotificationsResponse;
        connection: ConnectionInfo;
      }>("app_get_notifications", {});
      setNotifications(res.notifications);
      setConnection(res.connection);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingNotif(false);
    }
  }, [callTool]);

  const fetchAudit = useCallback(async () => {
    setLoadingAudit(true);
    setGlobalError(null);
    try {
      const res = await callTool<{ audit: ActionAuditRecord[]; connection: ConnectionInfo }>(
        "app_action_audit",
        {},
      );
      setAudit(res.audit);
      setConnection(res.connection);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingAudit(false);
    }
  }, [callTool]);

  const handleSwitchTab = (next: AppViewMode) => {
    setView(next);
    if (next === "overview" && !overview) {
      void fetchOverview();
    } else if (next === "detail" && !detail && overview?.items[0]?.pipelineId) {
      void openPipelineDetail(overview.items[0].projectId, overview.items[0].pipelineId);
    } else if (next === "metrics") {
      const targetId = metricsProjectId ?? overview?.items[0]?.projectId;
      if (targetId && (!metrics || metrics.projectId !== targetId)) {
        void fetchMetrics(targetId, metricsDays);
      }
    } else if (next === "notifications" && !notifications) {
      void fetchNotifications();
    } else if (next === "operations" && audit.length === 0) {
      void fetchAudit();
    }
  };

  const handleTriggerSync = async () => {
    setSyncing(true);
    setSyncMessage(null);
    setGlobalError(null);
    try {
      const res = await callTool<{ sync: SyncTriggerResponse; connection: ConnectionInfo }>(
        "app_trigger_sync",
        {},
      );
      setConnection(res.connection);
      setSyncMessage(
        res.sync.mode === "demo"
          ? "已触发 Demo 同步（模拟刷新完成）。"
          : "已触发 PipeDeck 后台同步，正在刷新项目列表...",
      );
      await fetchOverview();
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : String(err));
    } finally {
      setSyncing(false);
    }
  };

  const handleDiagnoseJob = async (
    targetDetail: PipelineDetailView,
    job: PipelineJobItem,
    traceText: string,
  ) => {
    if (!app || !canMessageAi) return;
    const tail = traceText.split("\n").slice(-80).join("\n");
    const prompt = [
      `请帮我分析这条 GitLab CI 失败日志的根因，并给出修复建议：`,
      `- 项目：${targetDetail.projectPath} (projectId=${targetDetail.projectId})`,
      `- 流水线：#${targetDetail.pipelineId} · 分支 ${targetDetail.ref} · Commit ${targetDetail.sha.slice(0, 8)} (${targetDetail.commitTitle})`,
      `- 失败 Job：${job.name} (stage=${job.stage}, jobId=${job.jobId}, status=${job.status})`,
      "",
      "```log",
      tail,
      "```",
    ].join("\n");

    await app.sendMessage({
      role: "user",
      content: [{ type: "text", text: prompt }],
    });
  };

  const handleAttachJobContext = async (
    targetDetail: PipelineDetailView,
    job: PipelineJobItem,
    traceText: string,
  ) => {
    if (!app || !canUpdateContext) return;
    const tail = traceText.split("\n").slice(-60).join("\n");
    await app.updateModelContext({
      content: [
        {
          type: "text",
          text: `PipeDeck Job Trace (${targetDetail.projectPath} #${targetDetail.pipelineId} / ${job.name}):\n${tail}`,
        },
      ],
    });
  };

  const handleAskAiOverviewProject = async (project: ProjectOverviewItem) => {
    if (!app || !canMessageAi || !project.pipelineId) return;
    await app.sendMessage({
      role: "user",
      content: [
        {
          type: "text",
          text: `请排查项目 ${project.pathWithNamespace} (projectId=${project.projectId}) 失败的流水线 #${project.pipelineId}（分支 ${project.ref}），先查看它的 Job 列表并分析失败 Job 的日志。`,
        },
      ],
    });
  };

  const handleAskAiNotification = async (item: NotificationItem) => {
    if (!app || !canMessageAi) return;
    await app.sendMessage({
      role: "user",
      content: [
        {
          type: "text",
          text: `PipeDeck 告警：项目 ${item.projectName} (projectId=${item.projectId}) 流水线 #${item.pipelineId}（分支 ${item.ref}）状态为 ${item.status}，请帮我查看详情与失败日志并定位原因。`,
        },
      ],
    });
  };

  const handleOpenExternal = (url: string) => {
    if (!app || !canOpenLinks) return;
    void app.openLink({ url });
  };

  if (connectError) {
    return (
      <div className="main-content">
        <div className="banner danger">
          连接 MCP App 宿主失败：{connectError.message}
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">
            <Activity size={14} />
          </span>
          <span>PipeDeck</span>
          <span
            className={
              connection.mode === "live"
                ? "badge badge-success"
                : connection.mode === "fallback-demo"
                  ? "badge badge-warning"
                  : "badge badge-info"
            }
          >
            {connection.mode === "live"
              ? "Live"
              : connection.mode === "fallback-demo"
                ? "Demo 回退"
                : "Demo"}
          </span>
        </div>

        <nav className="nav-tabs" aria-label="PipeDeck 视图导航">
          <button
            type="button"
            className={`nav-tab ${view === "overview" ? "active" : ""}`}
            onClick={() => handleSwitchTab("overview")}
          >
            <Layers size={13} />
            总览
          </button>
          <button
            type="button"
            className={`nav-tab ${view === "detail" ? "active" : ""}`}
            onClick={() => handleSwitchTab("detail")}
          >
            <FileTerminal size={13} />
            详情与日志
          </button>
          <button
            type="button"
            className={`nav-tab ${view === "metrics" ? "active" : ""}`}
            onClick={() => handleSwitchTab("metrics")}
          >
            <BarChart3 size={13} />
            指标
          </button>
          <button
            type="button"
            className={`nav-tab ${view === "notifications" ? "active" : ""}`}
            onClick={() => handleSwitchTab("notifications")}
          >
            <Bell size={13} />
            通知
          </button>
          <button
            type="button"
            className={`nav-tab ${view === "operations" ? "active" : ""}`}
            onClick={() => handleSwitchTab("operations")}
          >
            <Wrench size={13} />
            操作台
          </button>
        </nav>
      </header>

      <main className="main-content">
        {connection.mode === "fallback-demo" && connection.fallbackReason && (
          <div className="banner">
            <span>{connection.fallbackReason}</span>
          </div>
        )}

        {globalError && (
          <div className="banner danger">
            <span>{globalError}</span>
          </div>
        )}

        {!isConnected ? (
          <div className="card muted">正在与 MCP 宿主建立握手...</div>
        ) : view === "overview" ? (
          <OverviewView
            overview={overview}
            loading={loadingOverview}
            syncing={syncing}
            syncMessage={syncMessage}
            canOpenLinks={canOpenLinks}
            canMessageAi={canMessageAi}
            onFilterChange={(f) => void fetchOverview(f)}
            onTriggerSync={() => void handleTriggerSync()}
            onOpenDetail={(pid, plid) => void openPipelineDetail(pid, plid)}
            onOpenOperations={(project) => {
              setOpDraft({
                action: project.status === "manual" ? "play" : "retry",
                projectId: project.projectId,
                ref: project.ref,
                pipelineId: project.pipelineId ?? undefined,
              });
              setView("operations");
              void fetchAudit();
            }}
            onOpenExternal={handleOpenExternal}
            onAskAiSummary={(proj) => void handleAskAiOverviewProject(proj)}
          />
        ) : view === "detail" ? (
          <DetailView
            projects={overview?.items ?? []}
            detail={detail}
            history={history}
            selectedJobId={selectedJobId}
            trace={trace}
            loadingDetail={loadingDetail}
            loadingTrace={loadingTrace}
            canOpenLinks={canOpenLinks}
            canMessageAi={canMessageAi}
            canUpdateContext={canUpdateContext}
            onBackOverview={() => setView("overview")}
            onSelectPipeline={(pid, plid) => void openPipelineDetail(pid, plid)}
            onSelectJob={(job) => {
              setSelectedJobId(job.jobId);
              if (detail) {
                void fetchJobTrace(detail.projectId, detail.pipelineId, job.jobId);
              }
            }}
            onRefreshTrace={() => {
              if (detail && selectedJobId) {
                void fetchJobTrace(detail.projectId, detail.pipelineId, selectedJobId);
              }
            }}
            onDiagnoseWithAi={(d, j, t) => void handleDiagnoseJob(d, j, t)}
            onAttachContext={(d, j, t) => void handleAttachJobContext(d, j, t)}
            onQuickOperation={(act, d, job) => {
              setOpDraft({
                action: act,
                projectId: d.projectId,
                ref: d.ref,
                pipelineId: d.pipelineId,
                jobId: job?.jobId,
              });
              setView("operations");
              void fetchAudit();
            }}
            onOpenExternal={handleOpenExternal}
          />
        ) : view === "metrics" ? (
          <MetricsView
            projects={overview?.items ?? []}
            selectedProjectId={metricsProjectId}
            days={metricsDays}
            metrics={metrics}
            loading={loadingMetrics}
            onChangeParams={(pid, d) => void fetchMetrics(pid, d)}
          />
        ) : view === "notifications" ? (
          <NotificationsView
            notifications={notifications}
            loading={loadingNotif}
            canMessageAi={canMessageAi}
            onRefresh={() => void fetchNotifications()}
            onOpenDetail={(pid, plid) => void openPipelineDetail(pid, plid)}
            onAskAiNotification={(item) => void handleAskAiNotification(item)}
          />
        ) : (
          <OperationsView
            projects={overview?.items ?? []}
            draft={opDraft}
            audit={audit}
            loadingAudit={loadingAudit}
            onPreview={async (req: ActionPreviewRequest) => {
              const res = await callTool<{
                preview: ActionPreviewResponse;
                connection: ConnectionInfo;
              }>("app_action_preview", req as unknown as Record<string, unknown>);
              setConnection(res.connection);
              return res.preview;
            }}
            onExecute={async (confirmationToken: string) => {
              const res = await callTool<{
                result: ActionExecuteResponse;
                connection: ConnectionInfo;
              }>("app_action_execute", { confirmationToken });
              setConnection(res.connection);
              await fetchAudit();
              return res.result;
            }}
            onRefreshAudit={() => void fetchAudit()}
          />
        )}
      </main>
    </div>
  );
};
