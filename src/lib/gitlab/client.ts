import { logger } from "@/lib/logger";

export type GitLabErrorKind =
  | "invalid_credentials"
  | "forbidden"
  | "not_found"
  | "rate_limited"
  | "upstream_error"
  | "network_error";

export class GitLabApiError extends Error {
  readonly kind: GitLabErrorKind;
  readonly status?: number;
  readonly retryAfterSeconds?: number;

  constructor(
    kind: GitLabErrorKind,
    message: string,
    options?: { status?: number; retryAfterSeconds?: number },
  ) {
    super(message);
    this.name = "GitLabApiError";
    this.kind = kind;
    this.status = options?.status;
    this.retryAfterSeconds = options?.retryAfterSeconds;
  }
}

export interface GitLabGroupSummary {
  id: number;
  name: string;
  full_path: string;
}

export interface GitLabProjectSummary {
  id: number;
  name: string;
  path_with_namespace: string;
  archived?: boolean;
  default_branch?: string | null;
  web_url?: string;
  ci_config_path?: string | null;
  namespace?: { full_path?: string; name?: string };
}

export interface GitLabPipelineSummary {
  id: number;
  ref: string;
  sha: string;
  status: string;
  source?: string;
  web_url?: string;
  created_at: string;
  updated_at: string;
  duration?: number | null;
}

export interface GitLabJobSummary {
  id: number;
  name: string;
  stage: string;
  status: string;
  duration?: number | null;
  started_at?: string | null;
  finished_at?: string | null;
  created_at?: string | null;
  pipeline?: { id: number };
}

export interface GitLabClientOptions {
  baseUrl: string;
  token: string;
  authMode?: "private_token" | "bearer";
  timeoutMs?: number;
  maxConcurrency?: number;
}

export class GitLabClient {
  private readonly apiBase: string;
  private readonly origin: string;
  private readonly token: string;
  private readonly authMode: "private_token" | "bearer";
  private readonly timeoutMs: number;
  private readonly maxConcurrency: number;
  private inFlight = 0;
  private readonly queue: Array<() => void> = [];

  constructor(options: GitLabClientOptions) {
    const normalized = options.baseUrl.replace(/\/+$/, "");
    this.apiBase = `${normalized}/api/v4`;
    this.origin = new URL(normalized).origin;
    this.token = options.token;
    this.authMode = options.authMode ?? "private_token";
    this.timeoutMs = options.timeoutMs ?? 15_000;
    this.maxConcurrency = options.maxConcurrency ?? 4;
  }

  private async acquireSlot(): Promise<void> {
    if (this.inFlight < this.maxConcurrency) {
      this.inFlight += 1;
      return;
    }
    await new Promise<void>((resolve) => {
      this.queue.push(() => {
        this.inFlight += 1;
        resolve();
      });
    });
  }

  private releaseSlot(): void {
    this.inFlight = Math.max(0, this.inFlight - 1);
    const next = this.queue.shift();
    if (next) next();
  }

  private async requestJson<T>(
    endpointPath: string,
    options?: { method?: "GET" | "POST"; body?: unknown },
  ): Promise<{ data: T; headers: Headers }> {
    const url = endpointPath.startsWith("http")
      ? endpointPath
      : `${this.apiBase}${endpointPath.startsWith("/") ? endpointPath : `/${endpointPath}`}`;

    const parsed = new URL(url);
    if (parsed.origin !== this.origin) {
      throw new GitLabApiError("network_error", "Refused cross-origin GitLab request");
    }

    const method = options?.method ?? "GET";
    const headers: Record<string, string> = {
      Accept: "application/json",
    };
    if (this.authMode === "bearer") {
      headers.Authorization = `Bearer ${this.token}`;
    } else {
      headers["PRIVATE-TOKEN"] = this.token;
    }
    let serializedBody: string | undefined;
    if (options?.body !== undefined) {
      headers["Content-Type"] = "application/json";
      serializedBody = JSON.stringify(options.body);
    }

    await this.acquireSlot();
    try {
      const response = await fetch(url, {
        method,
        redirect: "error",
        signal: AbortSignal.timeout(this.timeoutMs),
        headers,
        body: serializedBody,
      });

      if (!response.ok) {
        let upstreamMessage = "";
        try {
          const errJson = (await response.json()) as { message?: unknown; error?: unknown };
          if (typeof errJson.message === "string") upstreamMessage = errJson.message;
          else if (typeof errJson.error === "string") upstreamMessage = errJson.error;
        } catch {
          // ignore non-JSON error bodies
        }

        if (response.status === 401) {
          throw new GitLabApiError(
            "invalid_credentials",
            upstreamMessage || "GitLab rejected the access token",
            { status: 401 },
          );
        }
        if (response.status === 403) {
          throw new GitLabApiError(
            "forbidden",
            upstreamMessage || "Insufficient GitLab permissions (write actions require api scope)",
            { status: 403 },
          );
        }
        if (response.status === 404) {
          throw new GitLabApiError(
            "not_found",
            upstreamMessage || "GitLab target not found or not visible",
            { status: 404 },
          );
        }
        if (response.status === 429) {
          const rawRetry = response.headers.get("retry-after");
          const parsedRetry = rawRetry ? Number.parseInt(rawRetry, 10) : NaN;
          throw new GitLabApiError("rate_limited", "GitLab API rate limit exceeded", {
            status: 429,
            retryAfterSeconds: Number.isFinite(parsedRetry) && parsedRetry > 0 ? parsedRetry : 60,
          });
        }
        throw new GitLabApiError(
          "upstream_error",
          upstreamMessage || `GitLab returned HTTP ${response.status}`,
          { status: response.status },
        );
      }

      const data = (await response.json()) as T;
      return { data, headers: response.headers };
    } catch (err) {
      if (err instanceof GitLabApiError) throw err;
      logger.warn({ err, endpointPath, method }, "GitLab API network error");
      throw new GitLabApiError("network_error", "Failed to reach GitLab instance");
    } finally {
      this.releaseSlot();
    }
  }

  async verifyToken(): Promise<void> {
    await this.requestJson<unknown[]>("/projects?membership=true&per_page=1");
  }

  async getGroup(idOrPath: string | number): Promise<GitLabGroupSummary> {
    const encoded = encodeURIComponent(String(idOrPath));
    const { data } = await this.requestJson<GitLabGroupSummary>(`/groups/${encoded}`);
    return data;
  }

  async getProject(idOrPath: string | number): Promise<GitLabProjectSummary> {
    const encoded = encodeURIComponent(String(idOrPath));
    const { data } = await this.requestJson<GitLabProjectSummary>(`/projects/${encoded}`);
    return data;
  }

  async verifyProjectPipelinesReadable(projectId: number): Promise<void> {
    await this.requestJson<unknown[]>(`/projects/${projectId}/pipelines?per_page=1`);
  }

  async listGroupProjects(
    groupId: number,
    includeSubgroups: boolean,
  ): Promise<GitLabProjectSummary[]> {
    const results: GitLabProjectSummary[] = [];
    let page = 1;
    const maxPages = 100;

    while (page <= maxPages) {
      const qs = new URLSearchParams({
        include_subgroups: String(includeSubgroups),
        with_shared: "false",
        archived: "false",
        per_page: "100",
        page: String(page),
      });
      const { data, headers } = await this.requestJson<GitLabProjectSummary[]>(
        `/groups/${groupId}/projects?${qs.toString()}`,
      );
      results.push(...data);

      const nextPageHeader = headers.get("x-next-page")?.trim();
      if (!nextPageHeader) break;
      const nextPage = Number.parseInt(nextPageHeader, 10);
      if (!Number.isFinite(nextPage) || nextPage <= page) break;
      page = nextPage;
    }

    return results;
  }

  async listProjectPipelines(
    projectId: number,
    options?: {
      updatedAfter?: string;
      updatedBefore?: string;
      perPage?: number;
      maxPages?: number;
    },
  ): Promise<GitLabPipelineSummary[]> {
    const results: GitLabPipelineSummary[] = [];
    let page = 1;
    const perPage = options?.perPage ?? 50;
    const maxPages = options?.maxPages ?? 20;

    while (page <= maxPages) {
      const qs = new URLSearchParams({
        order_by: "id",
        sort: "desc",
        per_page: String(perPage),
        page: String(page),
      });
      if (options?.updatedAfter) qs.set("updated_after", options.updatedAfter);
      if (options?.updatedBefore) qs.set("updated_before", options.updatedBefore);

      const { data, headers } = await this.requestJson<GitLabPipelineSummary[]>(
        `/projects/${projectId}/pipelines?${qs.toString()}`,
      );
      results.push(...data);

      const nextPageHeader = headers.get("x-next-page")?.trim();
      if (!nextPageHeader || maxPages === 1) break;
      const nextPage = Number.parseInt(nextPageHeader, 10);
      if (!Number.isFinite(nextPage) || nextPage <= page) break;
      page = nextPage;
    }

    return results;
  }

  async getPipelineDetail(projectId: number, pipelineId: number): Promise<GitLabPipelineSummary> {
    const { data } = await this.requestJson<GitLabPipelineSummary>(
      `/projects/${projectId}/pipelines/${pipelineId}`,
    );
    return data;
  }

  async listPipelineJobs(projectId: number, pipelineId: number): Promise<GitLabJobSummary[]> {
    const { data } = await this.requestJson<GitLabJobSummary[]>(
      `/projects/${projectId}/pipelines/${pipelineId}/jobs?per_page=100`,
    );
    return data;
  }

  async checkCiConfigStatus(
    projectId: number,
    defaultBranch?: string | null,
    ciConfigPath?: string | null,
  ): Promise<"configured" | "missing" | "unknown"> {
    const branch = defaultBranch?.trim();
    if (!branch) return "unknown";
    const filePath = ciConfigPath?.trim() || ".gitlab-ci.yml";
    // External/remote CI config paths (e.g. "file@group/project" or "https://...") are configured outside repo
    if (filePath.includes("@") || /^https?:\/\//i.test(filePath)) {
      return "configured";
    }

    const encodedFile = encodeURIComponent(filePath);
    const qs = new URLSearchParams({ ref: branch });
    try {
      await this.requestJson<unknown>(
        `/projects/${projectId}/repository/files/${encodedFile}?${qs.toString()}`,
      );
      return "configured";
    } catch (err) {
      if (err instanceof GitLabApiError && err.kind === "not_found") {
        return "missing";
      }
      return "unknown";
    }
  }

  async getBranchHead(
    projectId: number,
    ref: string,
  ): Promise<{ sha: string; commitTitle: string; protected: boolean } | null> {
    const encodedRef = encodeURIComponent(ref);
    try {
      const { data } = await this.requestJson<{
        protected?: boolean;
        commit?: { id?: string; title?: string };
      }>(`/projects/${projectId}/repository/branches/${encodedRef}`);
      if (!data.commit?.id) return null;
      return {
        sha: data.commit.id,
        commitTitle: data.commit.title ?? "",
        protected: Boolean(data.protected),
      };
    } catch {
      return null;
    }
  }

  async createPipeline(
    projectId: number,
    ref: string,
    variables: Array<{ key: string; value: string }> = [],
  ): Promise<GitLabPipelineSummary> {
    const { data } = await this.requestJson<GitLabPipelineSummary>(
      `/projects/${projectId}/pipeline`,
      {
        method: "POST",
        body: {
          ref,
          variables: variables.map((v) => ({ key: v.key, value: v.value })),
        },
      },
    );
    return data;
  }

  async retryPipeline(projectId: number, pipelineId: number): Promise<GitLabPipelineSummary> {
    const { data } = await this.requestJson<GitLabPipelineSummary>(
      `/projects/${projectId}/pipelines/${pipelineId}/retry`,
      { method: "POST" },
    );
    return data;
  }

  async cancelPipeline(projectId: number, pipelineId: number): Promise<GitLabPipelineSummary> {
    const { data } = await this.requestJson<GitLabPipelineSummary>(
      `/projects/${projectId}/pipelines/${pipelineId}/cancel`,
      { method: "POST" },
    );
    return data;
  }

  async playJob(
    projectId: number,
    jobId: number,
    variables: Array<{ key: string; value: string }> = [],
  ): Promise<GitLabJobSummary> {
    const body =
      variables.length > 0
        ? {
            job_variables_attributes: variables.map((v) => ({ key: v.key, value: v.value })),
          }
        : undefined;
    const { data } = await this.requestJson<GitLabJobSummary>(
      `/projects/${projectId}/jobs/${jobId}/play`,
      { method: "POST", body },
    );
    return data;
  }
}
