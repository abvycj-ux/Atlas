// Comparable heap and database measurements on a synthetic gallery with repeated covers.
const { _electron } = require("playwright-core");
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
(async () => {
  const dir = path.resolve("test-output");
  fs.mkdirSync(dir, { recursive: true });
  const root = fs.mkdtempSync(path.join(dir, "measure-"));
  const app = await _electron.launch({
    executablePath: process.env.ATLAS_EXE || require("electron"),
    args: process.env.ATLAS_EXE ? [] : ["."],
    env: { ...process.env, ATLAS_TEST_DIR: root },
  });
  try {
    const p = await app.firstWindow();
    await p.locator(".hero").waitFor();
    const bytes = await app.evaluate(
      ({ nativeImage }, f) =>
        nativeImage
          .createFromPath(f)
          .resize({ width: 400 })
          .toJPEG(83)
          .toString("base64"),
      path.resolve("public/posters.png"),
    );
    await p.evaluate(async (bytes) => {
      const d = await window.atlas.read(),
        work = d.works[0];
      const works = Array.from({ length: 200 }, (_, i) => ({
        ...work,
        title: "测试 " + i,
        demo: false,
        cover: "data:image/jpeg;base64," + bytes,
        id: "work" + i,
        added: 1000 - i,
      }));
      await window.atlas.save({ version: 1, works, links: [] });
    }, bytes);
    await p.reload();
    await p.locator(".hero").waitFor();
    await p.locator("aside").getByText("全部馆藏", { exact: true }).click();
    await p.locator(".poster").first().waitFor();
    await p.waitForTimeout(800);
    const session = await p.context().newCDPSession(p);
    await session.send("HeapProfiler.collectGarbage");
    const heap = await session.send("Runtime.getHeapUsage");
    const size = fs.statSync(path.join(root, "library.sqlite")).size;
    console.log(
      JSON.stringify({
        size,
        heap: heap.usedSize,
        backing: heap.backingStorageSize,
        stored: fs.existsSync(path.join(root, "covers"))
          ? fs.readdirSync(path.join(root, "covers")).length
          : "inline",
        bytes: bytes.length,
      }),
    );
    if (await p.evaluate(() => !!window.atlas.stats)) {
      const stats = await p.evaluate(() => window.atlas.stats());
      console.log(stats);
      assert.equal(stats.files, 1);
      const ok = await p.evaluate(async () => {
        const i = new Image();
        i.src = (await window.atlas.read()).works[0].cover;
        await i.decode();
        return i.naturalWidth;
      });
      assert.equal(ok, 400);
    }
  } finally {
    await app.close();
  }
})();
