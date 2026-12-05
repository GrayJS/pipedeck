"use client";

import { useEffect, useRef, useState } from "react";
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

function matchesPrefs(n: NotificationItem, prefs: NotificationPrefs): boolean {
  if (prefs.projectIds.length > 0 && !prefs.projectIds.includes(n.projectId)) return false;
  if (n.status === "failed") return prefs.failed;
  if (n.status === "manual") return prefs.manual;
  if (n.status === "recovered") return prefs.recovered;
  if (n.status === "timeout") return prefs.timeout;
  if (n.status === "success") return prefs.success;
  return true;
}

function badgeStyle(status: string) {
  if (status === "failed" || status === "timeout") {
    return { bg: "var(--err-soft)", bd: "var(--err-bd)", ink: "var(--err-ink)" };
  }
  if (status === "manual") {
    return { bg: "var(--warn-soft)", bd: "var(--warn-bd)", ink: "var(--warn-ink)" };
  }
  if (status === "success" || status === "recovered") {
    return { bg: "var(--ok-soft)", bd: "var(--ok-bd)", ink: "var(--ok-ink)" };
  }
  return { bg: "var(--neutral-soft)", bd: "var(--neutral-bd)", ink: "var(--text-2)" };
}

export function NotificationPopover() {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [prefs, setPrefs] = useState<NotificationPrefs>(loadPrefs);
  const [readCursor, setReadCursor] = useState<number>(() => {
    if (typeof window === "undefined") return 101;
    const saved = Number.parseInt(localStorage.getItem(READ_CURSOR_KEY) ?? "101", 10);
    return Number.isFinite(saved) ? saved : 101;
  });
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onPrefs = () => setPrefs(loadPrefs());
    window.addEventListener("pipedeck-notif-prefs-changed", onPrefs);
    return () => window.removeEventListener("pipedeck-notif-prefs-changed", onPrefs);
  }, []);

  const lastNotifiedIdRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    const load = (allowDesktopNotify: boolean) => {
      fetch("/api/v1/notifications?afterId=0", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!active || !Array.isArray(data?.items)) return;
          const fetched = data.items as NotificationItem[];
          setItems(fetched);

          const latestId = fetched[0]?.id ?? 0;
          if (lastNotifiedIdRef.current === null) {
            lastNotifiedIdRef.current = latestId;
            return;
          }

          if (
            allowDesktopNotify &&
            typeof Notification !== "undefined" &&
            Notification.permission === "granted"
          ) {
            const currentPrefs = loadPrefs();
            const fresh = fetched.filter(
              (n) => n.id > (lastNotifiedIdRef.current ?? 0) && matchesPrefs(n, currentPrefs),
            );
            for (const item of fresh.slice(0, 3)) {
              try {
                new Notification(`PipeDeck · ${item.projectName}`, {
                  body: `#${item.pipelineId} (${item.ref}) · ${item.status}`,
                });
              } catch {
                // ignore browser notification errors
              }
            }
          }
          if (latestId > (lastNotifiedIdRef.current ?? 0)) {
            lastNotifiedIdRef.current = latestId;
          }
        })
        .catch(() => {});
    };

    load(false);
    const onPipelineEvent = () => load(true);
    const es = new EventSource("/api/v1/events");
    es.addEventListener("pipeline.updated", onPipelineEvent);
    return () => {
      active = false;
      es.removeEventListener("pipeline.updated", onPipelineEvent);
      es.close();
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function markAllRead() {
    const maxId = items[0]?.id ?? readCursor;
    setReadCursor(maxId);
    localStorage.setItem(READ_CURSOR_KEY, String(maxId));
  }

  const subscribedItems = items.filter((n) => matchesPrefs(n, prefs));

  const unreadCount = subscribedItems.filter((n) => n.id > readCursor).length;

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={t("notifications.title")}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="pd-btn relative grid h-9 w-9 place-items-center rounded-md border"
        style={{
          background: "var(--surface)",
          borderColor: open ? "var(--primary)" : "var(--border)",
          color: open ? "var(--primary-ink)" : "var(--text-2)",
        }}
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span
            className="mono absolute -top-1 -right-1 grid min-h-[18px] min-w-[18px] place-items-center rounded-full px-1 text-[10px] font-bold text-white"
            style={{ background: "var(--primary)" }}
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={t("notifications.recordsTitle")}
          className="pd-enter absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border shadow-2xl sm:w-96"
          style={{
            background: "var(--surface)",
            borderColor: "var(--border-strong)",
            boxShadow: "0 18px 40px -10px rgba(0, 0, 0, 0.45)",
          }}
        >
          <div
            className="flex items-center justify-between border-b px-4 py-3"
            style={{ borderColor: "var(--border)" }}
          >
            <div className="flex items-center gap-2">
              <strong className="text-[13.5px]">{t("notifications.title")}</strong>
              {unreadCount > 0 && (
                <span
                  className="mono rounded-full px-2 py-0.5 text-[11px] font-semibold"
                  style={{
                    background: "var(--primary-soft)",
                    color: "var(--primary-ink)",
                  }}
                >
                  {unreadCount}
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="inline-flex items-center gap-1 text-[12px] font-medium hover:underline"
                style={{ color: "var(--primary-ink)" }}
              >
                <CheckCheck className="h-3.5 w-3.5" />
                {t("notifications.markAllRead")}
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto">
            {items.length === 0 ? (
              <div
                className="px-4 py-8 text-center text-[12.5px]"
                style={{ color: "var(--text-3)" }}
              >
                {t("notifications.empty")}
              </div>
            ) : (
              items.slice(0, 8).map((item) => {
                const isUnread = item.id > readCursor;
                const st = badgeStyle(item.status);
                return (
                  <Link
                    key={item.id}
                    href={`/detail?projectId=${item.projectId}&pipelineId=${item.pipelineId}`}
                    onClick={() => setOpen(false)}
                    className="pd-row flex flex-col gap-1 border-b px-4 py-3 last:border-b-0"
                    style={{ borderColor: "var(--border)" }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {isUnread && (
                          <span
                            className="inline-block h-2 w-2 shrink-0 rounded-full"
                            style={{ background: "var(--primary)" }}
                          />
                        )}
                        <strong className="mono text-[13px]">{item.projectName}</strong>
                      </div>
                      <span
                        className="rounded-full border px-2 py-0.5 text-[11px] font-medium"
                        style={{ background: st.bg, borderColor: st.bd, color: st.ink }}
                      >
                        {t(`status.${item.status}`)}
                      </span>
                    </div>
                    <div className="mono text-[11.5px]" style={{ color: "var(--text-3)" }}>
                      #{item.pipelineId} · {item.ref} · {formatDateTime(item.observedAt)}
                    </div>
                  </Link>
                );
              })
            )}
          </div>

          <div
            className="border-t px-4 py-2.5 text-center"
            style={{ background: "var(--bg-subtle)", borderColor: "var(--border)" }}
          >
            <Link
              href="/notifications"
              onClick={() => setOpen(false)}
              className="text-[12.5px] font-medium hover:underline"
              style={{ color: "var(--primary-ink)" }}
            >
              {t("notifications.viewAll")} →
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
