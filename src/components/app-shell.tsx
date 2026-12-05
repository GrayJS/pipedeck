"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  BarChart3,
  Bell,
  Clock,
  GitBranch,
  Languages,
  LayoutGrid,
  Menu,
  Moon,
  Play,
  Settings,
  Sun,
  X,
} from "lucide-react";
import { PipeDeckLogo } from "@/components/pipedeck-logo";
import { NotificationPopover } from "@/components/notification-popover";

const THEME_COOKIE = "pipedeck-theme";

interface AppShellProps {
  children: React.ReactNode;
  instanceHost: string;
  demoMode: boolean;
  initialTheme: "dark" | "light";
  appVersion: string;
  operatorUsername?: string | null;
  oauthEnabled?: boolean;
}

export function AppShell({
  children,
  instanceHost,
  demoMode,
  initialTheme,
  appVersion,
  operatorUsername = null,
  oauthEnabled = false,
}: AppShellProps) {
  const t = useTranslations();
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [theme, setTheme] = useState<"dark" | "light">(initialTheme);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  function toggleTheme() {
    const next = theme === "light" ? "dark" : "light";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
  }

  async function toggleLocale() {
    const nextLocale = locale === "zh-CN" ? "en" : "zh-CN";
    await fetch("/api/v1/locale", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ locale: nextLocale }),
    });
    startTransition(() => {
      router.refresh();
    });
  }

  const monitoringNav = [
    { href: "/", label: t("nav.overview"), icon: LayoutGrid },
    { href: "/history", label: t("nav.history"), icon: Clock },
    { href: "/detail", label: t("nav.detail"), icon: GitBranch },
    { href: "/metrics", label: t("nav.metrics"), icon: BarChart3 },
  ];

  const systemNav = [
    { href: "/operations", label: t("nav.operations"), icon: Play },
    { href: "/notifications", label: t("nav.notifications"), icon: Bell },
    { href: "/monitoring", label: t("nav.monitoring"), icon: Settings },
  ];

  const allNav = [
    ...monitoringNav.map((item) => ({ ...item, group: t("nav.monitoringGroup") })),
    ...systemNav.map((item) => ({ ...item, group: t("nav.systemGroup") })),
  ];
  const activeNav = allNav.find((item) => item.href === pathname) ?? allNav[0];

  function renderSidebarContent(onNavigate?: () => void) {
    return (
      <>
        <div className="flex items-center justify-between px-2 py-1">
          <Link
            href="/"
            onClick={onNavigate}
            className="flex items-center gap-2.5 font-bold tracking-tight"
          >
            <PipeDeckLogo size={28} />
            <span className="text-[14.5px]">{t("app.name")}</span>
          </Link>
          <div className="flex items-center gap-1.5">
            {demoMode && (
              <span
                className="rounded-full px-2 py-0.5 text-[11px] font-medium"
                style={{
                  background: "var(--primary-soft)",
                  color: "var(--primary-ink)",
                  border: "1px solid var(--primary-bd)",
                }}
              >
                {t("app.demoBadge")}
              </span>
            )}
            {onNavigate && (
              <button
                type="button"
                onClick={onNavigate}
                aria-label="Close navigation"
                className="grid h-8 w-8 place-items-center rounded-md md:hidden"
                style={{ color: "var(--text-2)" }}
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        <nav className="flex flex-col gap-1" aria-label="Main navigation">
          <div
            className="px-2.5 pt-2 pb-1 text-[11px] font-semibold tracking-wider uppercase"
            style={{ color: "var(--text-3)" }}
          >
            {t("nav.monitoringGroup")}
          </div>
          {monitoringNav.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                className={`flex min-h-[36px] items-center gap-2.5 rounded-md border-l-2 px-2.5 text-[13px] transition-colors ${active ? "" : "pd-nav-link"}`}
                style={{
                  background: active ? "var(--nav-active-bg)" : "transparent",
                  borderLeftColor: active ? "var(--nav-active-bar)" : "transparent",
                  color: active ? "var(--nav-active-ink)" : "var(--text-2)",
                  fontWeight: active ? 600 : 400,
                }}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}

          <div
            className="mt-2 px-2.5 pt-2 pb-1 text-[11px] font-semibold tracking-wider uppercase"
            style={{ color: "var(--text-3)" }}
          >
            {t("nav.systemGroup")}
          </div>
          {systemNav.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                className={`flex min-h-[36px] items-center gap-2.5 rounded-md border-l-2 px-2.5 text-[13px] transition-colors ${active ? "" : "pd-nav-link"}`}
                style={{
                  background: active ? "var(--nav-active-bg)" : "transparent",
                  borderLeftColor: active ? "var(--nav-active-bar)" : "transparent",
                  color: active ? "var(--nav-active-ink)" : "var(--text-2)",
                  fontWeight: active ? 600 : 400,
                }}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto border-t pt-3" style={{ borderColor: "var(--border)" }}>
          <div
            className="rounded-lg border p-2.5"
            style={{ background: "var(--surface)", borderColor: "var(--border)" }}
          >
            <div className="flex items-center justify-between text-[11.5px]">
              <span style={{ color: "var(--text-3)" }}>{t("nav.instanceLabel")}</span>
              <span
                className="inline-flex items-center gap-2 font-medium"
                style={{ color: "var(--ok-ink)" }}
              >
                <span className="pd-ping-dot" style={{ color: "var(--ok)" }} />
                {t("nav.webhookHealthy")}
              </span>
            </div>
            <div className="mono mt-1 truncate text-[12.5px] font-semibold">{instanceHost}</div>
          </div>
          <div
            className="mt-2.5 flex items-center justify-between px-1 text-[11.5px]"
            style={{ color: "var(--text-3)" }}
          >
            <span>{t("app.name")}</span>
            <span
              className="mono rounded px-1.5 py-0.5 text-[11px] font-medium"
              style={{
                background: "var(--surface)",
                border: "1px solid var(--border)",
                color: "var(--text-2)",
              }}
            >
              {appVersion}
            </span>
          </div>
        </div>
      </>
    );
  }

  return (
    <div className="grid min-h-screen grid-cols-1 md:grid-cols-[232px_minmax(0,1fr)]">
      {/* Desktop Sidebar */}
      <aside
        className="hidden flex-col gap-4 border-r px-3 py-4 md:flex"
        style={{ background: "var(--bg-subtle)", borderColor: "var(--border)" }}
      >
        {renderSidebarContent()}
      </aside>

      {/* Mobile Slide-over Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/55 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside
            className="pd-enter relative z-10 flex h-full w-64 max-w-[82vw] flex-col gap-4 border-r px-3 py-4 shadow-2xl"
            style={{ background: "var(--bg-subtle)", borderColor: "var(--border)" }}
          >
            {renderSidebarContent(() => setMobileNavOpen(false))}
          </aside>
        </div>
      )}

      <div
        className="flex min-w-0 flex-col"
        style={{ backgroundImage: "var(--ambient-glow)", backgroundRepeat: "no-repeat" }}
      >
        <header
          className="sticky top-0 z-20 flex min-h-[56px] items-center justify-between gap-2 border-b px-4 py-2 backdrop-blur-md lg:px-8"
          style={{ background: "var(--topbar-bg)", borderColor: "var(--border)" }}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation"
              className="pd-btn grid h-10 w-10 shrink-0 place-items-center rounded-md border md:hidden"
              style={{
                background: "var(--surface)",
                borderColor: "var(--border)",
                color: "var(--text)",
              }}
            >
              <Menu className="h-4 w-4" />
            </button>
            <Link href="/" className="flex items-center gap-2 font-bold md:hidden">
              <PipeDeckLogo size={24} />
              <span className="text-[14px]">{t("app.name")}</span>
            </Link>
            <div className="hidden min-w-0 items-center gap-2 text-[12.5px] md:flex">
              <span style={{ color: "var(--text-3)" }}>{activeNav.group}</span>
              <span style={{ color: "var(--border-strong)" }}>/</span>
              <span className="truncate font-semibold" style={{ color: "var(--text)" }}>
                {activeNav.label}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {oauthEnabled &&
              (operatorUsername ? (
                <div
                  className="hidden h-9 items-center gap-2 rounded-md border px-2.5 text-[12px] sm:inline-flex"
                  style={{
                    background: "var(--surface)",
                    borderColor: "var(--border)",
                    color: "var(--text-2)",
                  }}
                >
                  <span className="mono font-medium" style={{ color: "var(--text)" }}>
                    @{operatorUsername}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await fetch("/api/v1/auth/gitlab/logout", { method: "POST" });
                      router.refresh();
                    }}
                    className="text-[11.5px] hover:underline"
                    style={{ color: "var(--text-3)" }}
                  >
                    {locale === "zh-CN" ? "退出" : "Sign out"}
                  </button>
                </div>
              ) : (
                <a
                  href="/api/v1/auth/gitlab/login"
                  className="pd-btn hidden h-9 items-center rounded-md border px-3 text-[12.5px] font-medium sm:inline-flex"
                  style={{
                    background: "var(--primary-soft)",
                    borderColor: "var(--primary-bd)",
                    color: "var(--primary-ink)",
                  }}
                >
                  {locale === "zh-CN" ? "GitLab 登录" : "Sign in"}
                </a>
              ))}
            <NotificationPopover />
            <button
              type="button"
              onClick={toggleLocale}
              disabled={isPending}
              aria-label={t("toolbar.switchLanguage")}
              className="pd-btn inline-flex h-9 items-center gap-1.5 rounded-md border px-2.5 text-[12.5px] font-medium"
              style={{
                background: "var(--surface)",
                borderColor: "var(--border)",
                color: "var(--text-2)",
              }}
            >
              <Languages className="h-3.5 w-3.5" />
              <span className="mono">{locale === "zh-CN" ? "EN" : "中"}</span>
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                theme === "light" ? t("toolbar.switchToDark") : t("toolbar.switchToLight")
              }
              title={theme === "light" ? t("toolbar.switchToDark") : t("toolbar.switchToLight")}
              className="pd-btn grid h-9 w-9 place-items-center rounded-md border"
              style={{
                background: "var(--surface)",
                borderColor: "var(--border)",
                color: "var(--text-2)",
              }}
            >
              {theme === "light" ? (
                <Moon className="h-4 w-4 transition-transform duration-200 hover:-rotate-12" />
              ) : (
                <Sun className="h-4 w-4 transition-transform duration-200 hover:rotate-45" />
              )}
            </button>
          </div>
        </header>

        <main className="pd-enter w-full px-4 py-5 sm:px-5 lg:px-8 xl:px-10">{children}</main>
      </div>
    </div>
  );
}
