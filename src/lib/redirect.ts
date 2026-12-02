const FALLBACK = "/dashboard";

/**
 * In-app path only. Rejects protocol-relative URLs and anything that would
 * leave this host. Returns pathname plus query string.
 */
export function safeRedirectPath(from: string | null | undefined, fallback = FALLBACK) {
  if (!from) return fallback;
  const value = from.trim();
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) {
    return fallback;
  }
  if (value.includes("\\") || value.includes("://") || /[\u0000-\u001f]/.test(value)) {
    return fallback;
  }

  let parsed: URL;
  try {
    parsed = new URL(value, "https://nl.local");
  } catch {
    return fallback;
  }
  if (parsed.origin !== "https://nl.local") return fallback;
  if (parsed.pathname === "/login" || parsed.pathname.startsWith("/api/auth")) {
    return fallback;
  }
  return `${parsed.pathname}${parsed.search}`;
}
