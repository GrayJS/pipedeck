import React from "react";
import type {
  MetricDaysWindow,
  ProjectMetricsView,
  ProjectOverviewItem,
} from "../../shared/types";
import { formatDuration } from "../utils";

interface MetricsViewProps {
  projects: ProjectOverviewItem[];
  selectedProjectId: number | null;
  days: MetricDaysWindow;
  metrics: ProjectMetricsView | null;
  loading: boolean;
  onChangeParams: (projectId: number, days: MetricDaysWindow) => void;
}

export const MetricsView: React.FC<MetricsViewProps> = ({
  projects,
  selectedProjectId,
  days,
  metrics,
  loading,
  onChangeParams,
}) => {
  const effectiveProjectId = selectedProjectId ?? projects[0]?.projectId ?? 0;

  const maxDailyTotal = Math.max(
    1,
    ...(metrics?.daily.map((d) => d.passed + d.failed + d.other) ?? [1]),
  );

  return (
    <>
      <div className="toolbar" style={{ justifyContent: "space-between" }}>
        <div className="toolbar">
          <select
            className="select"
            value={effectiveProjectId}
            onChange={(e) => onChangeParams(Number(e.target.value), days)}
            aria-label="选择统计项目"
          >
            {projects.map((p) => (
              <option key={p.projectId} value={p.projectId}>
                {p.pathWithNamespace}
              </option>
            ))}
          </select>

          <div className="nav-tabs">
            {([7, 30, 90] as MetricDaysWindow[]).map((win) => (
              <button
                key={win}
                type="button"
                className={`nav-tab ${days === win ? "active" : ""}`}
                onClick={() => effectiveProjectId && onChangeParams(effectiveProjectId, win)}
              >
                近 {win} 天
              </button>
            ))}
          </div>
        </div>

        {metrics && (
          <span className="muted" style={{ fontSize: 11 }}>
            时区：{metrics.timeZone} · 分支：{metrics.ref}
          </span>
        )}
      </div>

      {loading && !metrics ? (
        <div className="card muted">正在加载指标数据...</div>
      ) : !metrics ? (
        <div className="card muted">暂无指标数据。</div>
      ) : (
        <>
          <div className="kpi-grid">
            <div className="kpi-card" style={{ cursor: "default" }}>
              <div className="kpi-label">总执行次数</div>
              <div className="kpi-value">{metrics.totalRuns}</div>
            </div>
            <div className="kpi-card" style={{ cursor: "default" }}>
              <div className="kpi-label">成功率</div>
              <div className="kpi-value" style={{ color: "var(--text-success)" }}>
                {metrics.successRate !== null ? `${metrics.successRate}%` : "—"}
              </div>
            </div>
            <div className="kpi-card" style={{ cursor: "default" }}>
              <div className="kpi-label">失败次数</div>
              <div className="kpi-value" style={{ color: "var(--text-danger)" }}>
                {metrics.failedCount}
              </div>
            </div>
            <div className="kpi-card" style={{ cursor: "default" }}>
              <div className="kpi-label">平均耗时</div>
              <div className="kpi-value">{formatDuration(metrics.avgDurationSeconds)}</div>
            </div>
          </div>

          <div className="card">
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 10,
              }}
            >
              <strong style={{ fontSize: 12 }}>每日执行趋势 ({metrics.projectPath})</strong>
              <div style={{ display: "flex", gap: 10, fontSize: 11 }} className="muted">
                <span>
                  <span style={{ color: "#16a34a" }}>■</span> 成功
                </span>
                <span>
                  <span style={{ color: "#dc2626" }}>■</span> 失败
                </span>
                <span>
                  <span style={{ color: "#d97706" }}>■</span> 其他
                </span>
              </div>
            </div>

            {metrics.daily.length === 0 ? (
              <div className="muted">所选窗口内无执行记录。</div>
            ) : (
              <div style={{ overflowX: "auto" }}>
                <svg
                  viewBox={`0 0 ${Math.max(360, metrics.daily.length * 34)} 150`}
                  style={{ width: "100%", height: 150, display: "block" }}
                  role="img"
                  aria-label="Daily CI/CD pipeline runs chart"
                >
                  {metrics.daily.map((point, idx) => {
                    const barW = 18;
                    const x = idx * 34 + 10;
                    const chartH = 112;
                    const passedH = (point.passed / maxDailyTotal) * chartH;
                    const failedH = (point.failed / maxDailyTotal) * chartH;
                    const otherH = (point.other / maxDailyTotal) * chartH;

                    const yPassed = 122 - passedH;
                    const yFailed = yPassed - failedH;
                    const yOther = yFailed - otherH;

                    return (
                      <g key={`${point.date}-${idx}`}>
                        <title>
                          {`${point.date}: 成功 ${point.passed}, 失败 ${point.failed}, 其他 ${point.other}`}
                        </title>
                        {passedH > 0 && (
                          <rect x={x} y={yPassed} width={barW} height={passedH} rx={2} fill="#16a34a" />
                        )}
                        {failedH > 0 && (
                          <rect x={x} y={yFailed} width={barW} height={failedH} rx={2} fill="#dc2626" />
                        )}
                        {otherH > 0 && (
                          <rect x={x} y={yOther} width={barW} height={otherH} rx={2} fill="#d97706" />
                        )}
                        <text
                          x={x + barW / 2}
                          y={140}
                          textAnchor="middle"
                          fontSize="9"
                          fill="var(--text-tertiary)"
                        >
                          {point.date}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            )}
          </div>

          <div className="card">
            <strong style={{ fontSize: 12, display: "block", marginBottom: 8 }}>状态分布</strong>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {Object.entries(metrics.statusCounts).map(([st, cnt]) => (
                <span key={st} className="badge">
                  {st}: <strong>{cnt}</strong>
                </span>
              ))}
            </div>
          </div>
        </>
      )}
    </>
  );
};
