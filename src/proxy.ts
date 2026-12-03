import { NextRequest, NextResponse } from "next/server";
import { readSessionUsername } from "@/lib/session-token";

const PUBLIC_PATHS = ["/login", "/api/auth/login", "/api/auth/logout"];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (
    PUBLIC_PATHS.some((p) => pathname.startsWith(p)) ||
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon") ||
    pathname.startsWith("/api/v1")
  ) {
    return NextResponse.next();
  }

  // Local dev can run without a password. Production must not.
  if (!process.env.AUTH_PASSWORD) {
    if (process.env.NODE_ENV === "production") {
      return new NextResponse(
        "Sign-in is not configured. Set AUTH_PASSWORD and AUTH_SECRET before using this system.",
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.next();
  }

  const sessionCookie = request.cookies.get("nl_session")?.value;
  const user = sessionCookie ? await readSessionUsername(sessionCookie) : null;

  if (!user) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = `?from=${encodeURIComponent(pathname)}`;
    return NextResponse.redirect(loginUrl);
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-pathname", pathname);
  return NextResponse.next({ request: { headers: requestHeaders } });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
