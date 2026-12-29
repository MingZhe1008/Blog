const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

test("application dialogs do not call browser alert, prompt or confirm", () => {
  const calls = [];
  const native = new Set(["alert", "confirm", "prompt"]);
  const globals = new Set(["window", "globalThis", "self"]);
  function isNative(callee) {
    if (ts.isIdentifier(callee)) return native.has(callee.text);
    if (ts.isParenthesizedExpression(callee)) return isNative(callee.expression);
    if (!ts.isPropertyAccessExpression(callee) && !ts.isElementAccessExpression(callee)) return false;
    const target = callee.expression;
    if (!ts.isIdentifier(target) || !globals.has(target.text)) return false;
    return native.has((callee.name ?? callee.argumentExpression).text);
  }

  // Parse the source so strings, documentation and inline ARIA alerts aren't flagged.
  for (const name of fs.readdirSync("src", { recursive: true })) {
    if (!/\.[cm]?[jt]sx?$/.test(name)) continue;
    const file = path.join("src", name);
    const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest);
    function visit(node) {
      if (ts.isCallExpression(node) && isNative(node.expression)) {
        const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
        calls.push(file + ":" + (line + 1));
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  assert.deepEqual(calls, []);
});
