const { _electron } = require("playwright-core"),
  fs = require("node:fs"),
  path = require("node:path");
(async () => {
  fs.mkdirSync("test-output", { recursive: true });
  const app = await _electron.launch({
    args: ["."],
    env: {
      ...process.env,
      ATLAS_TEST_DIR: fs.mkdtempSync(path.resolve("test-output", "lookup-")),
    },
  });
  try {
    const p = await app.firstWindow();
    console.log(
      await p.evaluate(() =>
        Promise.all(
          [
            ["Bangumi", "海市蜃楼之馆"],
            ["Open Library", "三体"],
            ["Wikidata", "星际穿越"],
          ].map(async ([s, q]) => {
            try {
              let h = await window.atlas.lookup(q, s);
              if (!h.length) return "no results " + s;
              return [
                s,
                h[0].title,
                h[0].maker,
                h[0].year,
                h[0].url,
                h[0].url ? (await window.atlas.cover(h[0].url)).length : 0,
              ];
            } catch (e) {
              return [s, String(e)];
            }
          }),
        ),
      ),
    );
  } finally {
    await app.close();
  }
})();
