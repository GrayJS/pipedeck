import { useEffect, useState } from "react";

const refreshListeners = new Set<() => void>();

export function subscribeRefresh(cb: () => void): () => void {
  refreshListeners.add(cb);
  return () => {
    refreshListeners.delete(cb);
  };
}

export function triggerAppRefresh() {
  for (const cb of refreshListeners) cb();
}

export function parseHashRoute(): { pathname: string; search: string } {
  const raw = window.location.hash.replace(/^#/, "") || "/";
  const normalized = raw.startsWith("/") ? raw : `/${raw}`;
  const qIdx = normalized.indexOf("?");
  if (qIdx === -1) return { pathname: normalized, search: "" };
  return { pathname: normalized.slice(0, qIdx) || "/", search: normalized.slice(qIdx) };
}

export function navigateHash(href: string) {
  const target = href.startsWith("/") ? href : `/${href}`;
  window.location.hash = `#${target}`;
  window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
}

export function useHashLocation() {
  const [loc, setLoc] = useState(parseHashRoute);

  useEffect(() => {
    const onHash = () => setLoc(parseHashRoute());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  return loc;
}

export function usePathname(): string {
  return useHashLocation().pathname;
}

export function useRouter() {
  return {
    push: (href: string) => navigateHash(href),
    replace: (href: string) => navigateHash(href),
    refresh: () => triggerAppRefresh(),
    back: () => window.history.back(),
    forward: () => window.history.forward(),
    prefetch: () => Promise.resolve(),
  };
}
