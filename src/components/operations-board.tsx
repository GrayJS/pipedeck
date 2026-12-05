"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Play, Plus, RotateCcw, Trash2, XCircle } from "lucide-react";
import { PdSelect } from "@/components/ui/select";
import type { ActionAuditRecord, PreviewRecord } from "@/lib/services/actions";
import type { ProjectOverviewItem } from "@/lib/services/dashboard";
import { formatDateTime } from "@/shared/format";

interface VarRow {
  id: number;
  key: string;
  value: string;
}

export function OperationsBoard({
  projects,
  initialAudit,
  readOnlyReason = null,
  writeDisabled = false,
}: {
  projects: ProjectOverviewItem[];
  initialAudit: ActionAuditRecord[];
  readOnlyReason?: string | null;
  writeDisabled?: boolean;
}) {
  const t = useTranslations("operations");
  const firstProject = projects[0];
  const [action, setAction] = useState<"create" | "retry" | "cancel" | "play">("create");
  const [projectId, setProjectId] = useState(firstProject?.projectId ?? 101);
  const [ref, setRef] = useState(firstProject?.ref ?? "main");
  const [pipelineIdInput, setPipelineIdInput] = useState(
    firstProject?.pipelineId ? String(firstProject.pipelineId) : "",
  );
  const [jobIdInput, setJobIdInput] = useState("");
  const [variables, setVariables] = useState<VarRow[]>([
    { id: 1, key: "DEPLOY_ENV", value: "test" },
    { id: 2, key: "RUN_SMOKE_TESTS", value: "true" },
  ]);
  const [preview, setPreview] = useState<PreviewRecord | null>(null);
  const [error, setError] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [audit, setAudit] = useState<ActionAuditRecord[]>(initialAudit);

  function invalidatePreview() {
    setPreview(null);
    setError("");
  }

  function addVariable() {
    setVariables((prev) => [...prev, { id: Date.now(), key: "", value: "" }]);
    invalidatePreview();
  }

  function updateVar(id: number, field: "key" | "value", val: string) {
    setVariables((prev) => prev.map((v) => (v.id === id ? { ...v, [field]: val } : v)));
    invalidatePreview();
  }

  function removeVar(id: number) {
    setVariables((prev) => prev.filter((v) => v.id !== id));
    invalidatePreview();
  }

  async function handlePreview() {
    setError("");
    setBusy(true);
    try {
      const parsedPipelineId = Number.parseInt(pipelineIdInput.trim(), 10);
      const parsedJobId = Number.parseInt(jobIdInput.trim(), 10);
      const res = await fetch("/api/v1/actions/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          projectId,
          ref: ref.trim() || "main",
          pipelineId:
            action !== "create" && Number.isFinite(parsedPipelineId) && parsedPipelineId > 0
              ? parsedPipelineId
              : undefined,
          jobId:
            action === "play" && Number.isFinite(parsedJobId) && parsedJobId > 0
              ? parsedJobId
              : undefined,
          variables:
            action === "create" || action === "play"
              ? variables
                  .filter((v) => v.key.trim().length > 0)
                  .map(({ key, value }) => ({ key: key.trim(), value }))
              : [],
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message ?? "Preview failed");
        setPreview(null);
        return;
      }
      setPreview(data as PreviewRecord);
    } finally {
      setBusy(false);
    }
  }

  async function handleExecute() {
    if (!preview) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/v1/actions/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmationToken: preview.token }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message ?? "Execution failed");
        return;
      }
      if (data.audit) {
        setAudit((prev) => [data.audit as ActionAuditRecord, ...prev]);
      }
      setPreview(null);
    } finally {
      setBusy(false);
    }
  }

  const actions = [
    { id: "create" as const, label: t("actionCreate"), icon: Plus },
    { id: "retry" as const, label: t("actionRetry"), icon: RotateCcw },
    { id: "cancel" as const, label: t("actionCancel"), icon: XCircle },
    { id: "play" as const, label: t("actionPlay"), icon: Play },
  ];

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t("title")}</h1>
          <p className="mt-1 text-[13px]" style={{ color: "var(--text-2)" }}>
            {t("description")}
          </p>
        </div>
        <Link
          href="/"
          className="inline-flex h-9 items-center rounded-md border px-3 text-[13px] font-medium"
          style={{ background: "var(--surface)", borderColor: "var(--border-strong)" }}
        >
          ←
        </Link>
      </header>

      {readOnlyReason && (
        <div
          className="rounded-xl border px-4 py-3 text-[13px]"
          style={{
            background: writeDisabled ? "var(--warn-soft)" : "var(--surface)",
            borderColor: writeDisabled ? "var(--warn-bd)" : "var(--border-strong)",
            color: writeDisabled ? "var(--warn-ink)" : "var(--text-2)",
          }}
        >
          {readOnlyReason}
        </div>
      )}

      {!writeDisabled && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {/* Left: Form */}
          <section
            className="rounded-xl border"
            style={{
              background: "var(--surface)",
              borderColor: "var(--border)",
              boxShadow: "var(--shadow-card)",
            }}
          >
            <div className="border-b px-4 py-3" style={{ borderColor: "var(--border)" }}>
              <h2 className="text-[15px] font-semibold">{t("chooseTitle")}</h2>
            </div>
            <div className="flex flex-col gap-4 p-4">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2" role="radiogroup">
                {actions.map((item) => {
                  const Icon = item.icon;
                  const active = action === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => {
                        setAction(item.id);
                        invalidatePreview();
                      }}
                      className="pd-btn flex h-10 items-center justify-between gap-2 rounded-lg border px-3 text-[13px] font-medium"
                      style={{
                        background: active ? "var(--primary-soft)" : "var(--control-bg)",
                        borderColor: active ? "var(--primary)" : "var(--border-strong)",
                        color: active ? "var(--primary-ink)" : "var(--text)",
                        boxShadow: active ? "0 0 0 2px var(--primary-soft)" : undefined,
                      }}
                    >
                      <span className="inline-flex items-center gap-2">
                        <Icon className="h-3.5 w-3.5" />
                        {item.label}
                      </span>
                      <span
                        className="grid h-4 w-4 place-items-center rounded-full border"
                        style={{
                          borderColor: active ? "var(--primary)" : "var(--border-strong)",
                        }}
                      >
                        {active && (
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ background: "var(--primary)" }}
                          />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div
                  className="flex flex-col gap-1.5 text-[12px] font-medium"
                  style={{ color: "var(--text-2)" }}
                >
                  <span>{t("project")}</span>
                  <PdSelect
                    mono
                    ariaLabel={t("project")}
                    value={String(projectId)}
                    onChange={(val) => {
                      const nextId = Number(val);
                      setProjectId(nextId);
                      const matched = projects.find((p) => p.projectId === nextId);
                      if (matched) {
                        setRef(matched.ref || "main");
                        setPipelineIdInput(matched.pipelineId ? String(matched.pipelineId) : "");
                      }
                      invalidatePreview();
                    }}
                    options={
                      projects.length > 0
                        ? projects.map((p) => ({
                            value: String(p.projectId),
                            label: p.name,
                            sublabel: `${p.group} · ${p.ref}${p.pipelineId ? ` · #${p.pipelineId}` : ""}`,
                          }))
                        : [{ value: String(projectId), label: `project #${projectId}` }]
                    }
                  />
                </div>
                <div
                  className="flex flex-col gap-1.5 text-[12px] font-medium"
                  style={{ color: "var(--text-2)" }}
                >
                  <span>{t("branch")}</span>
                  <input
                    type="text"
                    value={ref}
                    onChange={(e) => {
                      setRef(e.target.value);
                      invalidatePreview();
                    }}
                    placeholder="main"
                    aria-label={t("branch")}
                    className="pd-input mono h-10 rounded-md border px-3 text-[13px]"
                    style={{
                      background: "var(--control-bg)",
                      borderColor: "var(--border-strong)",
                      color: "var(--text)",
                    }}
                  />
                </div>
              </div>

              {action !== "create" && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div
                    className="flex flex-col gap-1.5 text-[12px] font-medium"
                    style={{ color: "var(--text-2)" }}
                  >
                    <span>Pipeline ID</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={pipelineIdInput}
                      onChange={(e) => {
                        setPipelineIdInput(e.target.value);
                        invalidatePreview();
                      }}
                      placeholder="e.g. 4821"
                      className="pd-input mono h-10 rounded-md border px-3 text-[13px]"
                      style={{
                        background: "var(--control-bg)",
                        borderColor: "var(--border-strong)",
                        color: "var(--text)",
                      }}
                    />
                  </div>
                  {action === "play" && (
                    <div
                      className="flex flex-col gap-1.5 text-[12px] font-medium"
                      style={{ color: "var(--text-2)" }}
                    >
                      <span>Job ID</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={jobIdInput}
                        onChange={(e) => {
                          setJobIdInput(e.target.value);
                          invalidatePreview();
                        }}
                        placeholder="e.g. 903"
                        className="pd-input mono h-10 rounded-md border px-3 text-[13px]"
                        style={{
                          background: "var(--control-bg)",
                          borderColor: "var(--border-strong)",
                          color: "var(--text)",
                        }}
                      />
                    </div>
                  )}
                </div>
              )}

              {action === "create" && (
                <div
                  className="flex flex-col gap-2.5 rounded-lg border p-3.5"
                  style={{ background: "var(--bg-subtle)", borderColor: "var(--border)" }}
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-[13px] font-semibold">{t("variablesTitle")}</h3>
                    <button
                      type="button"
                      onClick={addVariable}
                      className="inline-flex h-7 items-center gap-1 rounded border px-2.5 text-[12px]"
                      style={{ background: "var(--surface)", borderColor: "var(--border-strong)" }}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {t("addVariable")}
                    </button>
                  </div>

                  {variables.map((v) => (
                    <div
                      key={v.id}
                      className="grid grid-cols-1 items-center gap-2 sm:grid-cols-[1fr_1.2fr_auto]"
                    >
                      <input
                        value={v.key}
                        onChange={(e) => updateVar(v.id, "key", e.target.value)}
                        placeholder={t("varKey")}
                        className="pd-input mono"
                      />
                      <input
                        value={v.value}
                        onChange={(e) => updateVar(v.id, "value", e.target.value)}
                        placeholder={t("varValue")}
                        className="pd-input mono"
                      />
                      <button
                        type="button"
                        onClick={() => removeVar(v.id)}
                        aria-label={t("remove")}
                        className="pd-btn grid h-9 w-9 place-items-center rounded-lg border"
                        style={{
                          background: "var(--surface)",
                          borderColor: "var(--border)",
                          color: "var(--err-ink)",
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}

                  <p className="text-[12px]" style={{ color: "var(--text-3)" }}>
                    {t("varHelp")}
                  </p>
                </div>
              )}

              {error && (
                <div
                  className="rounded-md border px-3 py-2 text-[12.5px]"
                  style={{
                    background: "var(--err-soft)",
                    borderColor: "var(--err-bd)",
                    color: "var(--err-ink)",
                  }}
                >
                  {error}
                </div>
              )}

              <div>
                <button
                  type="button"
                  onClick={handlePreview}
                  disabled={busy}
                  className="inline-flex h-9 items-center rounded-md border px-4 text-[13px] font-medium"
                  style={{ background: "var(--surface)", borderColor: "var(--border-strong)" }}
                >
                  {t("previewBtn")}
                </button>
              </div>
            </div>
          </section>

          {/* Right: Preview & Confirm */}
          <section
            className="flex flex-col overflow-hidden rounded-xl border"
            style={{
              background: "var(--surface)",
              borderColor: "var(--border)",
              boxShadow: "var(--shadow-card)",
            }}
          >
            <div
              className="flex items-center justify-between border-b px-4 py-3"
              style={{ borderColor: "var(--border)" }}
            >
              <h2 className="text-[15px] font-semibold">{t("confirmTitle")}</h2>
              {preview && (
                <span
                  className="rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium"
                  style={{
                    background: "var(--warn-soft)",
                    borderColor: "var(--warn-bd)",
                    color: "var(--warn-ink)",
                  }}
                >
                  {t("previewValid")}
                </span>
              )}
            </div>
            <div className="flex flex-1 flex-col gap-4 p-4">
              {!preview ? (
                <p className="text-[13px]" style={{ color: "var(--text-3)" }}>
                  {t("needPreview")}
                </p>
              ) : (
                <>
                  <dl className="grid grid-cols-[100px_1fr] gap-y-2 text-[13px]">
                    <dt style={{ color: "var(--text-3)" }}>{t("project")}</dt>
                    <dd className="mono font-semibold">{preview.projectPath}</dd>
                    <dt style={{ color: "var(--text-3)" }}>{t("branch")}</dt>
                    <dd className="mono">{preview.ref}</dd>
                    <dt style={{ color: "var(--text-3)" }}>SHA</dt>
                    <dd className="mono" style={{ color: "var(--primary-ink)" }}>
                      {preview.previewSha} · {preview.commitTitle}
                    </dd>
                    <dt style={{ color: "var(--text-3)" }}>Operator</dt>
                    <dd>{preview.username}</dd>
                  </dl>

                  {preview.variables.length > 0 && (
                    <div
                      className="rounded-lg border p-3"
                      style={{ background: "var(--bg-subtle)", borderColor: "var(--border)" }}
                    >
                      <div
                        className="mb-2 text-[12px] font-semibold"
                        style={{ color: "var(--text-2)" }}
                      >
                        {t("variablesTitle")} ({preview.variables.length})
                      </div>
                      <dl className="mono grid grid-cols-[minmax(140px,auto)_1fr] gap-x-4 gap-y-1 text-[12.5px]">
                        {preview.variables.map((v) => (
                          <div key={v.key} className="contents">
                            <dt style={{ color: "var(--text-3)" }}>{v.key}</dt>
                            <dd>{v.value}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  )}
                </>
              )}

              <div className="mt-auto flex justify-end gap-2">
                <button
                  type="button"
                  onClick={handleExecute}
                  disabled={!preview || busy}
                  className="pd-btn inline-flex h-9 items-center rounded-md px-4 text-[13px] font-medium text-white disabled:opacity-40"
                  style={{ background: "var(--primary)" }}
                >
                  {busy ? t("executing") : t("confirmBtn")}
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* Audit History */}
      <section
        className="overflow-hidden rounded-xl border"
        style={{
          background: "var(--surface)",
          borderColor: "var(--border)",
          boxShadow: "var(--shadow-card)",
        }}
      >
        <div
          className="flex items-center justify-between border-b px-4 py-3"
          style={{ borderColor: "var(--border)" }}
        >
          <h2 className="text-[15px] font-semibold">{t("auditTitle")}</h2>
          <span className="text-[12px]" style={{ color: "var(--text-3)" }}>
            {t("auditHint")}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left">
            <thead>
              <tr
                className="border-b text-[11px] font-semibold tracking-wider whitespace-nowrap uppercase"
                style={{
                  background: "var(--bg-subtle)",
                  borderColor: "var(--border)",
                  color: "var(--text-3)",
                }}
              >
                <th className="px-4 py-2.5">{t("colTime")}</th>
                <th className="px-4 py-2.5">{t("colOperator")}</th>
                <th className="px-4 py-2.5">{t("colAction")}</th>
                <th className="px-4 py-2.5">{t("colTarget")}</th>
                <th className="px-4 py-2.5">{t("colVariables")}</th>
                <th className="px-4 py-2.5">{t("colOutcome")}</th>
              </tr>
            </thead>
            <tbody>
              {audit.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-8 text-center text-[13px]"
                    style={{ color: "var(--text-3)" }}
                  >
                    {t("auditEmpty")}
                  </td>
                </tr>
              ) : (
                audit.map((row) => (
                  <tr
                    key={row.id}
                    className="pd-row border-b last:border-b-0"
                    style={{ borderColor: "var(--border)" }}
                  >
                    <td className="mono px-4 py-2.5" style={{ color: "var(--text-2)" }}>
                      {formatDateTime(row.createdAt)}
                    </td>
                    <td className="mono px-4 py-2.5" style={{ color: "var(--text-2)" }}>
                      {row.username ? `@${row.username}` : "—"}
                    </td>
                    <td className="mono px-4 py-2.5">{row.action}</td>
                    <td className="mono px-4 py-2.5">
                      #{row.projectId} · {row.ref ?? ""}{" "}
                      {row.pipelineId ? `#${row.pipelineId}` : ""}
                    </td>
                    <td className="mono px-4 py-2.5 text-[12px]" style={{ color: "var(--text-3)" }}>
                      {row.variableKeys.length > 0 ? row.variableKeys.join(", ") : "—"}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium whitespace-nowrap"
                        style={
                          row.outcome === "accepted"
                            ? {
                                background: "var(--ok-soft)",
                                borderColor: "var(--ok-bd)",
                                color: "var(--ok-ink)",
                              }
                            : row.outcome === "rejected"
                              ? {
                                  background: "var(--err-soft)",
                                  borderColor: "var(--err-bd)",
                                  color: "var(--err-ink)",
                                }
                              : {
                                  background: "var(--warn-soft)",
                                  borderColor: "var(--warn-bd)",
                                  color: "var(--warn-ink)",
                                }
                        }
                      >
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{
                            background:
                              row.outcome === "accepted"
                                ? "var(--ok)"
                                : row.outcome === "rejected"
                                  ? "var(--err)"
                                  : "var(--warn)",
                          }}
                        />
                        {row.outcome === "accepted"
                          ? t("outcomeAccepted")
                          : row.outcome === "rejected"
                            ? t("outcomeRejected")
                            : t("outcomeVerify")}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
