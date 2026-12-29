const { _electron } = require("playwright-core"),
  fs = require("node:fs"),
  path = require("node:path");
(async () => {
  fs.mkdirSync("test-output", { recursive: true });
  const app = await _electron.launch({
    args: ["."],
    env: {
      ...process.env,
      ATLAS_TEST_DIR: fs.mkdtempSync(path.resolve("test-output", "live-")),
    },
  });
  try {
    const p = await app.firstWindow();
    for (const [title, kind, source = "自动"] of [
      ["星际拓荒", "游戏"],
      ["星际穿越", "影视"],
      ["三体", "书籍"],
      ["星际穿越", "影视", "Wikidata"],
      ["三体", "书籍", "Open Library"],
      ["Outer Wilds", "游戏", "Steam"],
    ]) {
      const result = await p.evaluate(
        async ([q, k, s]) => {
          try {
            const list = await window.atlas.lookup(q, s, k);
            if (!list.length) return "no matches";
            const h = await window.atlas.enrich(list[0]);
            return [
              h.title,
              h.maker,
              h.year,
              h.coverSource,
              h.cover.length,
              h.summarySource,
              h.summary.length,
            ];
          } catch (e) {
            return String(e);
          }
        },
        [title, kind, source],
      );
      console.log(source, result);
      if (!result[4] || !result[6] || typeof result === "string")
        process.exitCode = 1;
    }
  } finally {
    await app.close();
  }
})();
