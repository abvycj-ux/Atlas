const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
const { parseList, fileInfo } = require("../desktop/import.cjs");
const { _electron } = require("playwright-core");
test("lists, labels and folders", () => {
  const list = parseList(
    "Steam：太空\n微信读书：《三体》\n【番剧】蓝天\n[电影]\n海 (2002)\n专辑：明天",
  );
  assert.deepEqual(
    list.map((x) => x.kind),
    ["游戏", "书籍", "动漫", "影视", "音乐"],
  );
  assert.equal(list[1].title, "三体");
  assert.equal(list[3].year, "2002");
  assert.equal(
    parseList("年份\t名称\t平台\t备注\n2020\t对话\tKazumi\t隐藏")[0].kind,
    "动漫",
  );
  assert.equal(parseList("昨日\t电影", "书籍")[0].kind, "书籍");
  assert.equal(
    fileInfo("F:\\Kazumi\\新作\\[ANi] 少年 - 01 [1080P].MKV", true).kind,
    "动漫",
  );
  assert.equal(fileInfo("F:\\电影\\雨.2018.1080p.MKV").title, "雨");
  assert.equal(fileInfo("F:\\电影\\雨.2018.1080p.MKV").year, "2018");
  assert.equal(fileInfo("F:\\安装\\unins000.exe"), undefined);
  assert.equal(parseList("F:\\书籍\\我的书.epub")[0].file, undefined);
});
test(
  "mixed preview, online ambiguity, duplicate after classification, batch edit",
  { timeout: 35000 },
  async () => {
    const db = fs.mkdtempSync(path.resolve("test-output", "mix-"));
    const app = await _electron.launch({
      executablePath: process.env.ATLAS_EXE || require("electron"),
      args: process.env.ATLAS_EXE ? [] : ["."],
      env: { ...process.env, ATLAS_TEST_DIR: db },
    });
    try {
      const p = await app.firstWindow();
      p.setDefaultTimeout(10000);
      await app.evaluate(({ BrowserWindow, ipcMain }) => {
        BrowserWindow.getAllWindows()[0].setSize(960, 690);
        ipcMain.removeHandler("atlas:lookup");
        globalThis.importCalls = [];
        ipcMain.removeHandler("atlas:enrich");
        ipcMain.handle("atlas:enrich", (_, hit) => {
          globalThis.importCalls.push("enrich:" + hit.title);
          return {
            ...hit,
            summary: "简介 " + hit.title,
            cover:
              "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
          };
        });
        ipcMain.handle("atlas:lookup", (_, title, source, category) => {
          globalThis.importCalls.push("lookup:" + title);
          if (
            title === "丙" &&
            globalThis.importCalls.filter((x) => x === "lookup:丙").length === 1
          )
            throw Error("offline");
          const kinds =
            source === "自动"
              ? [category]
              : title === "三体"
                ? ["书籍", "影视"]
                : title === "星际拓荒"
                  ? ["游戏"]
                  : ["影视"];
          return kinds.map((kind) => ({
            title,
            kind,
            source: "Bangumi",
            year: kind === "书籍" ? "2008" : "2023",
          }));
        });
      });
      const click = (t) => p.getByText(t, { exact: true }).first().click();
      await click("批量导入");
      await p
        .locator(".bulk")
        .fill(
          "Steam：空洞骑士\n微信读书：长安十二时辰\n三体\n星际拓荒\n【番剧】葬送的芙莉莲\n星球大战\n三体 (2008)\n晴天.flac\n星球大战",
        );
      await click("识别并预览");
      await p.locator(".batchTabs").waitFor();
      const calls = await app.evaluate(() => globalThis.importCalls);
      assert.equal(calls.filter((x) => x.startsWith("lookup:")).length, 8);
      assert.equal(calls.filter((x) => x.startsWith("enrich:")).length, 5);
      assert.ok(!calls.includes("enrich:星际拓荒"));
      assert.equal(await p.locator(".batchSummary").count(), 5);
      assert.equal(
        (await p.evaluate(() => window.atlas.read())).works.length,
        7,
      );
      const kind = (i) =>
        p.getByLabel("分类 " + i, { exact: true }).inputValue();
      assert.equal(await kind(3), "待识别");
      assert.equal(await kind(4), "游戏");
      assert.equal(await kind(6), "影视");
      assert.equal(await kind(7), "书籍");
      assert.equal(await kind(9), "影视");
      assert.equal(await p.getByLabel("选择星际拓荒").isChecked(), false);
      assert.equal(await p.locator(".rows input:checked").count(), 6);
      await p.screenshot({ path: "test-output/import-mixed.png" });
      await p.locator(".batchTabs button").nth(1).click();
      await click("选择版本");
      await p.locator(".hits button").filter({ hasText: "影视" }).click();
      await p.locator(".batchSummary").waitFor({ state: "hidden" });
      await p.locator(".batchTabs button").first().click();
      assert.equal(await kind(1), "游戏");
      await click("导入 6 项");
      await p.locator("dialog").waitFor({ state: "hidden" });
      const state = await p.evaluate(() => window.atlas.read());
      assert.equal(state.works.length, 13);
      assert.ok(
        state.works
          .filter((w) => !w.demo)
          .every(
            (w) =>
              w.cover.startsWith("atlas-cover:") &&
              w.summary === "简介 " + w.title,
          ),
      );
      assert.equal(
        state.works.find((x) => x.title === "三体" && !x.demo).kind,
        "影视",
      );
      assert.ok(state.works.every((x) => x.kind !== "待识别"));
      await click("批量导入");
      await p.locator(".bulk").fill("甲\n乙");
      await click("仅本地预览");
      await p.getByLabel("修改已选作品的分类").selectOption("音乐");
      assert.equal(await kind(2), "音乐");
      assert.deepEqual(
        await app.evaluate(() => globalThis.importCalls.slice(-1)),
        ["enrich:三体"],
      );
      await click("返回");
      await p.locator(".bulk").fill("甲\n丙");
      await p.locator(".bulk").press("Control+Enter");
      await p.getByText("资料齐全 1 / 2", { exact: true }).waitFor();
      await click("重试未完成项");
      await p.getByText("资料齐全 2 / 2", { exact: true }).waitFor();
      const retried = await app.evaluate(() =>
        globalThis.importCalls.slice(-5),
      );
      assert.deepEqual(retried, [
        "lookup:甲",
        "enrich:甲",
        "lookup:丙",
        "lookup:丙",
        "enrich:丙",
      ]);
      await p.getByRole("button", { name: "关闭", exact: true }).click();
      assert.deepEqual(await p.evaluate(() => window.atlas.read()), state);
    } finally {
      await app.close();
    }
  },
);
