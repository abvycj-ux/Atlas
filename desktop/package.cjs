const fs = require("node:fs"),
  path = require("node:path");
const config = path.resolve("release", "destination.txt");
const portable = process.argv.includes("--portable");
fs.mkdirSync("release", { recursive: true });
// Only build a public release in a brand new directory.
const output = path.resolve(
  portable
    ? fs.mkdtempSync(
        path.resolve(
          "release",
          "Atlas-" + require("../package.json").version + "-win-x64-",
        ),
      )
    : fs.existsSync(config)
      ? fs.readFileSync(config, "utf8").trim()
      : "release/Atlas",
);
if (
  !portable &&
  fs.existsSync(config) &&
  !fs.existsSync(path.join(output, "万象馆.exe"))
)
  throw Error("找不到指定的万象馆安装目录，请检查 release/destination.txt");
if (process.platform !== "win32" || process.arch !== "x64")
  throw Error("请在 Windows x64 环境构建");
const runtime = path.dirname(require("electron"));
fs.mkdirSync(output, { recursive: true });
for (const file of fs.readdirSync(runtime)) {
  if (file === "resources") continue;
  fs.cpSync(
    path.join(runtime, file),
    path.join(output, file === "electron.exe" ? "万象馆.exe" : file),
    { recursive: true },
  );
}
const app = path.join(output, "resources", "app");
fs.mkdirSync(app, { recursive: true });
for (const file of ["dist", "package.json"])
  fs.cpSync(file, path.join(app, file), { recursive: true });
fs.mkdirSync(path.join(app, "desktop"), { recursive: true });
for (const file of [
  "ai.cjs",
  "books.cjs",
  "domestic.cjs",
  "files.cjs",
  "import.cjs",
  "main.cjs",
  "metadata.cjs",
  "preload.cjs",
  "store.cjs",
  "titles.mjs",
])
  fs.copyFileSync(path.join("desktop", file), path.join(app, "desktop", file));
// Remove only stale generated Vite assets. User data is a sibling of resources.
const target = path.join(app, "dist", "assets");
const current = new Set(fs.readdirSync(path.resolve("dist/assets")));
for (const f of fs.readdirSync(target)) {
  if (/^index-[\w-]+\.(?:js|css)$/.test(f) && !current.has(f))
    fs.unlinkSync(path.join(target, f));
}
fs.copyFileSync("LICENSE", path.join(output, "LICENSE-Atlas.txt"));
fs.copyFileSync("README.md", path.join(output, "使用说明.md"));
fs.mkdirSync(path.join(output, "docs"), { recursive: true });
for (const name of ["home.jpg", "graph.jpg"])
  fs.copyFileSync(path.join("docs", name), path.join(output, "docs", name));
const deps = [
  "lucide-react",
  "react",
  "react-dom",
  "scheduler",
  "d3-force",
  "d3-dispatch",
  "d3-quadtree",
  "d3-timer",
];
fs.writeFileSync(
  path.join(output, "THIRD-PARTY.txt"),
  deps
    .map(
      (d) =>
        d +
        "\n" +
        fs.readFileSync(
          "node_modules/" +
            d +
            "/" +
            fs
              .readdirSync("node_modules/" + d)
              .find((x) => /^LICENSE/i.test(x)),
          "utf8",
        ),
    )
    .join("\n\n"),
);
console.log(output);
