const { test } = require("node:test");
const assert = require("node:assert/strict"),
  path = require("node:path"),
  fs = require("node:fs");
const { openStore } = require("../desktop/store.cjs");
test("Reject broken backups and roll back failed writes. An intentionally empty library stays empty.", () => {
  const dir = path.resolve("test-output");
  fs.mkdirSync(dir, { recursive: true });
  const db = openStore(fs.mkdtempSync(path.join(dir, "store-")));
  const w = {
    id: "test",
    title: "测试",
    alt: "",
    kind: "书籍",
    maker: "",
    year: "",
    when: "",
    note: "",
    hours: "",
    rating: "",
    tags: "",
    status: "想体验",
    cover: "",
    file: "",
    collection: "",
    summary: "",
    added: 1,
    updated: 1,
    fav: false,
    demo: false,
    batch: "",
  };
  const state = {
    version: 1,
    works: [w, { ...w, id: "b", added: 0 }],
    links: [{ a: "test", b: "b", reason: "关联" }],
  };
  try {
    assert.equal(db.read(), null);
    db.save(state);
    assert.throws(() => db.save({ ...state, works: [w] }));
    assert.throws(() =>
      db.save({ ...state, links: [...state.links, ...state.links] }),
    );
    assert.deepEqual(db.read(), state);
    db.save({ version: 1, works: [], links: [] }, true);
    assert.deepEqual(db.read(), { version: 1, works: [], links: [] });
  } finally {
    db.close();
  }
});
