const { _electron } = require("playwright-core"),
  assert = require("node:assert/strict"),
  path = require("node:path"),
  fs = require("node:fs");
(async () => {
  const exe = process.env.ATLAS_EXE;
  const app = await _electron.launch({
    executablePath: exe || require("electron"),
    args: exe ? [] : ["."],
    env: {
      ...process.env,
      ATLAS_TEST_DIR: fs.mkdtempSync(path.resolve("test-output", "steam-ui-")),
    },
  });
  try {
    const p = await app.firstWindow();
    p.setDefaultTimeout(40000);
    const click = (t) => p.getByText(t, { exact: true }).first().click();
    await click("添加作品");
    await p.locator("dialog input[required]").fill("怪物猎人：世界");
    await p.locator(".lookup select").selectOption("Steam");
    await click("获取封面和简介");
    await p.getByText("封面 · Steam", { exact: true }).waitFor();
    assert.equal(
      await p.locator("dialog input[required]").inputValue(),
      "怪物猎人：世界",
    );
    assert.ok((await p.locator(".blurb").inputValue()).length > 20);
    await p.screenshot({ path: "test-output/steam-world.png" });
    await p.locator('dialog [aria-label="关闭"]').click();
    await click("批量导入");
    await p.locator(".bulk").fill("怪物猎人世界\nMHW");
    await click("识别并预览");
    await p.locator(".batchTabs").waitFor({ timeout: 65000 });
    console.log(await p.locator(".rowName small").allTextContents());
    assert.equal(await p.locator(".mini").count(), 1);
    assert.equal(await p.locator(".batchSummary").count(), 1);
    await click("导入 1 项");
    await p.locator("dialog").waitFor({ state: "hidden" });
    const work = await p.evaluate(async () =>
      (await window.atlas.read()).works.find((w) => !w.demo),
    );
    console.log(
      work.title,
      work.alt,
      work.kind,
      work.year,
      work.summarySource,
      work.coverSource,
    );
    assert.equal(work.coverSource, "3DM游戏");
    assert.equal(work.summarySource, "3DM游戏");
    assert.equal(work.kind, "游戏");
    assert.equal(work.year, "2018");
    for (const q of [
      "怪物猎人：世界",
      "MHW",
      "monster hunter world",
      "世界 怪物",
    ]) {
      const field = p.locator(".search input");
      await field.fill(q);
      await field.press("Enter");
      await p.getByText("搜索结果").waitFor();
      await p.locator(".poster").first().waitFor();
      assert.equal(await p.locator(".poster").count(), 1);
    }
    const hits = await p.evaluate(
      async () => await window.atlas.lookup("怪猎世界", "Steam", "游戏"),
    );
    assert.equal(hits[0].steam, 582010);
    console.log("Steam search verified");
  } finally {
    await app.close();
  }
})();
