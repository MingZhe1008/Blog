import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { uploadExtension } from "../src/lib/upload-format.ts";

test("upload keeps supported image formats and rejects a wrong label or unreadable header", async () => {
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12"><circle cx="5" cy="5" r="4"/></svg>');
  assert.equal(await uploadExtension("image/svg+xml", svg), ".svg");
  for (const format of ["jpeg", "png", "gif", "webp"]) {
    const data = await sharp(svg).toFormat(format).toBuffer();
    assert.equal(await uploadExtension("image/" + format, data), format === "jpeg" ? ".jpg" : "." + format);
    assert.equal(await uploadExtension("image/" + format, Buffer.from("broken")), undefined);
    assert.equal(await uploadExtension("image/svg+xml", data), undefined);
  }
  assert.equal(await uploadExtension("image/png", svg), undefined);
  assert.equal(await uploadExtension("image/svg+xml", Buffer.alloc(0)), undefined);
  assert.equal(await uploadExtension("text/plain", svg), undefined);
});
