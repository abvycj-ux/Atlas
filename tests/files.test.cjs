const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { replaceFile, imageBytes } = require("../desktop/files.cjs");
test("failed replacement preserves existing export and cleans partial file", async () => {
  fs.mkdirSync("test-output", { recursive: true });
  const dir = fs.mkdtempSync(path.resolve("test-output", "export-"));
  const file = path.join(dir, "export.json");
  await replaceFile(file, "original");
  await assert.rejects(replaceFile(file, { invalid: true }));
  assert.equal(fs.readFileSync(file, "utf8"), "original");
  assert.deepEqual(fs.readdirSync(dir), ["export.json"]);
  await replaceFile(file, "replacement");
  assert.equal(fs.readFileSync(file, "utf8"), "replacement");
});
test("image byte limit also applies without Content-Length", async () => {
  const res = () =>
    new Response(Buffer.from("picture"), {
      headers: { "Content-Type": "image/jpeg" },
    });
  await assert.rejects(imageBytes(res(), 4));
  assert.equal((await imageBytes(res(), 7)).toString(), "picture");
  await assert.rejects(imageBytes(new Response("unavailable")));
});
