"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { ArrowLeft, ArrowRight, Eye, EyeOff, Layers } from "lucide-react";
import { Surface, ThemeButton, IconButton, useEnglish, Button } from "@/components/admin-ui";
import { loginAction } from "./actions";

async function signIn(previous: { error?: string }, data: FormData) {
  try {
    return await loginAction(previous, data);
  } catch (error) {
    unstable_rethrow(error);
    return { error: "unavailable" };
  }
}

export function LoginForm({ next }: { next: string }) {
  const en = useEnglish();
  const [show, set] = useState(false);
  const [state, action, pending] = useActionState<{ error?: string }, FormData>(signIn, {});
  const [username, change] = useState("admin");
  const [missingName, requireName] = useState(false);
  const [missingPassword, requirePassword] = useState(false);
  const [reported, report] = useState(false);
  const account = useRef<HTMLInputElement>(null);
  const password = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!state.error) return;
    set(false);
    report(true);
    password.current?.focus();
  }, [state]);

  return (
    <Surface>
      <main className="mz-app solo">
        <section className="signin glass">
          <div className="brand big">
            <Layers />
            <strong>MingZhe</strong>
            <ThemeButton />
          </div>
          <h1>{en ? "Admin sign in" : "管理台登录"}</h1>
          <form action={action} className="form" noValidate aria-busy={pending}
            onChange={() => report(false)}
            onSubmit={event => {
              if (pending) { event.preventDefault(); return; }
              const nameEmpty = !account.current?.value.trim();
              const passwordEmpty = !password.current?.value;
              requireName(nameEmpty);
              requirePassword(passwordEmpty);
              report(false);
              if (nameEmpty || passwordEmpty) {
                event.preventDefault();
                (nameEmpty ? account : password).current?.focus();
              }
            }}>
            <input type="hidden" name="next" value={next} />
            <label className="field">
              {en ? "Account" : "账号"}
              <input
                name="username"
                id="admin-username"
                ref={account}
                autoComplete="username"
                value={username}
                readOnly={pending}
                aria-invalid={missingName}
                aria-describedby={missingName ? "account-issue" : undefined}
                onChange={event => {
                  change(event.target.value);
                  if (missingName) requireName(!event.target.value.trim());
                }}
                onBlur={event => requireName(!event.target.value.trim())}
                required
              />
              {missingName && <small role="alert" id="account-issue">{en ? "Enter your account." : "请输入账号。"}</small>}
            </label>
            <label className="field">
              {en ? "Password" : "密码"}
              <span className="password">
                <input
                  id="admin-password"
                  name="password"
                  ref={password}
                  type={show ? "text" : "password"}
                  autoComplete="current-password"
                  readOnly={pending}
                  aria-invalid={missingPassword}
                  aria-describedby={missingPassword ? "password-issue" : undefined}
                  onChange={event => { if (missingPassword) requirePassword(!event.target.value); }}
                  onBlur={event => {
                    if (!pending && !reported && event.relatedTarget !== event.target.nextElementSibling) {
                      requirePassword(!event.target.value);
                    }
                  }}
                  required
                />
                <IconButton
                  label={show ? (en ? "Hide password" : "隐藏密码") : en ? "Show password" : "显示密码"}
                  disabled={pending}
                  onClick={() => set(!show)}
                >
                  {show ? <EyeOff /> : <Eye />}
                </IconButton>
              </span>
              {missingPassword && <small role="alert" id="password-issue">{en ? "Enter your password." : "请输入密码。"}</small>}
            </label>
            {reported && state.error && <p role="alert">{state.error === "unavailable"
              ? en ? "Could not sign in. Check your connection and try again." : "暂时无法登录，请检查网络后重试。"
              : en ? "Incorrect username or password." : state.error}</p>}
            <Button type="submit" className="major" isDisabled={pending}>
              <ArrowRight />
              {pending ? (en ? "Signing in…" : "正在登录…") : en ? "Sign in" : "进入管理台"}
            </Button>
          </form>
          <Link className="back-blog" href="/"><ArrowLeft />{en ? "Back to blog" : "返回博客"}</Link>
        </section>
      </main>
    </Surface>
  );
}
