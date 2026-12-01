import type { Metadata } from "next";
import { cookies } from "next/headers";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages } from "next-intl/server";
import { AppShell } from "@/components/app-shell";
import { getCurrentOperator, isGitLabOAuthConfigured } from "@/lib/auth/oauth";
import { getConfig } from "@/lib/config";
import packageJson from "../../package.json";
import "./globals.css";

export const metadata: Metadata = {
  title: "PipeDeck — Unified CI/CD Dashboard for GitLab",
  description: "Lightweight self-hosted CI/CD dashboard for GitLab Free and Self-Managed teams.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  const messages = await getMessages();
  const cookieStore = await cookies();
  const initialTheme: "dark" | "light" =
    cookieStore.get("pipedeck-theme")?.value === "light" ? "light" : "dark";
  const config = getConfig();
  const instanceHost = new URL(config.GITLAB_BASE_URL).host;
  const operator = await getCurrentOperator();
  const oauthEnabled = isGitLabOAuthConfigured();

  return (
    <html lang={locale} data-theme={initialTheme}>
      <body>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <AppShell
            instanceHost={instanceHost}
            demoMode={config.DEMO_MODE}
            initialTheme={initialTheme}
            appVersion={`v${packageJson.version}`}
            operatorUsername={operator.username}
            oauthEnabled={oauthEnabled}
          >
            {children}
          </AppShell>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
