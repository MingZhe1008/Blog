import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

// Only a local disposable file:// upstream is allowed, regardless of user Git settings.
test("commit helper fails closed and never stages another session's files", t => {
  const root = mkdtempSync(path.join(os.tmpdir(), "blog-commit-"));
  const local = path.join(root, "local"), remote = path.join(root, "upstream.git");
  mkdirSync(path.join(local, "scripts"), { recursive: true });
  t.after(() => {
    assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
    rmSync(root, { recursive: true, force: true });
  });
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")));
  Object.assign(env, { GIT_CONFIG_GLOBAL: path.join(root, "empty-config"), GIT_CONFIG_NOSYSTEM: "1",
    GIT_ALLOW_PROTOCOL: "file", GIT_TERMINAL_PROMPT: "0", LC_ALL: "C" });
  function run(program, args) {
    const result = spawnSync(program, args, { cwd: local, encoding: "utf8", env, timeout: 20000, windowsHide: true });
    if (result.error) throw result.error;
    return result;
  }
  function git(...args) {
    const result = run("git", args);
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  }
  const bash = process.platform === "win32"
    ? path.resolve(git("--exec-path"), "../../../bin/bash.exe") : "bash";
  const script = "scripts/git-commit.sh";
  copyFileSync(new URL("../" + script, import.meta.url), path.join(local, script));
  function helper(ok, ...args) {
    const result = run(bash, [script, ...args]);
    assert.equal(result.status === 0, ok, result.stdout + result.stderr);
    if (!ok) assert.doesNotMatch(result.stdout, /已推送|完成/);
    return result.stdout;
  }
  const write = (name, data) => writeFileSync(path.join(local, name), data + "\n", { mode: 0o755 });
  const heading = "fix: isolated test", file = "one file.txt";
  const args = [heading, "--", file];
  git("init", "-q", "-b", "main");
  git("config", "user.name", "Local Test");
  git("config", "user.email", "test@example.invalid");
  git("config", "core.autocrlf", "false");
  git("init", "--bare", "-q", remote);
  git("remote", "add", "origin", remote);
  write(file, "before");
  write("other.txt", "before");
  git("add", "--", file, "other.txt");
  git("commit", "-qm", "seed");
  git("push", "-qu", "origin", "main");
  const head = () => git("rev-parse", "HEAD");
  const upstream = () => git("--git-dir=" + remote, "rev-parse", "refs/heads/main");
  const initial = head();
  write(file, "my work");
  write("other.txt", "another session");
  helper(false, heading);
  helper(false, ...args);
  assert.equal(git("diff", "--cached", "--name-only"), "");
  git("add", "--", file, "other.txt");
  helper(false, ...args);
  assert.equal(git("diff", "--cached", "--name-only").split("\n").length, 2);
  git("restore", "--staged", "--", "other.txt");
  write(file, "partly staged");
  helper(false, ...args);
  write(file, "my work");
  helper(false, heading, "--", "*");
  assert.equal(head(), initial);
  write(".git/hooks/pre-commit", "#!/bin/sh\nexit 1");
  helper(false, ...args);
  assert.equal(head(), initial);
  write(".git/hooks/pre-commit", "#!/bin/sh\nexit 0");
  // Simulate an edit while the script is waiting for the upstream check.
  const race = run(bash, ["-c", [
    'git() { if [[ "$1" == ls-remote ]]; then echo changed > "one file.txt"; fi; command git "$@"; }',
    'source scripts/git-commit.sh "$@"',
  ].join("\n"), "fixture", "--push", ...args]);
  assert.notEqual(race.status, 0);
  assert.equal(head(), initial);
  assert.equal(upstream(), initial);
  assert.equal(readFileSync(path.join(local, file), "utf8").trim(), "changed");
  assert.equal(git("show", ":" + file), "my work");
  write(file, "my work");
  assert.match(helper(true, "--push", ...args), /已推送/);
  assert.equal(head(), upstream());
  assert.equal(git("show", "HEAD:other.txt"), "before");
  assert.equal(readFileSync(path.join(local, "other.txt"), "utf8"), "another session\n");
  const pushed = upstream();
  writeFileSync(path.join(remote, "hooks/pre-receive"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  write(file, "local after rejected push");
  git("add", "--", file);
  assert.match(helper(false, "--push", ...args), /已本地提交/);
  assert.equal(upstream(), pushed);
  assert.notEqual(head(), pushed);
  write(file, "staged again");
  git("add", "--", file);
  const before = head();
  helper(false, "--push", ...args);
  assert.equal(head(), before);
  assert.doesNotMatch(helper(true, ...args), /已推送/);
  assert.notEqual(head(), before);
  assert.equal(upstream(), pushed);
  write(".env.local", "fixture");
  git("add", "--", ".env.local");
  helper(false, heading, "--", ".env.local");
  assert.equal(git("diff", "--cached", "--name-only"), ".env.local");
});
