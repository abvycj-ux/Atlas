const {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  shell,
  protocol,
  nativeImage,
} = require("electron");
const fs = require("node:fs"),
  path = require("node:path");
const { openStore, fileName } = require("./store.cjs");
const { replaceFile } = require("./files.cjs");
const entry = path.join(__dirname, "../dist/index.html");
const entryURL = require("node:url").pathToFileURL(entry).href;
const root =
  process.env.ATLAS_TEST_DIR ||
  path.join(
    app.isPackaged ? path.dirname(process.execPath) : app.getAppPath(),
    "Data",
  );
const profile = path.join(root, "runtime");
try {
  fs.mkdirSync(profile, { recursive: true });
  app.setPath("userData", profile);
  app.setPath("sessionData", profile);
  app.setPath("crashDumps", path.join(profile, "Crashpad"));
  app.setAppLogsPath(path.join(profile, "logs"));
} catch (e) {
  dialog.showErrorBox("无法写入程序目录", root + "\n" + e.message);
  app.exit(1);
  return;
}
app.commandLine.appendSwitch("disable-http-cache");
app.commandLine.appendSwitch("disable-gpu-shader-disk-cache");
protocol.registerSchemesAsPrivileged([
  { scheme: "atlas-cover", privileges: { standard: true, secure: true } },
]);
if (!app.requestSingleInstanceLock()) {
  app.quit();
  return;
}
let win, db;
app.on("second-instance", () => {
  win?.restore();
  win?.focus();
});
const on = (key, fn) =>
  ipcMain.handle("atlas:" + key, (event, ...args) => {
    if (
      !win ||
      win.isDestroyed() ||
      event.sender !== win.webContents ||
      !event.senderFrame ||
      event.senderFrame !== win.webContents.mainFrame ||
      event.senderFrame.url !== entryURL
    )
      throw Error("无效操作");
    return fn(...args);
  });
const { lookup, cover, enrich, initBooks } = require("./metadata.cjs");
const { net, safeStorage } = require("electron");
const books = require("./books.cjs").createBooks({
  root,
  net,
  shell,
  safeStorage,
});
initBooks(books);
on("bookSource", books.manage);
on(
  "ai",
  require("./ai.cjs").createAI({
    root,
    net,
    safeStorage,
    shell,
    read: () => db.read(),
  }),
);
let requestedScale = 100,
  appliedScale = 100;
function fitDisplay() {
  // Changing native caption metrics before the first paint can suppress ready-to-show.
  if (!win || win.isDestroyed() || !win.isVisible() || win.isMinimized())
    return;
  const [width, height] = win.getContentSize();
  // Retain a usable viewport when a magnified window is restored or moved.
  const ceiling = Math.max(
    100,
    Math.floor(Math.min(width / 925, height / 600) * 20) * 5,
  );
  const scale = Math.min(requestedScale, ceiling);
  if (scale !== appliedScale) {
    appliedScale = scale;
    win.webContents.setZoomFactor(scale / 100);
    win.setTitleBarOverlay({ height: Math.round((56 * scale) / 100) });
  }
}
on("displayScale", (scale) => {
  if (!Number.isInteger(scale) || scale < 80 || scale > 160)
    throw Error("缩放比例无效");
  requestedScale = scale;
  fitDisplay();
  return appliedScale;
});
on("lookup", lookup);
on("cover", cover);
on("enrich", enrich);
on("read", () => db.read());
on("stats", () => db.stats());
on("save", (state) => db.save(state));
on("patch", (p) => db.patch(p));
on(
  "attach",
  async () =>
    (await dialog.showOpenDialog(win, { properties: ["openFile"] }))
      .filePaths[0],
);
on("reveal", (id) => {
  const file = db.read()?.works.find((w) => w.id === id)?.file;
  if (!file || !/^[A-Za-z]:[\\/]/.test(file) || !fs.existsSync(file))
    throw new Error("文件已移动或不可用，请重新关联");
  shell.showItemInFolder(file);
});
const { parseList, fileInfo } = require("./import.cjs");
on("parseList", parseList);
on("scan", async () => {
  const folder = (
    await dialog.showOpenDialog(win, { properties: ["openDirectory"] })
  ).filePaths[0];
  if (!folder) return [];
  const rows = [];
  async function walk(dir, depth) {
    for (const entry of await fs.promises.readdir(dir, {
      withFileTypes: true,
    })) {
      if (
        entry.isSymbolicLink() ||
        entry.name.startsWith(".") ||
        entry.name === "node_modules"
      )
        continue;
      const file = path.join(dir, entry.name);
      if (entry.isDirectory() && depth < 10) {
        await walk(file, depth + 1).catch(() => {});
        continue;
      }
      if (!entry.isFile()) continue;
      const item = fileInfo(file, true);
      if (item) rows.push(item);
    }
  }
  await walk(folder, 0);
  return rows;
});
on("folder", async () => {
  const err = await shell.openPath(root);
  if (err) throw Error(err);
});
on("backup", async () => {
  const { filePath } = await dialog.showSaveDialog(win, {
    defaultPath: path.join(
      root,
      "Atlas-" + new Date().toISOString().slice(0, 10) + ".json",
    ),
    filters: [{ name: "万象馆备份", extensions: ["json"] }],
  });
  if (!filePath) return false;
  if (path.extname(filePath).toLowerCase() !== ".json")
    throw Error("请使用 .json 文件名保存备份");
  await replaceFile(filePath, JSON.stringify(db.exportData()));
  return true;
});
on("restore", async () => {
  const f = (
    await dialog.showOpenDialog(win, {
      properties: ["openFile"],
      filters: [{ name: "万象馆备份", extensions: ["json"] }],
    })
  ).filePaths[0];
  if (f) {
    const content = await fs.promises.readFile(f, "utf8");
    let data;
    try {
      data = JSON.parse(content.replace(/^\uFEFF/, ""));
    } catch {
      throw Error("备份文件不是完整的 JSON，当前馆藏未更改");
    }
    return db.importData(data);
  }
});
app
  .whenReady()
  .then(async () => {
    const session = require("electron").session.defaultSession;
    session.setPermissionRequestHandler((_contents, _permission, callback) =>
      callback(false),
    );
    session.setPermissionCheckHandler(() => false);
    db = openStore(root);
    // Serve local covers by content ID only. Graph thumbnails live in a bounded memory cache.
    const thumbnails = new Map();
    protocol.handle("atlas-cover", async ({ url }) => {
      const ref = url.split("?")[0],
        name = fileName(ref);
      if (!name) return new Response(null, { status: 404 });
      const mini = url.endsWith("?mini");
      try {
        let bytes = mini && thumbnails.get(ref);
        if (!bytes) {
          bytes = await fs.promises.readFile(db.picture(ref));
          if (mini) {
            const img = nativeImage.createFromBuffer(bytes);
            if (img.isEmpty()) throw Error();
            bytes = img.resize({ width: 96, quality: "good" }).toJPEG(76);
            if (thumbnails.size >= 160)
              thumbnails.delete(thumbnails.keys().next().value);
            thumbnails.set(ref, bytes);
          }
        }
        return new Response(bytes, {
          headers: {
            "Content-Type":
              mini || name.endsWith(".jpg")
                ? "image/jpeg"
                : name.endsWith(".webp")
                  ? "image/webp"
                  : "image/png",
            "Cache-Control": "private, max-age=3600",
          },
        });
      } catch {
        return new Response(null, { status: 404 });
      }
    });
    win = new BrowserWindow({
      width: 1420,
      height: 930,
      minWidth: 940,
      minHeight: 660,
      autoHideMenuBar: true,
      titleBarStyle: "hidden",
      titleBarOverlay: {
        color: "#00000000",
        symbolColor: "#e5e7f1",
        height: 56,
      },
      backgroundColor: "#090b12",
      show: false,
      webPreferences: {
        preload: path.join(__dirname, "preload.cjs"),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    win.on("minimize", () => thumbnails.clear());
    win.on("resize", fitDisplay);
    win.on("restore", fitDisplay);
    win.setMenu(null);
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (e) => e.preventDefault());
    win.once("ready-to-show", () => {
      if (!process.env.ATLAS_TEST_DIR) win.show();
      else win.showInactive();
      fitDisplay();
    });
    await win.loadFile(entry);
  })
  .catch((e) => {
    dialog.showErrorBox("万象馆启动失败", e.message);
    app.quit();
  });
app.on("window-all-closed", () => app.quit());
app.on("will-quit", () => db?.close());
