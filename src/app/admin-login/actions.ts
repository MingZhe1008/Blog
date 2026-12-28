"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { verifyAdminLogin } from "@/lib/admin-auth";
import { ADMIN_COOKIE, createAdminSession, revokeAdminSession, SESSION_SECONDS } from "@/lib/admin-session-store";
import { BASE_PATH, adminReturnPath, appPath } from "@/lib/site-paths";
export async function loginAction(_: { error?: string }, formData: FormData) {
  const invalid = { error: "账号或密码错误" };
  if (!(formData instanceof FormData)) return invalid;
  const username = formData.get("username");
  const password = formData.get("password");
  if (!await verifyAdminLogin(username, password)) return invalid;
  const jar = await cookies();
  const token = createAdminSession();
  if (!token) return invalid;
  const requested = String(formData.get("next") ?? "/admin");
  const next = adminReturnPath(requested);
  revokeAdminSession(jar.get(ADMIN_COOKIE)?.value);
  jar.set(ADMIN_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: BASE_PATH,
    maxAge: SESSION_SECONDS,
  });
  // Server Action redirects add Next's configured basePath themselves.
  redirect(appPath(next));
}

export async function logoutAction() {
  const jar = await cookies();
  revokeAdminSession(jar.get(ADMIN_COOKIE)?.value);
  jar.set(ADMIN_COOKIE, "", {
    path: BASE_PATH,
    maxAge: 0,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
  redirect("/admin-login");
}
