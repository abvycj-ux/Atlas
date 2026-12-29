const { test } = require("node:test");
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
const { openStore } = require("../desktop/store.cjs");
const { DatabaseSync } = require("node:sqlite");
const dir = path.resolve("test-output");
fs.mkdirSync(dir, { recursive: true });
const img =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNctWrVfwAHRwMRtKIpPQAAAABJRU5ErkJggg==";
const w = {
  id: "1",
  title: "甲",
  alt: "",
  kind: "游戏",
  maker: "",
  year: "",
  when: "",
  note: "原始记录",
  hours: "",
  rating: "",
  tags: "",
  status: "已完成",
  cover: img,
  file: "",
  collection: "",
  summary: "",
  added: 2,
  updated: 2,
  fav: false,
  demo: false,
  batch: "",
};
const sample = {
  version: 1,
  works: [w, { ...w, id: "2", added: 1 }],
  links: [{ a: "1", b: "2", reason: "关联" }],
};
test("One asset survives patch, export, rollback, restore and reference counting", () => {
  const root = fs.mkdtempSync(path.join(dir, "cover-"));
  const db = openStore(root);
  try {
    db.save(sample);
    assert.equal(db.stats().files, 1);
    const ref = db.read().works[0].cover;
    assert.ok(ref.startsWith("atlas-cover://local/"));
    assert.equal(db.read().works[1].cover, ref);
    assert.throws(() => db.picture("atlas-cover://local/../file"));
    const exported = db.exportData();
    assert.equal(Object.keys(exported.assets).length, 1);
    assert.deepEqual(db.importData(exported), sample);
    assert.throws(() => db.importData({ ...exported, assets: {} }));
    assert.throws(() =>
      db.importData({
        ...exported,
        assets: { [ref]: img.replace("png", "jpeg") },
      }),
    );
    assert.throws(() =>
      db.importData({
        ...sample,
        links: [...sample.links, { a: "2", b: "1", reason: "repeated" }],
      }),
    );
    db.patch({
      updates: [{ ...db.read().works[0], note: "changed" }],
      deleted: ["2"],
      links: [],
    });
    assert.equal(db.stats().files, 1);
    assert.equal(db.read().works[0].note, "changed");
    assert.throws(() =>
      db.patch({ updates: [], deleted: ["1"], links: sample.links }),
    );
    assert.equal(db.stats().files, 1);
    db.patch({ updates: [], deleted: ["1"], links: [] });
    assert.equal(db.stats().files, 0);
    db.save(db.importData(exported));
    assert.equal(db.stats().files, 1);
    assert.ok(!fs.existsSync(path.join(root, "backups")));
  } finally {
    db.close();
  }
});
test("Old database and history all reference one physical cover after migration", () => {
  const root = fs.mkdtempSync(path.join(dir, "legacy-"));
  const empty = openStore(root);
  empty.close();
  const sql = new DatabaseSync(path.join(root, "library.sqlite"));
  sql.exec("INSERT INTO meta VALUES('init','1')");
  for (const work of sample.works)
    sql
      .prepare("INSERT INTO works VALUES(?,?)")
      .run(work.id, JSON.stringify(work));
  sql.exec("INSERT INTO links VALUES('1','2','关联')");
  sql.close();
  fs.mkdirSync(path.join(root, "backups"));
  const history = path.join(root, "backups", "daily-2026-12-01.json");
  fs.writeFileSync(history, JSON.stringify(sample));
  const db = openStore(root);
  try {
    assert.equal(db.stats().files, 1);
    assert.deepEqual(db.importData(db.exportData()), sample);
    assert.deepEqual(JSON.parse(fs.readFileSync(history, "utf8")), db.read());
    db.save({ version: 1, works: [], links: [] });
    assert.equal(db.stats().files, 1);
    db.save(db.importData(JSON.parse(fs.readFileSync(history, "utf8"))));
    assert.deepEqual(db.importData(db.exportData()), sample);
  } finally {
    db.close();
  }
});
