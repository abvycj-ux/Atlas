const { _electron } = require("playwright-core");
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
(async () => {
  fs.mkdirSync("test-output", { recursive: true });
  const root = fs.mkdtempSync(path.resolve("test-output", "graph-"));
  const exe = process.env.ATLAS_EXE;
  const app = await _electron.launch({
    executablePath: exe || require("electron"),
    args: exe ? [] : ["."],
    env: { ...process.env, ATLAS_TEST_DIR: root },
  });
  try {
    const p = await app.firstWindow();
    await p.locator(".hero").waitFor();
    await p.evaluate(async () => {
      const work = (await window.atlas.read()).works[0];
      const works = Array.from({ length: 500 }, (_, i) => ({
        ...work,
        id: String(i),
        title: "作品 " + i,
        added: 1000 - i,
        cover: "tile" + (i % 6),
        demo: false,
      }));
      const links = works
        .slice(1)
        .map((w, i) => ({ a: String(i), b: w.id, reason: "系列" }));
      await window.atlas.save({ version: 1, works, links });
    });
    await p.reload();
    await p.locator(".hero").waitFor();
    const click = (t) => p.getByText(t, { exact: true }).first().click();
    await click("设置");
    await p.getByLabel("界面动效", { exact: true }).uncheck();
    await click("关系图谱");
    await p.locator(".node").first().waitFor();
    await p.waitForTimeout(300);
    const cdp = await p.context().newCDPSession(p);
    await cdp.send("Performance.enable");
    const counts = async () =>
      Object.fromEntries(
        (await cdp.send("Performance.getMetrics")).metrics.map((v) => [
          v.name,
          v.value,
        ]),
      );
    const before = await counts();
    const transforms = await p.evaluate(async () => {
      const box = document.querySelector(".viewport");
      const results = new Set();
      for (let i = 0; i < 50; i++) {
        box.dispatchEvent(
          new WheelEvent("wheel", {
            bubbles: true,
            clientX: 680,
            clientY: 350,
            deltaY: i % 2 ? -10 : 10,
          }),
        );
        await new Promise(requestAnimationFrame);
        results.add(box.querySelector(".plane").style.transform);
      }
      return results.size;
    });
    const after = await counts();
    assert.ok(transforms >= 2);
    console.log(
      JSON.stringify({
        nodes: await p.locator(".node").count(),
        operations: 50,
        scriptMs: Math.round(
          (after.ScriptDuration - before.ScriptDuration) * 1000,
        ),
        taskMs: Math.round((after.TaskDuration - before.TaskDuration) * 1000),
      }),
    );
  } finally {
    await app.close();
  }
})();
