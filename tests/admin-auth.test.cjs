const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

test("admin auth uses an in-page login and secure session cookie", () => {
  const middleware = fs.readFileSync("src/middleware.ts", "utf8");
  const form = fs.readFileSync("src/app/admin-login/login-form.tsx", "utf8");
  const action = fs.readFileSync("src/app/admin-login/actions.ts", "utf8");
  assert.doesNotMatch(middleware, /WWW-Authenticate/);
  assert.match(middleware, /\/admin-login/);
  assert.match(middleware, /validAdminSession\(request.cookies.get\(ADMIN_COOKIE\)/);
  assert.match(middleware, /runtime: "nodejs"/);
  const page = fs.readFileSync("src/app/admin-login/page.tsx", "utf8");
  assert.doesNotMatch(page + form, /ADMIN_PASSWORD|developmentPassword|requestSubmit/);
  assert.match(form, /autoComplete="current-password"/);
  assert.match(form, /isDisabled=\{pending\}/);
  assert.match(action, /verifyAdminLogin\(username, password\)/);
  assert.match(action, /maxAge:\s*0/);
  assert.match(action, /httpOnly:\s*true/);
  assert.match(action, /sameSite:\s*"lax"/);
  assert.match(action, /adminReturnPath\(requested\)/);
  assert.match(action, /path:\s*BASE_PATH/);
});
