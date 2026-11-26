import { cookies, headers } from "next/headers";
import { getRequestConfig } from "next-intl/server";

export const SUPPORTED_LOCALES = ["zh-CN", "en"] as const;
export type AppLocale = (typeof SUPPORTED_LOCALES)[number];
export const LOCALE_COOKIE_NAME = "pipedeck-locale";

function isSupportedLocale(value: string | undefined): value is AppLocale {
  return value === "zh-CN" || value === "en";
}

function resolveFromAcceptLanguage(headerValue: string | null): AppLocale | null {
  if (!headerValue) return null;
  const lower = headerValue.toLowerCase();
  const zhIndex = lower.indexOf("zh");
  const enIndex = lower.indexOf("en");
  if (zhIndex !== -1 && (enIndex === -1 || zhIndex < enIndex)) return "zh-CN";
  if (enIndex !== -1) return "en";
  return null;
}

export async function resolveRequestLocale(): Promise<AppLocale> {
  const cookieStore = await cookies();
  const cookieLocale = cookieStore.get(LOCALE_COOKIE_NAME)?.value;
  if (isSupportedLocale(cookieLocale)) return cookieLocale;

  const headerStore = await headers();
  const acceptLocale = resolveFromAcceptLanguage(headerStore.get("accept-language"));
  if (acceptLocale) return acceptLocale;

  const envDefault = process.env.DEFAULT_LOCALE;
  if (isSupportedLocale(envDefault)) return envDefault;

  return "zh-CN";
}

export default getRequestConfig(async () => {
  const locale = await resolveRequestLocale();
  const messages = (await import(`../../messages/${locale}.json`)).default;
  return { locale, messages };
});
