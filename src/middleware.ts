import { NextRequest, NextResponse } from "next/server";
import { sitePath } from "@/lib/site-paths";
import { ADMIN_COOKIE, validAdminSession } from "@/lib/admin-session-store";
import { SESSION_EXPIRED } from "@/lib/admin-session";
export async function middleware(request: NextRequest) {
  if (validAdminSession(request.cookies.get(ADMIN_COOKIE)?.value)) return NextResponse.next();
  // A redirect would repost the editor payload to the login page and lose the reason.
  if (request.method === "POST" && request.headers.has("next-action")) {
    return new NextResponse(SESSION_EXPIRED, {
      status: 401,
      headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" },
    });
  }
  const loginUrl = new URL(sitePath("/admin-login"), request.url);
  // Next's internal request URL can contain localhost behind a reverse proxy.
  // Nginx supplies the original public host and scheme for redirects.
  const publicHost = request.headers.get("x-forwarded-host") || request.headers.get("host");
  if (publicHost) {
    loginUrl.port = "";
    loginUrl.host = publicHost;
  }
  const publicProtocol = request.headers.get("x-forwarded-proto");
  if (publicProtocol === "https" || publicProtocol === "http") loginUrl.protocol = `${publicProtocol}:`;
  loginUrl.searchParams.set("next", sitePath(`${request.nextUrl.pathname}${request.nextUrl.search}`));
  return NextResponse.redirect(loginUrl);
}
export const config = { matcher: ["/admin/:path*"], runtime: "nodejs" };
