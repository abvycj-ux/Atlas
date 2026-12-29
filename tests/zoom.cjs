const { _electron } = require("playwright-core"),
  path = require("node:path"),
  fs = require("node:fs"),
  assert = require("node:assert/strict");
(async () => {
  const dir = path.resolve("test-output");
  fs.mkdirSync(dir, { recursive: true });
  const app = await _electron.launch({
    executablePath: process.env.ATLAS_EXE || require("electron"),
    args: process.env.ATLAS_EXE ? [] : ["."],
    env: {
      ...process.env,
      ATLAS_TEST_DIR: fs.mkdtempSync(path.join(dir, "zoom-")),
    },
  });
  try {
    const p = await app.firstWindow();
    p.setDefaultTimeout(5000);
    p.on("pageerror", (e) => console.log(e));
    p.on("console", (m) => {
      if (m.type() === "error") console.log(m.text());
    });
    const click = (t) => p.getByText(t, { exact: true }).first().click();
    const end = () =>
      p.waitForFunction(() => !document.documentElement.dataset.zoom);
    await p.locator(".hero").waitFor();
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].setSize(1060, 730),
    );
    await p.addStyleTag({
      content: "html[data-zoom]{--travel: 1400ms!important}",
    });
    await p.waitForTimeout(600);
    const tile = p.locator(".poster").first();
    await tile.click();
    await p.waitForFunction(
      () => document.documentElement.dataset.zoom === "in",
    );
    await p.waitForTimeout(300);
    const layers = await p.evaluate(() =>
      document.getAnimations().map((a) => a.animationName),
    );
    console.log(layers);
    assert(layers.includes("atlas-open"));
    await p.screenshot({ path: path.join(dir, "zoom-mid.png") });
    await end();
    await p.screenshot({ path: path.join(dir, "zoom-detail.png") });
    await p.keyboard.press("Escape");
    await p.waitForFunction(
      () => document.documentElement.dataset.zoom === "out",
    );
    await end();
    await p.locator(".heroText").waitFor();
    await p.evaluate(async () => {
      const d = await window.atlas.read();
      const works = Array.from({ length: 130 }, (_, i) => ({
        ...d.works[i % 6],
        title: "案例 " + i,
        id: String(i),
        status: "已完成",
        added: 150 - i,
      }));
      await window.atlas.save({ works, version: 1, links: [] });
    });
    await p.reload();
    await click("全部馆藏");
    await p.locator(".heading select").first().selectOption("已完成");
    await p.locator(".poster").nth(70).scrollIntoViewIfNeeded();
    const scroll = () => p.locator("main").evaluate((el) => el.scrollTop);
    await p.waitForTimeout(400);
    const y = await scroll();
    await p.locator(".poster").nth(70).click();
    await p.locator(".detail").waitFor();
    await end();
    await p.getByTitle("后退", { exact: true }).click();
    await p.locator(".grid").waitFor();
    await end();
    console.log("restored scroll", y, await scroll());
    assert(Math.abs(y - (await scroll())) < 4);
    assert.equal(
      await p.locator(".heading select").first().inputValue(),
      "已完成",
    );
    await click("设置");
    await p.getByLabel("界面动效").uncheck();
    await click("首页");
    await p.locator(".poster").first().click();
    await p.locator(".detail").waitFor();
    assert.equal(
      await p.evaluate(() => document.documentElement.dataset.zoom),
      undefined,
    );
  } finally {
    await app.close();
  }
})();
