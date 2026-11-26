"use client";

import { Check, Circle, Loader2, Pause, X } from "lucide-react";

export type StageStatus = "ok" | "wait" | "run" | "err" | "pending";

export interface StageNode {
  name: string;
  status: StageStatus;
  duration?: string;
}

interface StageStepperProps {
  stages: StageNode[];
}

function getStageVisual(status: StageStatus) {
  switch (status) {
    case "ok":
      return {
        ring: "var(--ok-bd)",
        bg: "var(--ok-soft)",
        ink: "var(--ok-ink)",
        line: "var(--ok)",
        label: "成功",
      };
    case "wait":
      return {
        ring: "var(--warn-bd)",
        bg: "var(--warn-soft)",
        ink: "var(--warn-ink)",
        line: "var(--warn)",
        label: "等待手动",
      };
    case "run":
      return {
        ring: "var(--run-bd)",
        bg: "var(--run-soft)",
        ink: "var(--run-ink)",
        line: "var(--run)",
        label: "运行中",
      };
    case "err":
      return {
        ring: "var(--err-bd)",
        bg: "var(--err-soft)",
        ink: "var(--err-ink)",
        line: "var(--err)",
        label: "失败",
      };
    default:
      return {
        ring: "var(--border-strong)",
        bg: "transparent",
        ink: "var(--text-3)",
        line: "var(--border-strong)",
        label: "未开始",
      };
  }
}

export function StageStepper({ stages }: StageStepperProps) {
  if (stages.length === 0) {
    return <span style={{ color: "var(--text-3)" }}>—</span>;
  }

  return (
    <div className="inline-flex items-center">
      {stages.map((stage, idx) => {
        const v = getStageVisual(stage.status);
        const nextStage = stages[idx + 1];
        const lineColor =
          stage.status === "ok" && nextStage && nextStage.status !== "pending"
            ? getStageVisual(nextStage.status).line
            : stage.status === "ok"
              ? "var(--ok-bd)"
              : "var(--border-strong)";

        return (
          <div key={`${stage.name}-${idx}`} className="group relative inline-flex items-center">
            <div
              className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-transform group-hover:scale-[1.03]"
              style={{
                background: v.bg,
                borderColor: v.ring,
                color: v.ink,
              }}
              title={`${stage.name} · ${v.label}${stage.duration ? ` (${stage.duration})` : ""}`}
            >
              {stage.status === "ok" && <Check className="h-3 w-3 stroke-[2.5]" />}
              {stage.status === "wait" && <Pause className="h-3 w-3 stroke-[2.3]" />}
              {stage.status === "run" && <Loader2 className="h-3 w-3 animate-spin stroke-[2.4]" />}
              {stage.status === "err" && <X className="h-3 w-3 stroke-[2.5]" />}
              {stage.status === "pending" && <Circle className="h-2.5 w-2.5 stroke-[2]" />}
              <span className="mono">{stage.name}</span>
            </div>

            {idx < stages.length - 1 && (
              <span
                className={`mx-1 inline-block h-[2px] w-3.5 rounded-full ${
                  nextStage?.status === "run" ? "pd-flow-line" : ""
                }`}
                style={
                  nextStage?.status === "run"
                    ? {
                        backgroundImage: "linear-gradient(90deg, var(--ok), var(--run), var(--ok))",
                      }
                    : { background: lineColor, opacity: 0.78 }
                }
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
