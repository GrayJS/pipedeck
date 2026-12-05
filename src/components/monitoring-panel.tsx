"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { CheckCircle2, Plus, ShieldAlert, Trash2, XCircle } from "lucide-react";
import { PdSelect } from "@/components/ui/select";
import type { MonitoringSettingsView, TargetTestResult } from "@/lib/services/monitoring";
import { formatDateTime } from "@/shared/format";

interface DraftTarget {
  key: string;
  type: "group" | "project";
  identifier: string;
  includeSubgroups: boolean;
  status: string;
  testResult?: TargetTestResult;
}

export function MonitoringPanel({ initialView }: { initialView: MonitoringSettingsView }) {
  const t = useTranslations("monitoring");
  const [view, setView] = useState<MonitoringSettingsView>(initialView);
  const [csrfToken, setCsrfToken] = useState<string>("");
  const [secretKey, setSecretKey] = useState("");
  const [newType, setNewType] = useState<"group" | "project">("group");
  const [newIdentifier, setNewIdentifier] = useState("");
  const [targets, setTargets] = useState<DraftTarget[]>(() =>
    initialView.targets.map((item) => ({
      key: `${item.type}:${item.gitlabId}`,
      type: item.type,
      identifier: item.fullPath,
      includeSubgroups: item.includeSubgroups,
      status: item.status,
    })),
  );
  const [busy, setBusy] = useState<"idle" | "testing" | "saving">("idle");
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    fetch("/api/v1/monitoring/settings", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.csrfToken) setCsrfToken(data.csrfToken);
      })
      .catch(() => {});
  }, []);

  function addTarget() {
    const trimmed = newIdentifier.trim();
    if (!trimmed) return;
    setTargets((prev) => [
      ...prev,
      {
        key: `${newType}:${trimmed}:${Date.now()}`,
        type: newType,
        identifier: trimmed,
        includeSubgroups: newType === "group",
        status: "pending",
      },
    ]);
    setNewIdentifier("");
    setFeedback(null);
  }

  function removeTarget(key: string) {
    setTargets((prev) => prev.filter((item) => item.key !== key));
    setFeedback(null);
  }

  function toggleSubgroups(key: string) {
    setTargets((prev) =>
      prev.map((item) =>
        item.key === key ? { ...item, includeSubgroups: !item.includeSubgroups } : item,
      ),
    );
  }

  function resolveEffectiveTargets(): DraftTarget[] {
    const trimmed = newIdentifier.trim();
    if (!trimmed) return targets;
    const nextTarget: DraftTarget = {
      key: `${newType}:${trimmed}:${Date.now()}`,
      type: newType,
      identifier: trimmed,
      includeSubgroups: newType === "group",
      status: "pending",
    };
    const nextList = [...targets, nextTarget];
    setTargets(nextList);
    setNewIdentifier("");
    return nextList;
  }

  async function handleTest() {
    const effective = resolveEffectiveTargets();
    if (effective.length === 0 && !secretKey.trim() && !view.secretConfigured) return;
    setBusy("testing");
    setFeedback(null);
    try {
      const res = await fetch("/api/v1/monitoring/test", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-csrf-token": csrfToken,
        },
        body: JSON.stringify({
          secretKey: secretKey || undefined,
          targets: effective.map((item) => ({
            type: item.type,
            identifier: item.identifier,
            includeSubgroups: item.includeSubgroups,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ ok: false, text: data.message ?? t("testFailed") });
        return;
      }
      const results = (data.results ?? []) as TargetTestResult[];
      if (effective.length > 0) {
        setTargets(
          effective.map((item, idx) => ({
            ...item,
            testResult: results[idx],
            status: results[idx]?.ok ? "verified" : "failed",
          })),
        );
      }
      const firstErr = results.find((r) => !r.ok)?.message;
      setFeedback({
        ok: Boolean(data.ok),
        text: data.ok ? t("testPassed") : (firstErr ?? t("testFailed")),
      });
    } finally {
      setBusy("idle");
    }
  }

  async function handleSave() {
    const effective = resolveEffectiveTargets();
    if (effective.length === 0 && !secretKey.trim() && !view.secretConfigured) return;
    setBusy("saving");
    setFeedback(null);
    try {
      const res = await fetch("/api/v1/monitoring/settings", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "x-csrf-token": csrfToken,
        },
        body: JSON.stringify({
          configVersion: view.configVersion,
          secretKey: secretKey || undefined,
          targets: effective.map((item) => ({
            type: item.type,
            identifier: item.identifier,
            includeSubgroups: item.includeSubgroups,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (Array.isArray(data.results)) {
          const results = data.results as TargetTestResult[];
          setTargets(
            effective.map((item, idx) => ({
              ...item,
              testResult: results[idx],
              status: results[idx]?.ok ? "verified" : "failed",
            })),
          );
        }
        setFeedback({ ok: false, text: data.message ?? t("testFailed") });
        return;
      }
      if (data.settings) {
        const nextView = data.settings as MonitoringSettingsView;
        setView(nextView);
        setTargets(
          nextView.targets.map((item) => ({
            key: `${item.type}:${item.gitlabId}`,
            type: item.type,
            identifier: item.fullPath,
            includeSubgroups: item.includeSubgroups,
            status: item.status,
          })),
        );
      }
      setSecretKey("");
      setFeedback({ ok: true, text: t("saveSuccess") });
    } finally {
      setBusy("idle");
    }
  }

  const canSubmit =
    busy === "idle" &&
    (secretKey.trim().length > 0 || targets.length > 0 || newIdentifier.trim().length > 0);

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t("title")}</h1>
          <p className="mt-1 text-[13px]" style={{ color: "var(--text-2)" }}>
            {t("description")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/"
            className="pd-btn inline-flex h-9 items-center rounded-md border px-3 text-[13px] font-medium"
            style={{ background: "var(--surface)", borderColor: "var(--border-strong)" }}
          >
            {t("backToOverview")}
          </Link>
          <button
            type="button"
            onClick={handleTest}
            disabled={!canSubmit}
            className="pd-btn inline-flex h-9 items-center rounded-md border px-3.5 text-[13px] font-medium disabled:opacity-45"
            style={{ background: "var(--surface)", borderColor: "var(--border-strong)" }}
          >
            {busy === "testing" ? t("testing") : t("testConnection")}
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!canSubmit}
            className="pd-btn inline-flex h-9 items-center rounded-md px-4 text-[13px] font-medium text-white disabled:opacity-45"
            style={{ background: "var(--primary)" }}
          >
            {busy === "saving" ? t("saving") : t("saveSettings")}
          </button>
        </div>
      </header>

      {feedback && (
        <div
          className="flex items-center gap-2 rounded-lg border px-4 py-2.5 text-[13px]"
          style={{
            background: feedback.ok ? "var(--ok-soft)" : "var(--err-soft)",
            borderColor: feedback.ok ? "var(--ok-bd)" : "var(--err-bd)",
            color: feedback.ok ? "var(--ok-ink)" : "var(--err-ink)",
          }}
        >
          {feedback.ok ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.45fr)]">
        {/* GitLab Connection Card */}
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
            <h2 className="text-[15px] font-semibold">{t("connectionTitle")}</h2>
            <span
              className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[12px] font-medium"
              style={
                view.secretConfigured
                  ? {
                      background: "var(--ok-soft)",
                      borderColor: "var(--ok-bd)",
                      color: "var(--ok-ink)",
                    }
                  : {
                      background: "var(--warn-soft)",
                      borderColor: "var(--warn-bd)",
                      color: "var(--warn-ink)",
                    }
              }
            >
              {view.secretConfigured ? (
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: "var(--ok)" }} />
              ) : (
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: "var(--warn)" }} />
              )}
              {view.secretConfigured ? t("connected") : t("notConfigured")}
            </span>
          </div>
          <div className="flex flex-col gap-4 p-4">
            <label
              className="flex flex-col gap-1.5 text-[12px] font-medium"
              style={{ color: "var(--text-2)" }}
            >
              <span>{t("gitlabUrl")}</span>
              <input type="url" readOnly value={view.gitlabBaseUrl} className="pd-input mono" />
              <span style={{ color: "var(--text-3)" }}>{t("gitlabUrlHelp")}</span>
            </label>

            <label
              className="flex flex-col gap-1.5 text-[12px] font-medium"
              style={{ color: "var(--text-2)" }}
            >
              <span>{t("secretKey")}</span>
              <input
                type="password"
                autoComplete="new-password"
                disabled={!view.canEditSecretInUi}
                value={secretKey}
                onChange={(e) => setSecretKey(e.target.value)}
                placeholder={t("secretKeyPlaceholder")}
                className="pd-input"
              />
              <span style={{ color: "var(--text-3)" }}>
                {view.credentialSource === "file"
                  ? t("secretFromFile")
                  : view.credentialSource === "ui"
                    ? t("secretFromUi")
                    : t("secretNone")}
              </span>
            </label>

            <div className="mono text-[12px]" style={{ color: "var(--text-3)" }}>
              {t("lastVerified")}:{" "}
              {view.lastVerifiedAt ? formatDateTime(view.lastVerifiedAt) : t("neverVerified")} · v
              {view.configVersion}
            </div>
          </div>
        </section>

        {/* Monitoring Scope Card */}
        <section
          className="rounded-xl border"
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
            <h2 className="text-[15px] font-semibold">{t("targetsTitle")}</h2>
            <span className="mono text-[12px]" style={{ color: "var(--text-3)" }}>
              {targets.length}
            </span>
          </div>

          <div
            className="grid grid-cols-1 gap-2.5 border-b p-4 sm:grid-cols-[110px_minmax(0,1fr)_auto] sm:items-end"
            style={{ borderColor: "var(--border)" }}
          >
            <div
              className="flex flex-col gap-1.5 text-[12px] font-medium"
              style={{ color: "var(--text-2)" }}
            >
              <span>{t("targetType")}</span>
              <PdSelect
                ariaLabel={t("targetType")}
                value={newType}
                onChange={(val) => setNewType(val as "group" | "project")}
                options={[
                  { value: "group", label: t("typeGroup") },
                  { value: "project", label: t("typeProject") },
                ]}
              />
            </div>
            <label
              className="flex flex-col gap-1.5 text-[12px] font-medium"
              style={{ color: "var(--text-2)" }}
            >
              <span>{t("identifier")}</span>
              <input
                type="text"
                value={newIdentifier}
                onChange={(e) => setNewIdentifier(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addTarget();
                  }
                }}
                placeholder={t("identifierPlaceholder")}
                className="pd-input mono"
              />
            </label>
            <button
              type="button"
              onClick={addTarget}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md border px-3 text-[13px] font-medium"
              style={{ background: "var(--bg-subtle)", borderColor: "var(--border-strong)" }}
            >
              <Plus className="h-4 w-4" />
              {t("addTarget")}
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left">
              <thead>
                <tr
                  className="border-b text-[11.5px] font-semibold whitespace-nowrap"
                  style={{
                    background: "var(--bg-subtle)",
                    borderColor: "var(--border)",
                    color: "var(--text-3)",
                  }}
                >
                  <th className="px-4 py-2.5">{t("colType")}</th>
                  <th className="px-4 py-2.5">{t("colTarget")}</th>
                  <th className="px-4 py-2.5">{t("colOptions")}</th>
                  <th className="px-4 py-2.5">{t("colStatus")}</th>
                  <th className="px-4 py-2.5 text-right">{t("colAction")}</th>
                </tr>
              </thead>
              <tbody>
                {targets.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-6 text-center text-[13px]"
                      style={{ color: "var(--text-3)" }}
                    >
                      {t("emptyTargets")}
                    </td>
                  </tr>
                ) : (
                  targets.map((item) => (
                    <tr
                      key={item.key}
                      className="border-b last:border-b-0"
                      style={{ borderColor: "var(--border)" }}
                    >
                      <td className="px-4 py-2.5">
                        {item.type === "group" ? t("typeGroup") : t("typeProject")}
                      </td>
                      <td className="mono px-4 py-2.5 font-semibold">{item.identifier}</td>
                      <td className="px-4 py-2.5">
                        {item.type === "group" ? (
                          <label className="inline-flex cursor-pointer items-center gap-2 text-[12.5px]">
                            <input
                              type="checkbox"
                              checked={item.includeSubgroups}
                              onChange={() => toggleSubgroups(item.key)}
                            />
                            <span>{t("includeSubgroups")}</span>
                          </label>
                        ) : (
                          <span style={{ color: "var(--text-3)" }}>{t("specificProject")}</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-[12px]">
                        {item.testResult ? (
                          <span
                            style={{
                              color: item.testResult.ok ? "var(--ok-ink)" : "var(--err-ink)",
                            }}
                          >
                            {item.testResult.message}
                          </span>
                        ) : (
                          <span style={{ color: "var(--text-3)" }}>{item.status}</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => removeTarget(item.key)}
                          className="inline-flex items-center gap-1 rounded px-2 py-1 text-[12px]"
                          style={{ color: "var(--err-ink)" }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          {t("remove")}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Webhook & Polling Info */}
      <section
        className="overflow-hidden rounded-xl border"
        style={{
          background: "var(--surface)",
          borderColor: "var(--border)",
          boxShadow: "var(--shadow-card)",
        }}
      >
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3"
          style={{ borderColor: "var(--border)" }}
        >
          <h2 className="text-[15px] font-semibold">{t("webhookTitle")}</h2>
          <span className="text-[12px]" style={{ color: "var(--text-3)" }}>
            {t("webhookHint")}
          </span>
        </div>
        <div className="p-4">
          <label className="flex flex-col gap-1.5 text-[12px]" style={{ color: "var(--text-2)" }}>
            <span>{t("webhookReceiver")}</span>
            <input
              type="url"
              readOnly
              value={`${view.webhookPublicOrigin.replace(/\/+$/, "")}/api/v1/webhooks/gitlab/:sourceId`}
              className="mono h-9 rounded-md border px-3 text-[13px]"
              style={{
                background: "var(--bg)",
                borderColor: "var(--border-strong)",
                color: "var(--text)",
              }}
            />
          </label>
        </div>
      </section>
    </div>
  );
}

export function MonitoringForbidden() {
  const t = useTranslations("monitoring");
  return (
    <div
      className="flex flex-col items-start gap-3 rounded-xl border p-6"
      style={{
        background: "var(--surface)",
        borderColor: "var(--err-bd)",
        boxShadow: "var(--shadow-card)",
      }}
    >
      <div
        className="flex items-center gap-2 text-lg font-semibold"
        style={{ color: "var(--err-ink)" }}
      >
        <ShieldAlert className="h-5 w-5" />
        <span>{t("forbiddenTitle")}</span>
      </div>
      <p className="text-[13.5px]" style={{ color: "var(--text-2)" }}>
        {t("forbiddenDesc")}
      </p>
    </div>
  );
}
