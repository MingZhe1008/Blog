"use client";
import { useActionState, useState } from "react";
import { ArrowRight, Eye, EyeOff, Layers } from "lucide-react";
import { Surface, ThemeButton, IconButton, useEnglish, Button } from "@/components/admin-ui";
import { loginAction } from "./actions";
export function LoginForm({ next }: { next: string }) {
  const en = useEnglish(),
    [show, set] = useState(false);
  const [state, action, pending] = useActionState(loginAction, { error: undefined as string | undefined });
  const [username, change] = useState("");
  const [missing, setMissing] = useState({ username: false, password: false });
  const [edited, markEdited] = useState(false);
  function check(input: HTMLInputElement) {
    const { name, value } = input;
    setMissing((current) => ({ ...current, [name]: !value.trim() }));
  }
  return (
    <Surface>
      <main className="mz-app solo">
        <section className="signin glass">
          <div className="brand big">
            <Layers />
            <strong>MingZhe</strong>
            <ThemeButton />
          </div>
          <div>
            <h1>{en ? "Admin sign in" : "管理台登录"}</h1>
            <p className="sub">{en ? "Sign in to manage your content." : "验证身份后进入内容管理。"}</p>
          </div>
          <form
            action={action}
            noValidate
            className="form"
            onChange={() => markEdited(true)}
            onSubmit={(event) => {
              const fields = event.currentTarget.elements;
              const account = fields.namedItem("username") as HTMLInputElement;
              const password = fields.namedItem("password") as HTMLInputElement;
              const empty = { username: !account.value.trim(), password: !password.value.trim() };
              setMissing(empty);
              if (empty.username || empty.password) {
                event.preventDefault();
                (empty.username ? account : password).focus();
                return;
              }
              markEdited(false);
            }}
          >
            <input type="hidden" name="next" value={next} />
            <label className="field">
              {en ? "Account" : "账号"}
              <input
                name="username"
                id="admin-username"
                autoComplete="username"
                value={username}
                onChange={(e) => {
                  change(e.target.value);
                  if (missing.username) check(e.target);
                }}
                onBlur={(e) => check(e.target)}
                aria-invalid={missing.username || undefined}
                aria-describedby={missing.username ? "account-error" : undefined}
                required
              />
              {missing.username && (
                <span className="field-error" id="account-error" role="alert">{en ? "Enter your account." : "请输入账号。"}</span>
              )}
            </label>
            <label className="field">
              {en ? "Password" : "密码"}
              <span className="password">
                <input
                  id="admin-password"
                  name="password"
                  type={show ? "text" : "password"}
                  autoComplete="current-password"
                  onChange={(e) => { if (missing.password) check(e.target); }}
                  onBlur={(e) => check(e.target)}
                  aria-invalid={missing.password || undefined}
                  aria-describedby={missing.password ? "password-error" : undefined}
                  required
                />
                <IconButton
                  label={show ? (en ? "Hide password" : "隐藏密码") : en ? "Show password" : "显示密码"}
                  onClick={() => set(!show)}
                >
                  {show ? <EyeOff /> : <Eye />}
                </IconButton>
              </span>
              {missing.password && (
                <span className="field-error" id="password-error" role="alert">{en ? "Enter your password." : "请输入密码。"}</span>
              )}
            </label>
            {state.error && !pending && !edited && !missing.username && !missing.password && (
              <p role="alert">{en ? "Incorrect username or password." : state.error}</p>
            )}
            <Button type="submit" className="major" isDisabled={pending}>
              <ArrowRight />
              {pending ? (en ? "Signing in…" : "登录中…") : en ? "Sign in" : "进入管理台"}
            </Button>
          </form>
        </section>
      </main>
    </Surface>
  );
}
