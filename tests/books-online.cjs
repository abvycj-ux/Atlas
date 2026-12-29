const { _electron } = require("playwright-core"),
  fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
(async () => {
  const exe = process.env.ATLAS_EXE;
  const db = fs.mkdtempSync(path.resolve("test-output", "book-"));
  const app = await _electron.launch({
    executablePath: exe || require("electron"),
    args: exe ? [] : ["."],
    env: { ...process.env, ATLAS_TEST_DIR: db },
  });
  try {
    const p = await app.firstWindow();
    p.setDefaultTimeout(10000);
    const click = (t) => p.getByText(t, { exact: true }).first().click();
    await click("设置");
    await p.locator(".bookSources").scrollIntoViewIfNeeded();
    await p.getByLabel("微信读书 API Key").fill("invalid");
    await click("测试并保存");
    await p.locator(".bookSources [role=alert]").waitFor();
    assert.equal(await p.getByLabel("微信读书 API Key").inputValue(), "");
    await p.screenshot({ path: "test-output/books-settings.png" });
    const test = await app.evaluate(async ({ app, safeStorage }) => {
      const { createBooks } = process.mainModule.require(
        app.getAppPath() + "/desktop/books.cjs",
      );
      let key = "wrk-example-only";
      const net = {
        fetch: async (url, opt) => {
          const data = JSON.parse(opt.body);
          if (
            opt.headers.Authorization !== "Bearer " + key ||
            url !== "https://i.weread.qq.com/api/agent/gateway" ||
            !data.skill_version
          )
            throw Error("wrong key or endpoint");
          const b = {
            bookId: "12345",
            title: "白鹿原",
            author: "陈忠实",
            cover: "https://cdn.weread.qq.com/weread/cover/1",
            intro: "test",
            publisher: "示例出版社",
          };
          return {
            ok: true,
            json: async () => ({
              errcode: 0,
              data:
                data.api_name === "/book/info"
                  ? { ...b, isbn: "9787506394314", publishTime: "2017-01-01" }
                  : { results: [{ scope: 17, books: [{ bookInfo: b }] }] },
            }),
          };
        },
      };
      const books = createBooks({
        root: process.env.ATLAS_TEST_DIR,
        net,
        safeStorage,
      });
      await books.manage("connect", key);
      const found = await books.wrSearch("白鹿原");
      const h = await books.details(found[0]);
      const stored = process.mainModule
        .require("fs")
        .readFileSync(process.env.ATLAS_TEST_DIR + "/runtime/weread.key");
      const protectedKey = !stored.includes(key);
      await books.manage("clear");
      return [h.year, h.publisher, protectedKey, books.configured()];
    });
    assert.deepEqual(test, ["2017", "示例出版社", true, false]);
    console.log("WeRead mocked search, native encryption and clear verified");
    await click("批量导入");
    await p.locator(".bulk").fill("白鹿原\n窄门\n金阁寺");
    await p.locator("dialog footer select").selectOption("书籍");
    await click("识别并预览");
    await p.locator(".batchTabs").waitFor({ timeout: 85000 });
    console.log(await p.locator(".rowName small").allTextContents());
    await p.screenshot({ path: "test-output/books-batch.png" });
    assert.equal(await p.locator(".batchSummary").count(), 3);
    await click("导入 3 项");
    await p.locator("dialog").waitFor({ state: "hidden" });
    const data = await p.evaluate(() => window.atlas.read());
    assert.ok(
      data.works
        .filter((x) => !x.demo)
        .every((x) => x.publisher && x.isbn && x.summary && x.kind === "书籍"),
    );
    const isbn = await p.evaluate(() =>
      window.atlas.lookup("9787506394314", "自动", "书籍"),
    );
    assert.equal(isbn[0].title, "白鹿原");
    console.log("ISBN verified");
  } finally {
    await app.close();
  }
})();
