// Documentation screenshots always use a fresh demo library.
const { _electron } = require("playwright-core");
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
(async () => {
  fs.mkdirSync("test-output", { recursive: true });
  fs.mkdirSync("docs", { recursive: true });
  const app = await _electron.launch({
    args: ["."],
    env: {
      ...process.env,
      ATLAS_TEST_DIR: fs.mkdtempSync(path.resolve("test-output", "preview-")),
    },
  });
  try {
    const p = await app.firstWindow();
    await p.locator(".hero").waitFor();
    const demo = await p.evaluate(() => window.atlas.read());
    assert.ok(demo.works.length === 7 && demo.works.every((w) => w.demo));
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].setSize(1360, 868),
    );
    const snap = async (name) => {
      await p.waitForTimeout(500);
      await p.screenshot({
        type: "jpeg",
        quality: 91,
        scale: "css",
        path: "docs/" + name + ".jpg",
      });
    };
    await snap("home");
    await p.getByText("关系图谱", { exact: true }).first().click();
    await p.locator(".node").first().waitFor();
    await snap("graph");
  } finally {
    await app.close();
  }
})();
