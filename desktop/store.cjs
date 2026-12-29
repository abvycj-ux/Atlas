const { DatabaseSync } = require("node:sqlite");
const fs = require("node:fs"),
  path = require("node:path");
const { createHash } = require("node:crypto");
const refPattern = /^atlas-cover:\/\/local\/([a-f0-9]{64}\.(?:jpg|png|webp))$/;
const fileName = (ref) => refPattern.exec(ref)?.[1];
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
function validate(state) {
  const bad = () => {
    throw new Error("无效的万象馆数据，请使用本应用导出的备份文件");
  };
  if (
    state?.version !== 1 ||
    !Array.isArray(state.works) ||
    !Array.isArray(state.links)
  )
    bad();
  const ids = new Set();
  for (const w of state.works) {
    if (
      !w ||
      ["coverSource", "summarySource", "isbn", "publisher", "translator"].some(
        (key) => w[key] !== undefined && typeof w[key] !== "string",
      ) ||
      typeof w.demo !== "boolean" ||
      typeof w.batch !== "string" ||
      ![
        "id",
        "title",
        "kind",
        "alt",
        "maker",
        "year",
        "when",
        "note",
        "hours",
        "rating",
        "tags",
        "status",
        "cover",
        "file",
        "collection",
        "summary",
      ].every((k) => typeof w[k] === "string") ||
      !w.id ||
      !w.title.trim() ||
      ids.has(w.id) ||
      !Number.isFinite(w.added) ||
      !Number.isFinite(w.updated) ||
      typeof w.fav !== "boolean"
    )
      bad();
    if (
      !["游戏", "书籍", "影视", "动漫", "音乐", "其他"].includes(w.kind) ||
      !["想体验", "进行中", "已完成", "已搁置"].includes(w.status)
    )
      bad();
    if (
      w.cover &&
      !fileName(w.cover) &&
      !/^(hero|tile[0-5]|data:image\/(webp|jpeg|png);base64,[a-zA-Z0-9+/=]+)$/.test(
        w.cover,
      )
    )
      bad();
    if (
      w.cover.length > 2000000 ||
      !(+w.rating >= 0 && +w.rating <= 10) ||
      !(+w.hours >= 0)
    )
      bad();
    ids.add(w.id);
  }
  for (const l of state.links)
    if (
      !l ||
      !ids.has(l.a) ||
      !ids.has(l.b) ||
      l.a === l.b ||
      typeof l.reason !== "string"
    )
      bad();
  return state;
}

function openStore(root) {
  const dir = path.join(root, "covers");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(root, "library.sqlite");
  const db = new DatabaseSync(file);
  db.exec(
    "PRAGMA foreign_keys=ON; PRAGMA temp_store=MEMORY; PRAGMA cache_size=-2048; CREATE TABLE IF NOT EXISTS works(id TEXT PRIMARY KEY, body TEXT NOT NULL); CREATE TABLE IF NOT EXISTS links(a TEXT REFERENCES works ON DELETE CASCADE,b TEXT REFERENCES works ON DELETE CASCADE,reason TEXT NOT NULL, PRIMARY KEY(a,b));CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY,v TEXT);",
  );
  const insert = db.prepare(
    "INSERT INTO works VALUES(?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body",
  );
  const remove = db.prepare("DELETE FROM works WHERE id=?");
  const link = db.prepare("INSERT INTO links VALUES(?,?,?)");
  const refs = (state) =>
    new Set((state?.works || []).map((w) => fileName(w.cover)).filter(Boolean));
  const history = new Set();
  const archive = path.join(root, "backups");
  function raw() {
    if (!db.prepare("SELECT 1 FROM meta WHERE k='init'").get()) return null;
    return validate({
      version: 1,
      works: db
        .prepare("SELECT body FROM works")
        .all()
        .map((r) => JSON.parse(r.body))
        .sort((a, b) => b.added - a.added),
      links: db
        .prepare("SELECT * FROM links")
        .all()
        .map((r) => ({ ...r })),
    });
  }
  let state = raw();
  const picture = (ref) => {
    const name = fileName(ref);
    if (!name) throw Error("无效的封面路径");
    return path.join(dir, name);
  };
  function encode(ref) {
    const bytes = fs.readFileSync(picture(ref));
    if (!fileName(ref).startsWith(digest(bytes) + "."))
      throw Error("封面文件已损坏");
    return (
      "data:image/" +
      path.extname(ref).slice(1).replace("jpg", "jpeg") +
      ";base64," +
      bytes.toString("base64")
    );
  }
  function persist(data, created) {
    if (!data.startsWith("data:")) return data;
    const [header, base64] = data.split(",");
    const bytes = Buffer.from(base64, "base64");
    const ext = header.slice(11, -7).replace("jpeg", "jpg");
    const ref = "atlas-cover://local/" + digest(bytes) + "." + ext;
    const dest = picture(ref);
    if (fs.existsSync(dest)) {
      if (!fs.readFileSync(dest).equals(bytes))
        throw Error("封面完整性检查失败");
    } else {
      fs.writeFileSync(dest + ".part", bytes, { flush: true });
      fs.renameSync(dest + ".part", dest);
      created?.add(dest);
    }
    return ref;
  }
  function canonical(next, created) {
    validate(next);
    const media = new Map();
    return {
      ...next,
      works: next.works.map((w) => {
        if (!w.cover.startsWith("data:")) return w;
        let cover = media.get(w.cover);
        if (!cover) {
          cover = persist(w.cover, created);
          media.set(w.cover, cover);
        }
        return cover === w.cover ? w : { ...w, cover };
      }),
    };
  }
  function collect(names, keep) {
    for (const name of names) {
      if (!history.has(name) && !keep.has(name)) {
        try {
          fs.unlinkSync(path.join(dir, name));
        } catch (e) {
          if (e.code !== "ENOENT") console.warn("封面稍后清理", e.message);
        }
      }
    }
  }
  function save(next) {
    const created = new Set(),
      before = refs(state);
    const changes = {};
    try {
      const clean = canonical(next, created);
      for (const name of refs(clean))
        if (!before.has(name) && !fs.existsSync(path.join(dir, name)))
          throw Error("找不到对应封面，请检查数据目录");
      const old = new Map(state?.works.map((w) => [w.id, w]));
      db.exec("BEGIN IMMEDIATE");
      try {
        if (!state) db.exec("INSERT OR IGNORE INTO meta VALUES('init','1')");
        clean.works.forEach((w, i) => {
          if (w.cover !== next.works[i].cover) changes[i] = w.cover;
          if (old.get(w.id) !== w) insert.run(w.id, JSON.stringify(w));
          old.delete(w.id);
        });
        for (const id of old.keys()) remove.run(id);
        if (state?.links !== clean.links) {
          db.exec("DELETE FROM links");
          for (const l of clean.links) link.run(l.a, l.b, l.reason);
        }
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
      state = clean;
    } catch (e) {
      for (const dest of created) fs.rmSync(dest, { force: true });
      throw e;
    }
    collect(before, refs(state));
    return changes;
  }
  // A single edit sends just the changed rows, never the other covers or notes.
  function patch({ updates, deleted, links }) {
    if (!state) throw Error("馆藏尚未加载");
    const byId = new Map(state.works.map((w) => [w.id, w]));
    for (const id of deleted) byId.delete(id);
    for (const w of updates) byId.set(w.id, w);
    const works = [...byId.values()].sort((a, b) => b.added - a.added);
    const changes = save({ version: 1, works, links: links ?? state.links });
    return Object.entries(changes).map(([i, ref]) => [works[i].id, ref]);
  }
  // Older snapshots keep their original dated filenames but share the same immutable cover pool.
  if (fs.existsSync(archive)) {
    for (const name of fs
      .readdirSync(archive)
      .filter((x) =>
        /^(?:before-\d{13}|daily-\d{4}-\d\d-\d\d)\.json$/.test(x),
      )) {
      const f = path.join(archive, name);
      const source = validate(JSON.parse(fs.readFileSync(f, "utf8")));
      const data = canonical(source);
      if (source.works.some((w) => w.cover.startsWith("data:"))) {
        fs.writeFileSync(f + ".part", JSON.stringify(data), { flush: true });
        fs.renameSync(f + ".part", f);
      }
      for (const item of refs(data)) history.add(item);
    }
  }
  if (state?.works.some((w) => w.cover.startsWith("data:"))) {
    save(state);
    db.exec("VACUUM");
  }
  function exportData() {
    const assets = {};
    for (const w of state.works)
      if (fileName(w.cover) && !assets[w.cover])
        assets[w.cover] = encode(w.cover);
    return Object.keys(assets).length
      ? { ...state, version: 2, assets }
      : state;
  }
  function importData(data) {
    if (![1, 2].includes(data?.version)) throw Error("无法识别备份版本");
    const next = validate({ version: 1, links: data.links, works: data.works });
    const pairs = new Set();
    for (const l of next.links) {
      const key = JSON.stringify([l.a, l.b].sort());
      if (pairs.has(key)) throw Error("备份含有重复关联，当前馆藏未更改");
      pairs.add(key);
    }
    const checked = new Set();
    const works = next.works.map((w) => {
      const name = fileName(w.cover);
      if (!name && !w.cover.startsWith("data:")) return w;
      if (name && data.version === 1) {
        if (!checked.has(name)) encode(w.cover);
        checked.add(name);
        return w;
      }
      const val = name ? data.assets?.[w.cover] : w.cover;
      if (typeof val !== "string" || val.length > 2000000)
        throw Error("备份缺少封面或文件损坏");
      if (!checked.has(val)) {
        const match =
          /^data:image\/(webp|jpeg|png);base64,([a-zA-Z0-9+/]+={0,2})$/.exec(
            val,
          );
        if (!match) throw Error("备份封面格式无效");
        const bytes = Buffer.from(match[2], "base64");
        const mime = match[1];
        const valid =
          mime === "png"
            ? bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
            : mime === "jpeg"
              ? bytes.subarray(0, 3).toString("hex") === "ffd8ff"
              : bytes.toString("ascii", 0, 4) === "RIFF" &&
                bytes.toString("ascii", 8, 12) === "WEBP";
        if (!valid || bytes.toString("base64") !== match[2])
          throw Error("备份封面内容损坏");
        checked.add(val);
      }
      if (name && !checked.has(name)) {
        const [header, payload] = val.split(",");
        const expected =
          digest(Buffer.from(payload, "base64")) +
          "." +
          header.slice(11, -7).replace("jpeg", "jpg");
        if (name !== expected) throw Error("备份封面校验失败");
        checked.add(name);
      }
      return name ? { ...w, cover: val } : w;
    });
    return validate({ ...next, works });
  }
  function stats() {
    const names = fs
      .readdirSync(dir)
      .filter((name) => fileName("atlas-cover://local/" + name));
    return {
      root,
      files: names.length,
      coverBytes: names.reduce(
        (n, f) => n + fs.statSync(path.join(dir, f)).size,
        0,
      ),
      dbBytes: fs.statSync(file).size,
    };
  }
  return {
    read: () => state,
    save,
    patch,
    picture,
    stats,
    exportData,
    importData,
    close: () => db.close(),
  };
}
module.exports = { openStore, validate, fileName };
