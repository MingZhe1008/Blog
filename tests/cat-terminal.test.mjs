import assert from "node:assert/strict";
import test from "node:test";
import { getFrame } from "../src/components/cat-terminal/scenes.ts";

test("each terminal loops independently with a fixed number of cats and at most five rows", () => {
  for (const [scene, period, cats] of [[0, 32, 1], [1, 19, 3], [2, 24, 1]]) {
    for (let t = 0; t < period; t += 0.25) {
      const frame = getFrame(scene, t, false, false);
      assert.deepEqual(getFrame(scene, t + period, false, false), frame);
      assert.equal(frame.states.length, cats);
      assert.ok(frame.rows.length <= 5);
      assert.equal(frame.rows[0].prefix, "›");
    }
  }
});

test("parallel agents finish in order and only report success once all three are done", () => {
  for (const [t, count] of [[5, 0], [7.5, 1], [12.5, 2], [15.5, 3]]) {
    const { states, rows } = getFrame(1, t, false, false);
    assert.equal(states.filter(state => state === "done").length, count);
    assert.equal(rows.at(-1).time, count + " / 3");
    assert.equal(rows.at(-1).tone === "pass", count === 3);
  }
});

test("the midnight clock, failed test and fix stay synchronized across languages", () => {
  for (const english of [false, true]) {
    const at = t => getFrame(2, t, false, english);
    assert.equal(at(8.8).late, false);
    assert.equal(at(8.9).late, true);
    assert.equal(at(8.9).rows.at(-1).tone, "err");
    assert.equal(at(17).rows.at(-1).text, "return h >= 18 || h < 6");
    assert.equal(at(21).rows.at(-1).tone, "pass");
    assert.equal(at(24).late, false);
  }
});

test("reduced motion completes typed text immediately without skipping the wait", () => {
  const at = t => getFrame(0, t, true, false).rows.at(-1);
  assert.equal(getFrame(0, 3.3, false, false).rows.at(-1).draft, true);
  assert.equal(at(3.3).draft, false);
  assert.equal(at(8).tone, "waiting");
  assert.equal(at(8).prefix, at(9.5).prefix);
  assert.equal(at(12).tone, "pass");
});
