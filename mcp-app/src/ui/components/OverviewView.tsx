import React, { useState } from "react";
import {
  ExternalLink,
  GitBranch,
  RefreshCw,
  Search,
  Sparkles,
  Wrench,
} from "lucide-react";
import type { OverviewResponse, ProjectOverviewItem } from "../../shared/types";
import { formatShortTime, statusBadgeClass, statusLabel } from "../utils";

interface OverviewViewProps {
  overview: OverviewResponse | null;
  loading: boolean;
  syncing: boolean;
  syncMessage: string | null;
  canOpenLinks: boolean;
  canMessageAi: boolean;
  onFilterChange: (filters: { q?: string; group?: string; status?: string }) => void;
  onTriggerSync: () => void;
  onOpenDetail: (projectId: number, pipelineId: number) => void;
  onOpenOperations: (project: ProjectOverviewItem) => void;
  onOpenExternal: (url: string) => void;
  onAskAiSummary: (project: ProjectOverviewItem) => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  overview,
  loading,
  syncing,
  syncMessage,
  canOpenLinks,
  canMessageAi,
  onFilterChange,
  onTriggerSync,
  onOpenDetail,
  onOpenOperations,
  onOpenExternal,
  onAskAiSummary,
}) => {
  const [q, setQ] = useState("");
  const [group, setGroup] = useState("all");
  const [status, setStatus] = useState("all");

  const applyFilter = (next: { q?: string; group?: string; status?: string }) => {
    const merged = {
      q: next.q ?? q,
      group: next.group ?? group,
      status: next.status ?? status,
    };
    setQ(merged.q);
    setGroup(merged.group);
    setStatus(merged.status);
    onFilterChange({
      q: merged.q || undefined,
      group: merged.group === "all" ? undefined : merged.group,
      status: merged.status === "all" ? undefined : merged.status,
    });
  };

  const counts = overview?.statusCounts ?? {};
  const failedCount = counts.failed ?? 0;
  const runningCount = counts.running ?? 0;
  const manualCount = counts.manual ?? 0;
  const successCount = counts.success ?? 0;

  return (
    <>
      <div className="kpi-grid">
        <button
          type="button"
          className={`kpi-card ${status === "all" ? "active" : ""}`}
          onClick={() => applyFilter({ status: "all" })}
        >
          <div className="kpi-label">全部监控项目</div>
          <div className="kpi-value">{overview?.total ?? 0}</div>
        </button>
        <button
          type="button"
          className={`kpi-card ${status === "failed" ? "active" : ""}`}
          onClick={() => applyFilter({ status: status === "failed" ? "all" : "failed" })}
        >
          <div className="kpi-label">失败流水线</div>
          <div className="kpi-value" style={{ color: "var(--text-danger)" }}>
            {failedCount}
          </div>
        </button>
        <button
          type="button"
          className={`kpi-card ${status === "manual" ? "active" : ""}`}
          onClick={() => applyFilter({ status: status === "manual" ? "all" : "manual" })}
        >
          <div className="kpi-label">等待手动审批</div>
          <div className="kpi-value" style={{ color: "var(--text-warning)" }}>
            {manualCount}
          </div>
        </button>
        <button
          type="button"
          className={`kpi-card ${status === "running" ? "active" : ""}`}
          onClick={() => applyFilter({ status: status === "running" ? "all" : "running" })}
        >
          <div className="kpi-label">运行中</div>
          <div className="kpi-value" style={{ color: "var(--text-info)" }}>
            {runningCount}
          </div>
        </button>
        <button
          type="button"
          className={`kpi-card ${status === "success" ? "active" : ""}`}
          onClick={() => applyFilter({ status: status === "success" ? "all" : "success" })}
        >
          <div className="kpi-label">健康成功</div>
          <div className="kpi-value" style={{ color: "var(--text-success)" }}>
            {successCount}
          </div>
        </button>
      </div>

      <div className="toolbar">
        <div style={{ position: "relative", flex: "1 1 180px" }}>
          <Search
            size={14}
            style={{
              position: "absolute",
              left: 9,
              top: 9,
              color: "var(--text-tertiary)",
              pointerEvents: "none",
            }}
          />
          <input
            className="input"
            style={{ width: "100%", paddingLeft: 28 }}
            placeholder="搜索项目名 / 路径 / 分支..."
            value={q}
            onChange={(e) => applyFilter({ q: e.target.value })}
          />
        </div>

        <select
          className="select"
          value={group}
          onChange={(e) => applyFilter({ group: e.target.value })}
          aria-label="按分组筛选"
        >
          <option value="all">全部分组</option>
          {(overview?.groups ?? []).map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>

        <select
          className="select"
          value={status}
          onChange={(e) => applyFilter({ status: e.target.value })}
          aria-label="按状态筛选"
        >
          <option value="all">全部状态</option>
          <option value="failed">失败 (failed)</option>
          <option value="manual">待审批 (manual)</option>
          <option value="running">运行中 (running)</option>
          <option value="success">成功 (success)</option>
          <option value="canceled">已取消 (canceled)</option>
        </select>

        <button
          type="button"
          className="btn"
          onClick={onTriggerSync}
          disabled={syncing}
        >
          <RefreshCw size={13} className={syncing ? "spin" : ""} />
          {syncing ? "同步中..." : "同步数据"}
        </button>
      </div>

      {syncMessage && <div className="banner success">{syncMessage}</div>}

      <div className="project-list">
        {loading && !overview ? (
          <div className="card muted">正在加载项目流水线总览...</div>
        ) : !overview || overview.items.length === 0 ? (
          <div className="card muted">没有匹配当前筛选条件的项目。</div>
        ) : (
          overview.items.map((item) => (
            <div key={item.projectId} className="project-row">
              <div className="project-meta">
                <div className="project-title">
                  <span className={statusBadgeClass(item.status)}>
                    {statusLabel(item.status)}
                  </span>
                  <span>{item.pathWithNamespace}</span>
                </div>
                <div className="project-sub">
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                    <GitBranch size={11} />
                    {item.ref}
                  </span>
                  {item.pipelineId && <span>#{item.pipelineId}</span>}
                  {item.sha && <span>{item.sha.slice(0, 8)}</span>}
                  <span>{formatShortTime(item.updatedAt)}</span>
                </div>
              </div>

              <div className="stage-strip">
                {item.stages.map((st, idx) => (
                  <span key={`${st.name}-${idx}`} className={`stage-pill ${st.status}`}>
                    {st.name}
                    {st.duration ? ` · ${st.duration}` : ""}
                  </span>
                ))}
              </div>

              <div className="toolbar" style={{ gap: 6 }}>
                {item.pipelineId && (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => onOpenDetail(item.projectId, item.pipelineId!)}
                  >
                    详情与日志
                  </button>
                )}
                {item.status === "failed" && item.pipelineId && canMessageAi && (
                  <button
                    type="button"
                    className="btn btn-sm btn-ai"
                    onClick={() => onAskAiSummary(item)}
                  >
                    <Sparkles size={12} />
                    AI 诊断
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onOpenOperations(item)}
                  title="前往操作台触发/重试/审批"
                >
                  <Wrench size={12} />
                </button>
                {canOpenLinks && (item.pipelineUrl || item.repoUrl) && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onOpenExternal(item.pipelineUrl ?? item.repoUrl)}
                    title="在 GitLab 中打开"
                  >
                    <ExternalLink size={12} />
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </>
  );
};
