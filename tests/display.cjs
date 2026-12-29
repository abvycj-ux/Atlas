const { _electron } = require("playwright-core"),
  fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
(async () => {
  const exe = process.env.ATLAS_EXE;
  const db = fs.mkdtempSync(path.resolve("test-output", "display-"));
  const launch = () =>
    _electron.launch({
      executablePath: exe || require("electron"),
      args: exe ? [] : ["."],
      env: { ...process.env, ATLAS_TEST_DIR: db },
    });
  let app = await launch();
  try {
    let p = await app.firstWindow();
    p.setDefaultTimeout(4500);
    const click = (t) => p.getByText(t, { exact: true }).first().click();
    const resize = async (w, h) => {
      await app.evaluate(
        ({ BrowserWindow }, [w, h]) =>
          BrowserWindow.getAllWindows()[0].setSize(w, h),
        [w, h],
      );
      await p.waitForTimeout(450);
    };
    async function inspect(label, shot = false) {
      await p.waitForTimeout(380);
      const info = await p.evaluate(() => {
        const rect = (q) => document.querySelector(q)?.getBoundingClientRect();
        const ctrl = navigator.windowControlsOverlay?.getTitlebarAreaRect();
        const last = rect(".avatar").width ? rect(".avatar") : rect(".add");
        return {
          width: innerWidth,
          height: innerHeight,
          scale: devicePixelRatio,
          side: rect("aside").width,
          cols: getComputedStyle(
            document.querySelector(".app"),
          ).getPropertyValue("--columns"),
          right: last.right,
          limit: ctrl?.width,
          top: rect(".top").height,
          ctrl: ctrl?.height,
          overflow: [
            ...document.querySelectorAll(
              "main,aside,.top,.setting,.settings,.graph",
            ),
          ]
            .filter((el) => el.scrollWidth > el.clientWidth + 2)
            .map((el) => [el.className, el.scrollWidth, el.clientWidth]),
        };
      });
      console.log(label, JSON.stringify(info));
      if (shot)
        await p.screenshot({ path: "test-output/display-" + label + ".png" });
      assert.deepEqual(info.overflow, []);
      assert.ok(!info.limit || info.right <= info.limit + 2);
      return info;
    }
    await click("设置");
    await resize(2010, 1080);
    const orig = await inspect("wide", true);
    await p.getByLabel("界面缩放", { exact: true }).selectOption("125");
    await inspect("zoom", true);
    await p.getByLabel("封面大小", { exact: true }).fill("240");
    await p.getByLabel("侧栏宽度", { exact: true }).fill("270");
    const bigger = await inspect("larger", true);
    assert.ok(+bigger.cols < +orig.cols);
    await click("首页");
    await inspect("home", true);
    await click("全部馆藏");
    await inspect("shelf", true);
    await click("设置");
    await resize(940, 660);
    await inspect("small", true);
    await p.keyboard.press("Control+0");
    await p.keyboard.press("Control+-");
    await p.keyboard.press("Control+-");
    await inspect("min", true);
    await resize(2010, 1080);
    await p.getByLabel("界面缩放", { exact: true }).selectOption("160");
    await inspect("max", true);
    await click("关系图谱");
    await inspect("graph", true);
    await app.close();
    app = await launch();
    p = await app.firstWindow();
    p.setDefaultTimeout(8000);
    await p.waitForTimeout(900);
    console.log(
      "restart",
      await app.evaluate(({ BrowserWindow }) => {
        let w = BrowserWindow.getAllWindows()[0];
        return [w.isVisible(), w.getSize(), w.webContents.getZoomFactor()];
      }),
      await p.evaluate(() => [document.visibilityState, window.innerWidth]),
    );
    await click("设置");
    assert.equal(
      await p.getByLabel("界面缩放", { exact: true }).inputValue(),
      "160",
    );
    assert.equal(
      await p.getByLabel("封面大小", { exact: true }).inputValue(),
      "240",
    );
    assert.equal(
      await p.getByLabel("侧栏宽度", { exact: true }).inputValue(),
      "270",
    );
    await click("恢复默认尺寸");
    await inspect("default", true);
    assert.equal(
      await p.getByLabel("界面缩放", { exact: true }).inputValue(),
      "100",
    );
    console.log("Display preferences verified");
  } finally {
    await app.close();
  }
})();
