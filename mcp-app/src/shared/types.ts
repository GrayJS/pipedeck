export type StageStatus = "ok" | "wait" | "run" | "err" | "pending";

export interface StageNode {
  name: string;
  status: StageStatus;
  duration?: string;
}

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

export interface OverviewResponse {
  items: ProjectOverviewItem[];
  groups: string[];
  statusCounts: Record<string, number>;
  total: number;
  page: number;
  pageSize: number;
  demoMode: boolean;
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

export interface PipelineHistoryResponse {
  projectId: number;
  projectName: string;
  projectPath: string;
  items: PipelineHistoryItem[];
  total: number;
  page: number;
  pageSize: number;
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

export interface JobTraceResponse {
  text: string;
  byteLength: number;
  truncated: boolean;
}

export interface DailyMetricPoint {
  date: string;
  passed: number;
  failed: number;
  other: number;
}

export type MetricDaysWindow = 7 | 30 | 90;

export interface ProjectMetricsView {
  projectId: number;
  projectPath: string;
  days: MetricDaysWindow;
  ref: string;
  timeZone: string;
  totalRuns: number;
  successCount: number;
  failedCount: number;
  successRate: number | null;
  avgDurationSeconds: number | null;
  durationSampleCount: number;
  coveredDays: number;
  daily: DailyMetricPoint[];
  statusCounts: Record<string, number>;
  computedAt: string;
  backfillWarning?: string | null;
}

export interface NotificationItem {
  id: number;
  projectId: number;
  projectName: string;
  pipelineId: number;
  ref: string;
  status: string;
  observedAt: string;
}

export interface NotificationsResponse {
  items: NotificationItem[];
  nextAfterId: number;
  earliestAvailableId: number;
  cursorExpired: boolean;
}

export type ActionType = "create" | "retry" | "cancel" | "play";

export interface ActionVariable {
  key: string;
  value: string;
}

export interface ActionPreviewRequest {
  action: ActionType;
  projectId: number;
  ref: string;
  pipelineId?: number;
  jobId?: number;
  variables?: ActionVariable[];
}

export interface ActionPreviewResponse {
  confirmationToken: string;
  expiresAt: string;
  action: ActionType;
  projectId: number;
  projectPath: string;
  ref: string;
  refProtected: boolean;
  pipelineId?: number;
  jobId?: number;
  previewSha: string;
  commitTitle: string;
  variableKeys: string[];
  allowed: boolean;
  denialReason: string | null;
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

export interface ActionExecuteResponse {
  ok: boolean;
  code?: string;
  message?: string;
  pipelineId?: number;
  webUrl?: string;
  audit?: ActionAuditRecord;
}

export interface SyncTriggerResponse {
  accepted: boolean;
  mode?: string;
  taskId?: string;
  scheduledAt?: string;
  message?: string;
}

export type AppViewMode = "overview" | "detail" | "metrics" | "notifications" | "operations";

export interface ConnectionInfo {
  mode: "live" | "demo" | "fallback-demo";
  baseUrl: string | null;
  fallbackReason?: string;
}

export interface InitialAppPayload {
  view: AppViewMode;
  connection: ConnectionInfo;
  projectId?: number;
  pipelineId?: number;
  jobId?: number;
  overview?: OverviewResponse;
  detail?: PipelineDetailView | null;
  trace?: JobTraceResponse | null;
  metrics?: ProjectMetricsView | null;
  notifications?: NotificationsResponse | null;
  audit?: ActionAuditRecord[];
  filters?: {
    q?: string;
    group?: string;
    status?: string;
    days?: MetricDaysWindow;
  };
}
