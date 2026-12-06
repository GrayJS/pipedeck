import type {
  ActionAuditRecord,
  ActionExecuteResponse,
  ActionPreviewRequest,
  ActionPreviewResponse,
  ConnectionInfo,
  JobTraceResponse,
  MetricDaysWindow,
  NotificationsResponse,
  OverviewResponse,
  PipelineDetailView,
  PipelineHistoryResponse,
  ProjectMetricsView,
  SyncTriggerResponse,
} from "../shared/types.js";
import {
  executeDemoAction,
  getDemoActionAudit,
  getDemoHistory,
  getDemoJobTrace,
  getDemoMetrics,
  getDemoNotifications,
  getDemoOverview,
  getDemoPipelineDetail,
  previewDemoAction,
  triggerDemoSync,
} from "./demo-data.js";

export interface PipeDeckClientOptions {
  baseUrl?: string;
  forceDemo?: boolean;
  authCookie?: string;
  timeoutMs?: number;
}

export interface ApiResult<T> {
  data: T;
  connection: ConnectionInfo;
}

export class PipeDeckClient {
  private readonly baseUrl: string | null;
  private readonly forceDemo: boolean;
  private readonly authCookie?: string;
  private readonly timeoutMs: number;

  constructor(options: PipeDeckClientOptions = {}) {
    const rawUrl = options.baseUrl?.trim();
    this.baseUrl = rawUrl ? rawUrl.replace(/\/+$/, "") : null;
    this.forceDemo = Boolean(options.forceDemo) || !this.baseUrl;
    this.authCookie = options.authCookie?.trim() || undefined;
    this.timeoutMs = options.timeoutMs ?? 10_000;
  }

  public getBaseUrl(): string | null {
    return this.baseUrl;
  }

  private async requestJson<T>(
    path: string,
    init: { method?: "GET" | "POST"; body?: unknown } = {},
  ): Promise<T> {
    if (!this.baseUrl) {
      throw new Error("PIPEDECK_URL is not configured");
    }

    const url = `${this.baseUrl}${path}`;
    const headers: Record<string, string> = {
      Accept: "application/json",
      Origin: new URL(this.baseUrl).origin,
    };

    if (init.body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    if (this.authCookie) {
      headers.Cookie = this.authCookie;
    }

    const response = await fetch(url, {
      method: init.method ?? "GET",
      headers,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    const text = await response.text();
    let parsed: unknown = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = { message: text };
      }
    }

    if (!response.ok) {
      const msg =
        parsed && typeof parsed === "object" && "message" in parsed && typeof parsed.message === "string"
          ? parsed.message
          : `PipeDeck API HTTP ${response.status}`;
      const error = new Error(msg) as Error & { status?: number; payload?: unknown };
      error.status = response.status;
      error.payload = parsed;
      throw error;
    }

    return parsed as T;
  }

  private async withFallback<T>(
    liveFn: () => Promise<T>,
    demoFn: () => T,
    allowFallbackOnHttpError = false,
  ): Promise<ApiResult<T>> {
    if (this.forceDemo) {
      return {
        data: demoFn(),
        connection: { mode: "demo", baseUrl: this.baseUrl },
      };
    }

    try {
      const data = await liveFn();
      return {
        data,
        connection: { mode: "live", baseUrl: this.baseUrl },
      };
    } catch (err) {
      const status = (err as { status?: number })?.status;
      // Only fall back to Demo on network/unreachable errors (no HTTP status) unless explicitly allowed
      if (typeof status === "number" && !allowFallbackOnHttpError) {
        throw err;
      }
      const reason = err instanceof Error ? err.message : String(err);
      return {
        data: demoFn(),
        connection: {
          mode: "fallback-demo",
          baseUrl: this.baseUrl,
          fallbackReason: `Unable to reach ${this.baseUrl} (${reason}); showing built-in demo data.`,
        },
      };
    }
  }

  public async getOverview(filters?: {
    q?: string;
    group?: string;
    status?: string;
    page?: number;
    pageSize?: number;
  }): Promise<ApiResult<OverviewResponse>> {
    const params = new URLSearchParams();
    if (filters?.q) params.set("q", filters.q);
    if (filters?.group) params.set("group", filters.group);
    if (filters?.status) params.set("status", filters.status);
    if (filters?.page) params.set("page", String(filters.page));
    if (filters?.pageSize) params.set("pageSize", String(filters.pageSize));
    const query = params.toString() ? `?${params.toString()}` : "";

    return this.withFallback(
      () => this.requestJson<OverviewResponse>(`/api/v1/projects${query}`),
      () => getDemoOverview(filters),
    );
  }

  public async getHistory(
    projectId: number,
    filters?: { ref?: string; status?: string; page?: number; pageSize?: number },
  ): Promise<ApiResult<PipelineHistoryResponse | null>> {
    const params = new URLSearchParams();
    if (filters?.ref) params.set("ref", filters.ref);
    if (filters?.status) params.set("status", filters.status);
    if (filters?.page) params.set("page", String(filters.page));
    if (filters?.pageSize) params.set("pageSize", String(filters.pageSize));
    const query = params.toString() ? `?${params.toString()}` : "";

    return this.withFallback(
      () => this.requestJson<PipelineHistoryResponse>(`/api/v1/projects/${projectId}/pipelines${query}`),
      () => getDemoHistory(projectId, filters),
    );
  }

  public async getPipelineDetail(
    projectId: number,
    pipelineId: number,
  ): Promise<ApiResult<PipelineDetailView | null>> {
    return this.withFallback(
      () =>
        this.requestJson<PipelineDetailView>(
          `/api/v1/projects/${projectId}/pipelines/${pipelineId}`,
        ),
      () => getDemoPipelineDetail(projectId, pipelineId),
    );
  }

  public async getJobTrace(
    projectId: number,
    pipelineId: number,
    jobId: number,
  ): Promise<ApiResult<JobTraceResponse>> {
    return this.withFallback(
      () =>
        this.requestJson<JobTraceResponse>(
          `/api/v1/projects/${projectId}/pipelines/${pipelineId}/jobs/${jobId}/trace`,
        ),
      () => getDemoJobTrace(jobId),
    );
  }

  public async getMetrics(
    projectId: number,
    days: MetricDaysWindow = 7,
    ref = "all",
  ): Promise<ApiResult<ProjectMetricsView | null>> {
    const params = new URLSearchParams({ days: String(days), ref });
    return this.withFallback(
      () =>
        this.requestJson<ProjectMetricsView>(
          `/api/v1/projects/${projectId}/metrics?${params.toString()}`,
        ),
      () => getDemoMetrics(projectId, days, ref),
    );
  }

  public async getNotifications(afterId = 0): Promise<ApiResult<NotificationsResponse>> {
    const query = afterId > 0 ? `?afterId=${afterId}` : "";
    return this.withFallback(
      () => this.requestJson<NotificationsResponse>(`/api/v1/notifications${query}`),
      () => getDemoNotifications(afterId),
    );
  }

  public async triggerSync(): Promise<ApiResult<SyncTriggerResponse>> {
    return this.withFallback(
      () => this.requestJson<SyncTriggerResponse>("/api/v1/sync", { method: "POST" }),
      () => triggerDemoSync(),
    );
  }

  public async previewAction(
    request: ActionPreviewRequest,
  ): Promise<ApiResult<ActionPreviewResponse>> {
    return this.withFallback(
      () =>
        this.requestJson<ActionPreviewResponse>("/api/v1/actions/preview", {
          method: "POST",
          body: request,
        }),
      () => previewDemoAction(request),
    );
  }

  public async executeAction(
    confirmationToken: string,
  ): Promise<ApiResult<ActionExecuteResponse>> {
    return this.withFallback(
      () =>
        this.requestJson<ActionExecuteResponse>("/api/v1/actions/execute", {
          method: "POST",
          body: { confirmationToken },
        }),
      () => executeDemoAction(confirmationToken),
    );
  }

  public async getActionAudit(): Promise<ApiResult<ActionAuditRecord[]>> {
    return this.withFallback(
      async () => {
        const res = await this.requestJson<{ items: ActionAuditRecord[] }>("/api/v1/actions/audit");
        return res.items ?? [];
      },
      () => getDemoActionAudit(),
    );
  }
}
