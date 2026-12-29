const { _electron } = require("playwright-core"),
  fs = require("fs"),
  path = require("path"),
  assert = require("node:assert/strict");
(async () => {
  const exe = process.env.ATLAS_EXE;
  fs.mkdirSync("test-output", { recursive: true });
  const app = await _electron.launch({
    executablePath: exe || require("electron"),
    args: exe ? [] : ["."],
    env: {
      ...process.env,
      ATLAS_TEST_DIR: fs.mkdtempSync(path.resolve("test-output", "cn-")),
    },
  });
  try {
    const p = await app.firstWindow();
    await app.evaluate(async ({ session }) => {
      const s = session.defaultSession;
      await s.setProxy({ mode: "direct" });
      globalThis.domains = new Set();
      s.webRequest.onBeforeRequest({ urls: ["https://*/*"] }, (d, cb) => {
        globalThis.domains.add(new URL(d.url).hostname);
        cb({});
      });
    });
    const samples = [
      ["怪物猎人：世界", "游戏"],
      ["星际拓荒", "游戏"],
      ["星际穿越", "影视"],
      ["葬送的芙莉莲", "动漫"],
      ["窄门", "书籍"],
      ["周杰伦的床边故事", "音乐"],
      ["MHW", "游戏", "跨类别"],
    ];
    for (const [q, k, s = "自动"] of samples) {
      const info = await p.evaluate(
        async ([q, k, s]) => {
          try {
            const results = await window.atlas.lookup(q, s, k);
            if (!results.length) return ["未命中"];
            const h = await window.atlas.enrich(results[0]);
            return [
              h.title,
              h.kind,
              results[0].source,
              h.maker,
              h.year,
              h.cover.length,
              h.summary.length,
              results[0].url?.slice(0, 43),
            ];
          } catch (e) {
            return [String(e)];
          }
        },
        [q, k, s],
      );
      console.log(q, info.join(" | "));
      if (
        info[1] !== k ||
        (!info[5] && k !== "书籍") ||
        (!info[6] && k !== "音乐")
      )
        process.exitCode = 1;
    }
    await p.evaluate(() =>
      window.atlas.save({ version: 1, works: [], links: [] }),
    );
    await p.reload();
    const click = (t) => p.getByText(t, { exact: true }).first().click();
    await click("批量导入");
    await p
      .locator(".bulk")
      .fill("怪物猎人：世界\n星际拓荒\n星际穿越\n葬送的芙莉莲");
    await click("识别并预览");
    await p.locator(".batchTabs").waitFor({ timeout: 85000 });
    console.log(await p.locator(".rowName small").allTextContents());
    if (await p.getByText(/多种类型/).count()) {
      await click("选择版本");
      await p
        .locator(".hits button")
        .filter({ hasText: "诺兰" })
        .first()
        .click();
      await p.locator(".batchSummary").nth(3).waitFor({ timeout: 18000 });
    }
    assert.equal(await p.locator(".mini").count(), 4);
    assert.equal(await p.locator(".batchSummary").count(), 4);
    const hosts = await app.evaluate(() => [...globalThis.domains]);
    console.log(hosts);
    assert.ok(!hosts.some((h) => /steam|openlibrary|wiki|bgm\.tv/.test(h)));
  } finally {
    await app.close();
  }
})();
