"use client";
import { useActionState, useState } from "react";
import { ArrowRight, Eye, EyeOff, Layers } from "lucide-react";
import { Surface, ThemeButton, IconButton, useEnglish, Button } from "@/components/admin-ui";
import { loginAction } from "./actions";
export function LoginForm({ next }: { next: string }) {
  const en = useEnglish(),
    [show, set] = useState(false);
  const [state, action, pending] = useActionState(loginAction, { error: undefined as string | undefined });
  const [username, change] = useState("admin");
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
          <form action={action} className="form">
            <input type="hidden" name="next" value={next} />
            <label className="field">
              {en ? "Account" : "账号"}
              <input
                name="username"
                id="admin-username"
                autoComplete="username"
                value={username}
                onChange={(e) => change(e.target.value)}
                required
              />
            </label>
            <label className="field">
              {en ? "Password" : "密码"}
              <span className="password">
                <input
                  id="admin-password"
                  name="password"
                  type={show ? "text" : "password"}
                  autoComplete="current-password"
                  required
                />
                <IconButton
                  label={show ? (en ? "Hide password" : "隐藏密码") : en ? "Show password" : "显示密码"}
                  onClick={() => set(!show)}
                >
                  {show ? <EyeOff /> : <Eye />}
                </IconButton>
              </span>
            </label>
            {state.error && <p role="alert">{en ? "Incorrect username or password." : state.error}</p>}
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
