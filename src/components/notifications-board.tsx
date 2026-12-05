"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Bell, CheckCheck } from "lucide-react";
import type { NotificationItem } from "@/lib/services/notifications";
import { formatDateTime } from "@/shared/format";

const READ_CURSOR_KEY = "pipedeck-notif-read-cursor";
const PREFS_KEY = "pipedeck-notif-prefs";

interface NotificationPrefs {
  failed: boolean;
  manual: boolean;
  recovered: boolean;
  timeout: boolean;
  success: boolean;
  projectIds: number[];
}

const DEFAULT_PREFS: NotificationPrefs = {
  failed: true,
  manual: true,
  recovered: true,
  timeout: true,
  success: false,
  projectIds: [],
};

function loadPrefs(): NotificationPrefs {
  if (typeof window === "undefined") return DEFAULT_PREFS;
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<NotificationPrefs>;
    return {
      ...DEFAULT_PREFS,
      ...parsed,
      projectIds: Array.isArray(parsed.projectIds) ? parsed.projectIds : [],
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function NotificationsBoard({
  initialItems,
  projects = [],
}: {
  initialItems: NotificationItem[];
  projects?: Array<{ projectId: number; name: string; pathWithNamespace: string }>;
}) {
  const t = useTranslations();
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [projectSearch, setProjectSearch] = useState("");
  const [prefs, setPrefs] = useState<NotificationPrefs>(loadPrefs);
  const [readCursor, setReadCursor] = useState<number>(() => {
    if (typeof window === "undefined") return 101;
    const saved = Number.parseInt(localStorage.getItem(READ_CURSOR_KEY) ?? "101", 10);
    return Number.isFinite(saved) ? saved : 101;
  });
  const [desktopPermission, setDesktopPermission] = useState<string>(() =>
    typeof Notification !== "undefined" ? Notification.permission : "default",
  );

  function savePrefs(updater: (prev: NotificationPrefs) => NotificationPrefs) {
    setPrefs((prev) => {
      const next = updater(prev);
      localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event("pipedeck-notif-prefs-changed"));
      return next;
    });
  }

  function togglePref(key: Exclude<keyof NotificationPrefs, "projectIds">) {
    savePrefs((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function toggleProjectSub(projectId: number) {
    savePrefs((prev) => ({
      ...prev,
      projectIds: prev.projectIds.includes(projectId)
        ? prev.projectIds.filter((id) => id !== projectId)
        : [...prev.projectIds, projectId],
    }));
  }

  function clearProjectSubs() {
    savePrefs((prev) => ({ ...prev, projectIds: [] }));
  }

  function markAllRead() {
    const maxId = initialItems[0]?.id ?? readCursor;
    setReadCursor(maxId);
    localStorage.setItem(READ_CURSOR_KEY, String(maxId));
  }

  async function requestDesktop() {
    if (typeof Notification === "undefined") return;
    const perm = await Notification.requestPermission();
    setDesktopPermission(perm);
  }

  const subscribedItems = initialItems.filter((n) => {
    if (prefs.projectIds.length > 0 && !prefs.projectIds.includes(n.projectId)) return false;
    if (n.status === "failed") return prefs.failed;
    if (n.status === "manual") return prefs.manual;
    if (n.status === "recovered") return prefs.recovered;
    if (n.status === "timeout") return prefs.timeout;
    if (n.status === "success") return prefs.success;
    return true;
  });

  const filteredProjects = projects.filter((p) => {
    const q = projectSearch.trim().toLowerCase();
    if (!q) return true;
    return p.name.toLowerCase().includes(q) || p.pathWithNamespace.toLowerCase().includes(q);
  });

  const unreadCount = subscribedItems.filter((n) => n.id > readCursor).length;
  const visible =
    filter === "unread" ? subscribedItems.filter((n) => n.id > readCursor) : subscribedItems;

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t("notifications.title")}</h1>
          <p className="mt-1 text-[13px]" style={{ color: "var(--text-2)" }}>
            {t("notifications.description")}
          </p>
        </div>
        <button
          type="button"
          onClick={markAllRead}
          className="pd-btn inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-[13px] font-medium"
          style={{ background: "var(--surface)", borderColor: "var(--border-strong)" }}
        >
          <CheckCheck className="h-4 w-4" />
          {t("notifications.markAllRead")}
        </button>
      </header>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.9fr)]">
        <section
          className="flex flex-col overflow-hidden rounded-xl border"
          style={{
            background: "var(--surface)",
            borderColor: "var(--border)",
            boxShadow: "var(--shadow-card)",
          }}
        >
          <div className="border-b px-4 py-3" style={{ borderColor: "var(--border)" }}>
            <h2 className="text-[15px] font-semibold">{t("notifications.subscriptions")}</h2>
          </div>
          <div className="flex flex-col gap-2 p-4 text-[13px]">
            {(
              [
                { key: "failed", label: t("notifications.subFailed") },
                { key: "manual", label: t("notifications.subManual") },
                { key: "recovered", label: t("notifications.subRecovered") },
                { key: "timeout", label: t("notifications.subTimeout") },
                { key: "success", label: t("notifications.subSuccess") },
              ] as const
            ).map((item) => (
              <label
                key={item.key}
                className="pd-row flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2.5"
                style={{ background: "var(--bg-subtle)", borderColor: "var(--border)" }}
              >
                <span>{item.label}</span>
                <input
                  type="checkbox"
                  checked={prefs[item.key]}
                  onChange={() => togglePref(item.key)}
                  className="h-4 w-4 cursor-pointer rounded"
                  style={{ accentColor: "var(--primary)" }}
                />
              </label>
            ))}

            {projects.length > 0 && (
              <div className="mt-2 border-t pt-3" style={{ borderColor: "var(--border)" }}>
                <div className="mb-2 flex items-center justify-between text-[12px]">
                  <span className="font-semibold" style={{ color: "var(--text-2)" }}>
                    项目订阅（
                    {prefs.projectIds.length === 0 ? "全部" : `${prefs.projectIds.length} 个`}）
                  </span>
                  {prefs.projectIds.length > 0 && (
                    <button
                      type="button"
                      onClick={clearProjectSubs}
                      className="hover:underline"
                      style={{ color: "var(--primary-ink)" }}
                    >
                      重置为全部
                    </button>
                  )}
                </div>
                {projects.length > 6 && (
                  <input
                    type="search"
                    value={projectSearch}
                    onChange={(e) => setProjectSearch(e.target.value)}
                    placeholder="筛选项目…"
                    className="pd-input mb-2 h-8 w-full text-[12px]"
                  />
                )}
                <div className="flex max-h-44 flex-col gap-1 overflow-auto pr-1">
                  {filteredProjects.slice(0, 60).map((p) => {
                    const checked = prefs.projectIds.includes(p.projectId);
                    return (
                      <label
                        key={p.projectId}
                        title={p.pathWithNamespace}
                        className="pd-row flex cursor-pointer items-center justify-between gap-2 rounded px-2 py-1 text-[12px]"
                      >
                        <span className="mono min-w-0 truncate">{p.name}</span>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleProjectSub(p.projectId)}
                          className="h-3.5 w-3.5 shrink-0 cursor-pointer rounded"
                          style={{ accentColor: "var(--primary)" }}
                        />
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
          <div
            className="mt-auto flex items-center justify-between border-t px-4 py-3 text-[12.5px]"
            style={{ background: "var(--bg-subtle)", borderColor: "var(--border)" }}
          >
            <span style={{ color: "var(--text-3)" }}>
              {desktopPermission === "granted"
                ? t("notifications.desktopEnabled")
                : t("notifications.enableDesktop")}
            </span>
            <button
              type="button"
              onClick={requestDesktop}
              disabled={desktopPermission === "granted"}
              className="pd-btn inline-flex h-8 items-center gap-1 rounded border px-2.5 text-[12px] disabled:opacity-50"
              style={{ background: "var(--surface)", borderColor: "var(--border-strong)" }}
            >
              <Bell className="h-3.5 w-3.5" />
              {t("notifications.enableDesktop")}
            </button>
          </div>
        </section>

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
            <h2 className="text-[15px] font-semibold">{t("notifications.recordsTitle")}</h2>
            <div
              className="inline-flex rounded-md border p-0.5 text-[12px]"
              style={{ background: "var(--bg)", borderColor: "var(--border)" }}
            >
              <button
                type="button"
                onClick={() => setFilter("all")}
                className="rounded px-2.5 py-1"
                style={{
                  background: filter === "all" ? "var(--surface-active)" : "transparent",
                }}
              >
                {t("notifications.filterAll")}
              </button>
              <button
                type="button"
                onClick={() => setFilter("unread")}
                className="rounded px-2.5 py-1"
                style={{
                  background: filter === "unread" ? "var(--surface-active)" : "transparent",
                }}
              >
                {t("notifications.filterUnread")} {unreadCount}
              </button>
            </div>
          </div>

          <div>
            {visible.length === 0 ? (
              <div
                className="flex flex-col items-center justify-center gap-2 px-4 py-12 text-center text-[13px]"
                style={{ color: "var(--text-3)" }}
              >
                <Bell className="h-5 w-5 opacity-50" />
                <span>{t("notifications.empty")}</span>
              </div>
            ) : (
              visible.map((item) => {
                const isUnread = item.id > readCursor;
                return (
                  <article
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3.5 last:border-b-0"
                    style={{ borderColor: "var(--border)" }}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <strong className="mono">{item.projectName}</strong>
                        <span className="text-[12px]" style={{ color: "var(--text-2)" }}>
                          {t(`status.${item.status}`)}
                        </span>
                        {isUnread && (
                          <span
                            className="rounded-full px-2 py-0.5 text-[11px] font-medium"
                            style={{
                              background: "var(--primary-soft)",
                              color: "var(--primary-ink)",
                            }}
                          >
                            {t("notifications.unreadBadge")}
                          </span>
                        )}
                      </div>
                      <p className="mono mt-1 text-[12px]" style={{ color: "var(--text-3)" }}>
                        #{item.pipelineId} · {item.ref} · {formatDateTime(item.observedAt)}
                      </p>
                    </div>
                    <Link
                      href={`/detail?projectId=${item.projectId}&pipelineId=${item.pipelineId}`}
                      className="text-[12.5px] font-medium"
                      style={{ color: "var(--primary-ink)" }}
                    >
                      {t("overview.viewDetail")} →
                    </Link>
                  </article>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
