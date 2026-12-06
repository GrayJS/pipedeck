import React, { useMemo, useState } from "react";
import {
  ArrowLeft,
  ExternalLink,
  GitBranch,
  Paperclip,
  RefreshCw,
  Sparkles,
  Terminal,
  Wrench,
} from "lucide-react";
import type {
  JobTraceResponse,
  PipelineDetailView,
  PipelineHistoryItem,
  PipelineJobItem,
  ProjectOverviewItem,
} from "../../shared/types";
import { formatDuration, formatShortTime, statusBadgeClass, statusLabel } from "../utils";

interface DetailViewProps {
  projects: ProjectOverviewItem[];
  detail: PipelineDetailView | null;
  history: PipelineHistoryItem[];
  selectedJobId: number | null;
  trace: JobTraceResponse | null;
  loadingDetail: boolean;
  loadingTrace: boolean;
  canOpenLinks: boolean;
  canMessageAi: boolean;
  canUpdateContext: boolean;
  onBackOverview: () => void;
  onSelectPipeline: (projectId: number, pipelineId: number) => void;
  onSelectJob: (job: PipelineJobItem) => void;
  onRefreshTrace: () => void;
  onDiagnoseWithAi: (detail: PipelineDetailView, job: PipelineJobItem, traceText: string) => void;
  onAttachContext: (detail: PipelineDetailView, job: PipelineJobItem, traceText: string) => void;
  onQuickOperation: (action: "retry" | "cancel" | "play", detail: PipelineDetailView, job?: PipelineJobItem) => void;
  onOpenExternal: (url: string) => void;
}

export const DetailView: React.FC<DetailViewProps> = ({
  projects,
  detail,
  history,
  selectedJobId,
  trace,
  loadingDetail,
  loadingTrace,
  canOpenLinks,
  canMessageAi,
  canUpdateContext,
  onBackOverview,
  onSelectPipeline,
  onSelectJob,
  onRefreshTrace,
  onDiagnoseWithAi,
  onAttachContext,
  onQuickOperation,
  onOpenExternal,
}) => {
  const [traceFilter, setTraceFilter] = useState("");
  const [contextAttached, setContextAttached] = useState(false);

  const allJobs = useMemo(
    () => detail?.stages.flatMap((s) => s.jobs) ?? [],
    [detail],
  );
  const activeJob = allJobs.find((j) => j.jobId === selectedJobId) ?? null;

  const filteredTraceLines = useMemo(() => {
    const raw = trace?.text ?? "";
    const lines = raw.split("\n");
    if (!traceFilter.trim()) return lines;
    const needle = traceFilter.toLowerCase();
    return lines.filter((line) => line.toLowerCase().includes(needle));
  }, [trace, traceFilter]);

  if (loadingDetail && !detail) {
    return <div className="card muted">正在加载流水线详情与作业列表...</div>;
  }

  if (!detail) {
    return (
      <div className="card">
        <div style={{ marginBottom: 8 }}>尚未选择流水线。</div>
        <button type="button" className="btn" onClick={onBackOverview}>
          <ArrowLeft size={13} />
          返回项目总览
        </button>
      </div>
    );
  }

  return (
    <>
      <div className="toolbar" style={{ justifyContent: "space-between" }}>
        <div className="toolbar">
          <button type="button" className="btn btn-sm" onClick={onBackOverview}>
            <ArrowLeft size={13} />
            总览
          </button>

          <select
            className="select"
            value={detail.projectId}
            onChange={(e) => {
              const nextPid = Number(e.target.value);
              const proj = projects.find((p) => p.projectId === nextPid);
              if (proj?.pipelineId) {
                onSelectPipeline(proj.projectId, proj.pipelineId);
              }
            }}
            aria-label="切换项目"
          >
            {projects.map((p) => (
              <option key={p.projectId} value={p.projectId}>
                {p.pathWithNamespace}
              </option>
            ))}
          </select>

          {history.length > 0 && (
            <select
              className="select"
              value={detail.pipelineId}
              onChange={(e) => onSelectPipeline(detail.projectId, Number(e.target.value))}
              aria-label="切换历史流水线"
            >
              {history.map((h) => (
                <option key={h.pipelineId} value={h.pipelineId}>
                  #{h.pipelineId} · {h.ref} · {statusLabel(h.status)}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="toolbar">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onQuickOperation("retry", detail)}
          >
            <Wrench size={12} />
            重试流水线
          </button>
          {detail.status === "running" && (
            <button
              type="button"
              className="btn btn-sm btn-danger"
              onClick={() => onQuickOperation("cancel", detail)}
            >
              取消运行
            </button>
          )}
          {canOpenLinks && detail.pipelineUrl && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onOpenExternal(detail.pipelineUrl)}
            >
              <ExternalLink size={12} />
              GitLab
            </button>
          )}
        </div>
      </div>

      <div className="card card-subtle">
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600 }}>
              <span className={statusBadgeClass(detail.status)}>
                {statusLabel(detail.status)}
              </span>
              <span>
                {detail.projectPath} #{detail.pipelineId}
              </span>
              {detail.refProtected && <span className="badge badge-warning">受保护分支</span>}
            </div>
            <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
              {detail.commitTitle}
            </div>
          </div>

          <div className="project-sub">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
              <GitBranch size={11} />
              {detail.ref}
            </span>
            <span>{detail.sha.slice(0, 8)}</span>
            <span>耗时 {formatDuration(detail.durationSeconds)}</span>
            <span>{formatShortTime(detail.createdAt)}</span>
          </div>
        </div>
      </div>

      <div className="split-grid">
        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ fontWeight: 600, fontSize: 12 }}>阶段与作业 (Stages & Jobs)</div>
          {detail.stages.map((stage) => (
            <div key={stage.name} style={{ display: "flex", flexDirection: "column", gap: 5 }}>
              <div className="muted" style={{ fontSize: 11, fontWeight: 600, textTransform: "uppercase" }}>
                {stage.name}
              </div>
              {stage.jobs.map((job) => (
                <div key={job.jobId} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <button
                    type="button"
                    className={`job-btn ${job.jobId === selectedJobId ? "selected" : ""}`}
                    onClick={() => {
                      setContextAttached(false);
                      onSelectJob(job);
                    }}
                  >
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {job.name}
                    </span>
                    <span className={statusBadgeClass(job.status)}>
                      {statusLabel(job.status)}
                    </span>
                  </button>
                  {job.canPlay && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onQuickOperation("play", detail, job)}
                    >
                      手动触发 {job.name}
                    </button>
                  )}
                </div>
              ))}
            </div>
          ))}
        </div>

        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div className="toolbar" style={{ justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600, fontSize: 12 }}>
              <Terminal size={14} />
              {activeJob ? (
                <>
                  <span>
                    {activeJob.name} (#{activeJob.jobId})
                  </span>
                  <span className="muted" style={{ fontWeight: 400 }}>
                    {formatDuration(activeJob.durationSeconds)}
                  </span>
                </>
              ) : (
                <span>选择左侧任意 Job 查看脱敏日志</span>
              )}
            </div>

            {activeJob && (
              <div className="toolbar" style={{ gap: 6 }}>
                <input
                  className="input"
                  style={{ height: 26, width: 130, fontSize: 11 }}
                  placeholder="过滤日志关键词..."
                  value={traceFilter}
                  onChange={(e) => setTraceFilter(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={onRefreshTrace}
                  disabled={loadingTrace}
                >
                  <RefreshCw size={12} className={loadingTrace ? "spin" : ""} />
                </button>
              </div>
            )}
          </div>

          {activeJob && trace && (canMessageAi || canUpdateContext) && (
            <div className="toolbar" style={{ gap: 6 }}>
              {canMessageAi && (
                <button
                  type="button"
                  className="btn btn-sm btn-ai"
                  onClick={() => onDiagnoseWithAi(detail, activeJob, trace.text)}
                >
                  <Sparkles size={12} />
                  发送日志让 AI 诊断根因
                </button>
              )}
              {canUpdateContext && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    onAttachContext(detail, activeJob, trace.text);
                    setContextAttached(true);
                  }}
                >
                  <Paperclip size={12} />
                  {contextAttached ? "已附加到下条消息" : "附加日志为对话上下文"}
                </button>
              )}
            </div>
          )}

          {loadingTrace ? (
            <div className="muted" style={{ padding: 12 }}>
              正在拉取脱敏 Job 日志...
            </div>
          ) : trace ? (
            <>
              <pre className="trace-box">
                {filteredTraceLines.map((line, i) => {
                  const isErr = /\b(FAIL|ERROR|Exception|AssertionError|TypeError|OperationalError)\b/i.test(
                    line,
                  );
                  return (
                    <div key={i} className={isErr ? "trace-line-err" : undefined}>
                      {line || " "}
                    </div>
                  );
                })}
              </pre>
              <div className="muted" style={{ fontSize: 11, display: "flex", justifyContent: "space-between" }}>
                <span>已自动剥离 ANSI 控制符并对凭据执行 [MASKED] 脱敏</span>
                <span>
                  {trace.byteLength} bytes{trace.truncated ? "（已截断尾部展示）" : ""}
                </span>
              </div>
            </>
          ) : (
            <div className="muted" style={{ padding: 12 }}>
              点击左侧 Job 即可实时查看日志并一键交给 AI 排障。
            </div>
          )}
        </div>
      </div>
    </>
  );
};
