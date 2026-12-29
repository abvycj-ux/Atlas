const { test } = require("node:test");
const assert = require("node:assert/strict"),
  path = require("node:path"),
  fs = require("node:fs");
const { _electron } = require("playwright-core");
const dir = path.resolve("test-output");
fs.mkdirSync(dir, { recursive: true });
const db = fs.mkdtempSync(path.join(dir, "test-"));
const launch = () =>
  _electron.launch({
    executablePath: process.env.ATLAS_EXE || require("electron"),
    args: process.env.ATLAS_EXE ? [] : ["."],
    env: { ...process.env, ATLAS_TEST_DIR: db },
    timeout: 18000,
  });
test("library and restart", { timeout: 70000 }, async () => {
  let app = await launch();
  try {
    const p = await app.firstWindow();
    p.setDefaultTimeout(5000);
    p.on("pageerror", (e) => console.log(e));
    const snap = async (name) => {
      await p.waitForTimeout(500);
      await p.screenshot({ path: path.join(dir, name + ".png") });
    };
    const click = (text) => p.getByText(text, { exact: true }).first().click();
    await snap("home");
    await click("查看详情");
    await snap("details");
    await click("查看图谱");
    await snap("local");
    await p.getByLabel("全馆图谱").click();
    await snap("graph");
    assert.equal(await p.locator(".node").count(), 7);
    await p.locator(".node").first().click();
    assert.equal(await p.locator(".gfoot strong").textContent(), "星际穿越");
    const files = path.join(db, "scan-folder");
    fs.mkdirSync(files);
    fs.writeFileSync(path.join(files, "示例电影.1080p.mkv"), "test");
    fs.writeFileSync(path.join(files, "示例书.epub"), "test");
    fs.writeFileSync(path.join(files, "ignore.ini"), "test");
    await app.evaluate(({ dialog }, folder) => {
      dialog.showOpenDialog = async () => ({ filePaths: [folder] });
    }, files);
    await click("批量导入");
    await click("扫描本地文件夹");
    await click("导入 2 项");
    await click("设置");
    await click("撤销整批");
    await click("确认");
    assert.equal(
      fs.readFileSync(path.join(files, "示例书.epub"), "utf8"),
      "test",
    );
    await click("批量导入");
    await p.locator(".bulk").fill("测试电影一\n测试电影一\n测试电影二");
    await click("仅本地预览");
    await click("导入 2 项");
    await click("测试电影一");
    await click("编辑记录");
    await p.getByLabel("个人评分", { exact: true }).fill("8.9");
    await p.getByLabel("随手记", { exact: true }).fill("旧时月色");
    await snap("edit");
    await click("保存");
    await click("管理关联");
    await p.locator("dialog input").first().fill("测试电影二");
    await p.locator("dialog input").last().fill("系列");
    await click("建立关联");
    await p.getByText("系列", { exact: true }).waitFor();
    await click("添加作品");
    await p.locator("dialog input[required]").fill("新的游戏");
    await click("保存");
    await p.getByTitle("导航", { exact: true }).click();
    await click("首页");
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].setSize(980, 705),
    );
    await snap("small");
    await click("设置");
    await click("移除示例");
    await click("确认");
    await p.getByText("管理示例").waitFor({ state: "hidden" });
    await app.close();
    app = await launch();
    const q = await app.firstWindow();
    await q.locator(".poster").first().waitFor({ timeout: 7000 });
    const state = await q.evaluate(() => window.atlas.read());
    assert.equal(state.works.length, 3);
    assert.equal(state.links[0].reason, "系列");
    assert.equal(state.works.find((w) => w.note === "旧时月色").rating, "8.9");
    await q.locator(".search input").fill("旧时月色");
    await q.locator(".search input").press("Enter");
    await q.getByText("搜索结果").waitFor({ timeout: 3500 });
    assert.equal(await q.locator(".poster").count(), 1);
    const backup = path.join(db, "backup.json");
    await app.evaluate(({ dialog }, f) => {
      dialog.showSaveDialog = async () => ({ filePath: f });
      dialog.showOpenDialog = async () => ({ filePaths: [f] });
    }, backup);
    const act = (text) =>
      q.getByText(text, { exact: true }).first().click({ timeout: 4000 });
    await act("设置");
    await act("导出备份");
    await q.getByText("已导出备份").waitFor({ timeout: 4000 });
    assert.deepEqual(JSON.parse(fs.readFileSync(backup, "utf8")), state);
    await act("撤销整批");
    await act("确认");
    await act("设置");
    await act("恢复备份");
    await act("确认");
    await q.getByText("已恢复馆藏").waitFor({ timeout: 4000 });
    assert.deepEqual(await q.evaluate(() => window.atlas.read()), state);
    await act("查看详情");
    await act("编辑记录");
    await act("删除记录");
    await act("确认");
    await q.getByText("记录已删除").waitFor({ timeout: 4000 });
    assert.equal((await q.evaluate(() => window.atlas.read())).works.length, 2);
    console.log("PASS", db);
  } finally {
    await app.close();
  }
});
