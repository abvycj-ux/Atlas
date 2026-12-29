const { _electron } = require("playwright-core"),
  fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  { execFileSync } = require("node:child_process");
(async () => {
  const dir = path.resolve("test-output");
  fs.mkdirSync(dir, { recursive: true });
  const env = {
    ...process.env,
    ATLAS_TEST_DIR: fs.mkdtempSync(path.join(dir, "test-ui-")),
  };
  const launch = () =>
    _electron.launch({
      executablePath: process.env.ATLAS_EXE || require("electron"),
      args: process.env.ATLAS_EXE ? [] : ["."],
      env,
    });
  let app = await launch();
  try {
    const p = await app.firstWindow();
    p.on("pageerror", (e) => console.log(e));
    const click = (t) =>
      p.getByText(t, { exact: true }).first().click({ timeout: 5000 });
    await p.locator(".hero").waitFor();
    const handle = await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows()[0];
      w.setSize(1200, 810);
      return w.getNativeWindowHandle().readUInt32LE();
    });
    await p.waitForTimeout(1300);
    const overlay = await p.evaluate(() => {
      const o = navigator.windowControlsOverlay;
      return {
        shown: o?.visible,
        rect: o?.getTitlebarAreaRect().toJSON(),
        end: document.querySelector(".avatar").getBoundingClientRect().right,
      };
    });
    console.log(overlay);
    execFileSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-File",
        path.resolve("tests/window.ps1"),
        String(handle),
        path.join(dir, "window.png"),
      ],
      { windowsHide: true },
    );
    assert.ok(overlay.shown && overlay.end <= overlay.rect.width);
    await click("添加作品");
    await p.locator("dialog input[required]").fill("星际拓荒");
    await click("获取封面和简介");
    await p
      .getByText("封面 · 3DM游戏", { exact: true })
      .waitFor({ timeout: 40000 });
    const text = await p.locator(".blurb").inputValue();
    assert.ok(text.length > 30);
    await p.screenshot({ path: path.join(dir, "match.png") });
    await click("撤销匹配");
    assert.equal(await p.locator(".blurb").inputValue(), "");
    await click("换一个结果");
    await p.locator(".hits button").first().click();
    await p
      .getByText("封面 · 3DM游戏", { exact: true })
      .waitFor({ timeout: 40000 });
    await click("保存");
    await p.locator("dialog").waitFor({ state: "hidden" });
    await p.getByTitle("导航", { exact: true }).click();
    await click("批量导入");
    await p.locator(".bulk").fill("盗梦空间\n楚门的世界");
    await click("识别并预览");
    await p.locator(".batchTabs").waitFor({ timeout: 70000 });
    assert.equal(await p.locator(".batchSummary").count(), 2);
    await p.locator(".batchSummary summary").first().click();
    assert.equal(await p.locator(".batchSummary[open]").count(), 1);
    assert.equal(
      (await p.evaluate(() => window.atlas.read())).works.filter((w) => !w.demo)
        .length,
      1,
    );
    console.log(
      await p
        .locator(".rows")
        .innerText()
        .then((s) => s.replace(/.{20}.*/g, "…")),
    );
    await p.screenshot({ path: path.join(dir, "matched-batch.png") });
    assert.equal(await p.locator(".mini").count(), 2);
    await click("导入 2 项");
    await p.locator("dialog").waitFor({ state: "hidden" });
    await click("添加作品");
    await p.locator("dialog input[required]").fill("星际穿越");
    await p.locator(".fields label select").first().selectOption("影视");
    await p.locator(".blurb").fill("手写的介绍需要在批量补全馆藏时保持原样");
    await p.getByLabel("随手记", { exact: true }).fill("不能覆盖我的私人感受");
    await click("保存");
    await p.locator("dialog").waitFor({ state: "hidden" });
    await p.getByTitle("导航", { exact: true }).click();
    await click("全部馆藏");
    await click("补全缺失资料");
    await click("补全所选封面和简介");
    await p
      .locator(".bulkMatch button")
      .filter({ hasText: "补全所选" })
      .waitFor({ timeout: 65000 });
    await p.screenshot({ path: path.join(dir, "repair.png") });
    console.log(await p.locator("dialog footer").innerText());
    await click("保存更新 1 项");
    await p.locator("dialog").waitFor({ state: "hidden" });
    const record = await p.evaluate(async () =>
      (await window.atlas.read()).works.find(
        (w) => w.title === "星际穿越" && !w.demo,
      ),
    );
    assert.equal(record.note, "不能覆盖我的私人感受");
    assert.equal(record.summary, "手写的介绍需要在批量补全馆藏时保持原样");
    assert.ok(record.cover.startsWith("atlas-cover://local/"));
    await app.close();
    app = await launch();
    const q = await app.firstWindow();
    await q.locator(".poster").first().waitFor({ timeout: 5000 });
    const saved = await q.evaluate(async () =>
      (await window.atlas.read()).works
        .filter((w) => !w.demo)
        .map((w) => [
          w.title,
          w.cover.length,
          w.summary.length,
          w.summarySource,
        ]),
    );
    console.log(saved);
    assert.equal(saved.length, 4);
    assert.ok(saved.every(([, cover, summary]) => cover > 70 && summary > 15));
  } finally {
    await app.close();
  }
})();
