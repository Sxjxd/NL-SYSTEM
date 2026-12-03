import { NextRequest, NextResponse } from "next/server";
import { authenticate, createSession } from "@/lib/auth";
import {
  checkLoginRateLimit,
  clearLoginFailures,
  getClientIp,
  recordLoginFailure,
} from "@/lib/login-rate-limit";
import { safeRedirectPath } from "@/lib/redirect";

function rateKeys(ip: string, username: string) {
  const user = username.trim().toLowerCase() || "*";
  return [`ip:${ip}`, `ip-user:${ip}:${user}`];
}

export async function POST(request: NextRequest) {
  const body = await request.formData();
  const username = (body.get("username") as string | null) ?? "";
  const password = (body.get("password") as string | null) ?? "";
  const from = (body.get("from") as string | null) ?? "/dashboard";
  const redirectTo = safeRedirectPath(from);
  const keys = rateKeys(getClientIp(request), username);

  let retryAfterSec = 0;
  for (const key of keys) {
    const limit = checkLoginRateLimit(key);
    if (!limit.ok) retryAfterSec = Math.max(retryAfterSec, limit.retryAfterSec ?? 0);
  }
  if (retryAfterSec > 0) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?error=rate&from=${encodeURIComponent(redirectTo)}`;
    const response = NextResponse.redirect(url, { status: 303 });
    response.headers.set("Retry-After", String(retryAfterSec));
    return response;
  }

  const sessionUser = await authenticate(username, password);
  if (!sessionUser) {
    for (const key of keys) recordLoginFailure(key);
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?error=1&from=${encodeURIComponent(redirectTo)}`;
    return NextResponse.redirect(url, { status: 303 });
  }

  for (const key of keys) clearLoginFailures(key);
  await createSession(sessionUser);

  const destination = new URL(redirectTo, request.url);
  const url = request.nextUrl.clone();
  url.pathname = destination.pathname;
  url.search = destination.search;
  return NextResponse.redirect(url, { status: 303 });
}
