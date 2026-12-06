import React, { useEffect, useState } from "react";
import { CheckCircle2, Plus, RefreshCw, ShieldAlert, Trash2 } from "lucide-react";
import type {
  ActionAuditRecord,
  ActionExecuteResponse,
  ActionPreviewRequest,
  ActionPreviewResponse,
  ActionType,
  ActionVariable,
  ProjectOverviewItem,
} from "../../shared/types";
import { formatShortTime, statusBadgeClass, statusLabel } from "../utils";

export interface OperationDraft {
  action: ActionType;
  projectId: number;
  ref: string;
  pipelineId?: number;
  jobId?: number;
}

interface OperationsViewProps {
  projects: ProjectOverviewItem[];
  draft: OperationDraft | null;
  audit: ActionAuditRecord[];
  loadingAudit: boolean;
  onPreview: (req: ActionPreviewRequest) => Promise<ActionPreviewResponse>;
  onExecute: (confirmationToken: string) => Promise<ActionExecuteResponse>;
  onRefreshAudit: () => void;
}

export const OperationsView: React.FC<OperationsViewProps> = ({
  projects,
  draft,
  audit,
  loadingAudit,
  onPreview,
  onExecute,
  onRefreshAudit,
}) => {
  const firstProject = projects[0];
  const [action, setAction] = useState<ActionType>(draft?.action ?? "retry");
  const [projectId, setProjectId] = useState<number>(
    draft?.projectId ?? firstProject?.projectId ?? 0,
  );
  const [ref, setRef] = useState<string>(draft?.ref ?? firstProject?.ref ?? "main");
  const [pipelineId, setPipelineId] = useState<string>(
    draft?.pipelineId ? String(draft.pipelineId) : firstProject?.pipelineId ? String(firstProject.pipelineId) : "",
  );
  const [jobId, setJobId] = useState<string>(draft?.jobId ? String(draft.jobId) : "");
  const [variables, setVariables] = useState<ActionVariable[]>([]);

  const [previewing, setPreviewing] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [preview, setPreview] = useState<ActionPreviewResponse | null>(null);
  const [execResult, setExecResult] = useState<ActionExecuteResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!draft) return;
    setAction(draft.action);
    setProjectId(draft.projectId);
    setRef(draft.ref);
    setPipelineId(draft.pipelineId ? String(draft.pipelineId) : "");
    setJobId(draft.jobId ? String(draft.jobId) : "");
    setPreview(null);
    setExecResult(null);
    setErrorMsg(null);
  }, [draft]);

  const handleProjectChange = (nextId: number) => {
    setProjectId(nextId);
    const proj = projects.find((p) => p.projectId === nextId);
    if (proj) {
      setRef(proj.ref);
      setPipelineId(proj.pipelineId ? String(proj.pipelineId) : "");
    }
    setPreview(null);
  };

  const handlePreview = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setExecResult(null);
    setPreview(null);

    if (!projectId || !ref.trim()) {
      setErrorMsg("请选择项目并填写目标分支 ref。");
      return;
    }

    setPreviewing(true);
    try {
      const cleanedVars = variables.filter((v) => v.key.trim().length > 0);
      const res = await onPreview({
        action,
        projectId,
        ref: ref.trim(),
        pipelineId: pipelineId.trim() ? Number(pipelineId) : undefined,
        jobId: jobId.trim() ? Number(jobId) : undefined,
        variables: cleanedVars.length > 0 ? cleanedVars : undefined,
      });
      setPreview(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setPreviewing(false);
    }
  };

  const handleExecute = async () => {
    if (!preview?.confirmationToken) return;
    setErrorMsg(null);
    setExecuting(true);
    try {
      const res = await onExecute(preview.confirmationToken);
      setExecResult(res);
      if (res.ok) {
        setPreview(null);
      } else {
        setErrorMsg(res.message ?? "执行失败");
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setExecuting(false);
    }
  };

  return (
    <>
      <div className="banner info">
        <span>
          安全写操作台采用「两步确认」：先生成 2 分钟一次性预览令牌并核对最新 Commit SHA，再由人工确认执行（模型无法绕过界面直接触发）。
        </span>
      </div>

      <form className="card" onSubmit={handlePreview} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div className="form-grid">
          <div className="field">
            <label>操作类型</label>
            <select
              className="select"
              value={action}
              onChange={(e) => {
                setAction(e.target.value as ActionType);
                setPreview(null);
              }}
            >
              <option value="create">触发新流水线 (create)</option>
              <option value="retry">重试流水线 (retry)</option>
              <option value="cancel">取消流水线 (cancel)</option>
              <option value="play">手动执行作业 (play)</option>
            </select>
          </div>

          <div className="field">
            <label>目标项目</label>
            <select
              className="select"
              value={projectId}
              onChange={(e) => handleProjectChange(Number(e.target.value))}
            >
              {projects.map((p) => (
                <option key={p.projectId} value={p.projectId}>
                  {p.pathWithNamespace}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label>分支 / Tag (ref)</label>
            <input
              className="input"
              value={ref}
              onChange={(e) => {
                setRef(e.target.value);
                setPreview(null);
              }}
              placeholder="main"
            />
          </div>

          {action !== "create" && (
            <div className="field">
              <label>Pipeline ID</label>
              <input
                className="input"
                value={pipelineId}
                onChange={(e) => {
                  setPipelineId(e.target.value);
                  setPreview(null);
                }}
                placeholder="例如 4821"
              />
            </div>
          )}

          {action === "play" && (
            <div className="field">
              <label>Job ID</label>
              <input
                className="input"
                value={jobId}
                onChange={(e) => {
                  setJobId(e.target.value);
                  setPreview(null);
                }}
                placeholder="例如 903"
              />
            </div>
          )}
        </div>

        {(action === "create" || action === "play") && (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div className="toolbar" style={{ justifyContent: "space-between" }}>
              <span className="muted" style={{ fontSize: 11, fontWeight: 600 }}>
                CI 变量（变量值永不落库，仅审计键名）
              </span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setVariables((prev) => [...prev, { key: "", value: "" }])}
              >
                <Plus size={12} />
                添加变量
              </button>
            </div>
            {variables.map((v, idx) => (
              <div key={idx} className="toolbar" style={{ gap: 6 }}>
                <input
                  className="input"
                  style={{ flex: 1 }}
                  placeholder="KEY (如 DEPLOY_RING)"
                  value={v.key}
                  onChange={(e) =>
                    setVariables((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, key: e.target.value } : item)),
                    )
                  }
                />
                <input
                  className="input"
                  style={{ flex: 1 }}
                  placeholder="VALUE"
                  value={v.value}
                  onChange={(e) =>
                    setVariables((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, value: e.target.value } : item)),
                    )
                  }
                />
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  onClick={() => setVariables((prev) => prev.filter((_, i) => i !== idx))}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="toolbar">
          <button type="submit" className="btn btn-primary" disabled={previewing}>
            {previewing ? "正在生成预览..." : "1. 生成预览与确认令牌"}
          </button>
        </div>
      </form>

      {errorMsg && <div className="banner danger">{errorMsg}</div>}

      {preview && (
        <div className="card" style={{ borderColor: "var(--border-warning)", background: "var(--bg-warning)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, marginBottom: 6 }}>
            <ShieldAlert size={15} />
            <span>请二次确认即将执行的写操作</span>
          </div>
          <div style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 3 }}>
            <div>
              动作：<strong>{preview.action}</strong> · 项目：<strong>{preview.projectPath}</strong>
            </div>
            <div>
              分支：<strong>{preview.ref}</strong>{" "}
              {preview.refProtected && <span className="badge badge-danger">受保护分支</span>}
              {preview.pipelineId ? ` · Pipeline #${preview.pipelineId}` : ""}
              {preview.jobId ? ` · Job #${preview.jobId}` : ""}
            </div>
            <div className="mono">
              最新 Commit: {preview.previewSha.slice(0, 8)} — {preview.commitTitle}
            </div>
            <div>令牌有效期至：{formatShortTime(preview.expiresAt)}</div>
            {!preview.allowed && (
              <div style={{ color: "var(--text-danger)", fontWeight: 600 }}>
                策略拒绝：{preview.denialReason ?? "不在 GITLAB_ACTION_TARGETS 白名单中"}
              </div>
            )}
          </div>
          <div className="toolbar" style={{ marginTop: 10 }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!preview.allowed || executing}
              onClick={handleExecute}
            >
              {executing ? "执行中..." : "2. 确认执行"}
            </button>
            <button type="button" className="btn" onClick={() => setPreview(null)}>
              取消
            </button>
          </div>
        </div>
      )}

      {execResult?.ok && (
        <div className="banner success">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <CheckCircle2 size={14} />
            {execResult.message ?? `操作已执行（Pipeline #${execResult.pipelineId ?? ""}）`}
          </span>
        </div>
      )}

      <div className="card">
        <div className="toolbar" style={{ justifyContent: "space-between", marginBottom: 8 }}>
          <strong style={{ fontSize: 12 }}>操作审计日志</strong>
          <button type="button" className="btn btn-sm" onClick={onRefreshAudit} disabled={loadingAudit}>
            <RefreshCw size={12} className={loadingAudit ? "spin" : ""} />
            刷新
          </button>
        </div>

        {audit.length === 0 ? (
          <div className="muted">暂无写操作审计记录。</div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="table">
              <thead>
                <tr>
                  <th>时间</th>
                  <th>动作</th>
                  <th>操作人</th>
                  <th>分支 / 流水线</th>
                  <th>结果</th>
                </tr>
              </thead>
              <tbody>
                {audit.map((rec) => (
                  <tr key={rec.id}>
                    <td className="mono">{formatShortTime(rec.createdAt)}</td>
                    <td className="mono">{rec.action}</td>
                    <td>@{rec.username ?? "operator"}</td>
                    <td className="mono">
                      {rec.ref ?? "—"}
                      {rec.pipelineId ? ` #${rec.pipelineId}` : ""}
                    </td>
                    <td>
                      <span className={statusBadgeClass(rec.outcome)}>
                        {statusLabel(rec.outcome)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
};
