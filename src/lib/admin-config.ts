// Shared by the edge middleware and the server. Read at request time so
// builds without production credentials do not bind any login settings.
let warned = false;

export function adminConfig() {
  const username = process.env.ADMIN_USERNAME;
  const password = process.env.ADMIN_PASSWORD;
  if (!username?.trim() || !password?.trim()) {
    if (!warned) console.warn("管理登录已停用，请检查 ADMIN_USERNAME 和 ADMIN_PASSWORD 配置。");
    warned = true;
    return null;
  }
  warned = false;
  return { username, password };
}
