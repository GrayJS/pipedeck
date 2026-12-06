import React from "react";
import { Bell, RefreshCw, Sparkles } from "lucide-react";
import type { NotificationItem, NotificationsResponse } from "../../shared/types";
import { formatShortTime, statusBadgeClass, statusLabel } from "../utils";

interface NotificationsViewProps {
  notifications: NotificationsResponse | null;
  loading: boolean;
  canMessageAi: boolean;
  onRefresh: () => void;
  onOpenDetail: (projectId: number, pipelineId: number) => void;
  onAskAiNotification: (item: NotificationItem) => void;
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  notifications,
  loading,
  canMessageAi,
  onRefresh,
  onOpenDetail,
  onAskAiNotification,
}) => {
  const items = notifications?.items ?? [];

  return (
    <>
      <div className="toolbar" style={{ justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
          <Bell size={14} />
          <span>流水线通知事件 ({items.length})</span>
        </div>
        <button type="button" className="btn btn-sm" onClick={onRefresh} disabled={loading}>
          <RefreshCw size={12} className={loading ? "spin" : ""} />
          刷新通知
        </button>
      </div>

      {loading && !notifications ? (
        <div className="card muted">正在加载通知中心...</div>
      ) : items.length === 0 ? (
        <div className="card muted">当前没有新的异常、待审批或超时通知。</div>
      ) : (
        <div className="project-list">
          {items.map((item) => (
            <div key={item.id} className="project-row">
              <div className="project-meta">
                <div className="project-title">
                  <span className={statusBadgeClass(item.status)}>
                    {statusLabel(item.status)}
                  </span>
                  <span>
                    {item.projectName} #{item.pipelineId}
                  </span>
                </div>
                <div className="project-sub">
                  <span>分支: {item.ref}</span>
                  <span>时间: {formatShortTime(item.observedAt)}</span>
                </div>
              </div>

              <div className="toolbar" style={{ gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => onOpenDetail(item.projectId, item.pipelineId)}
                >
                  查看流水线
                </button>
                {(item.status === "failed" || item.status === "timeout") && canMessageAi && (
                  <button
                    type="button"
                    className="btn btn-sm btn-ai"
                    onClick={() => onAskAiNotification(item)}
                  >
                    <Sparkles size={12} />
                    AI 排查
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
};
