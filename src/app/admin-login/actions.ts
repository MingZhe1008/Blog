"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_COOKIE, adminSessionToken, validAdminCredentials } from "@/lib/admin-auth";
import { BASE_PATH, adminReturnPath, appPath } from "@/lib/site-paths";
export async function loginAction(_: { error?: string }, formData: FormData) {
  const invalid = { error: "账号或密码错误" };
  if (!(formData instanceof FormData)) return invalid;
  const username = formData.get("username");
  const password = formData.get("password");
  if (!validAdminCredentials(username, password)) return invalid;
  const token = adminSessionToken();
  if (!token) return invalid;
  const requested = String(formData.get("next") ?? "/admin");
  const next = adminReturnPath(requested);
  (await cookies()).set(ADMIN_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: BASE_PATH,
    maxAge: 60 * 60 * 12,
  });
  // Server Action redirects add Next's configured basePath themselves.
  redirect(appPath(next));
}

export async function logoutAction() {
  (await cookies()).set(ADMIN_COOKIE, "", {
    path: BASE_PATH,
    maxAge: 0,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
  redirect("/admin-login");
}
