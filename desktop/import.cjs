const categories = {
  游戏: "游戏 游戏库 电子游戏 手游 单机游戏 主机游戏 steam steamapps epic switch xbox ps5 game games",
  书籍: "书籍 书 书单 读书 微信读书 小说 电子书 图书 轻小说 漫画 weread book books ebook ebooks",
  影视: "影视 电影 剧集 电视剧 美剧 日剧 韩剧 纪录片 爱奇艺 iqiyi movie movies film films tv series",
  动漫: "动漫 动画 动画片 番剧 新番 追番 日漫 国漫 动画电影 动漫番剧 kazumi anime bangumi",
  音乐: "音乐 歌曲 专辑 原声 原声带 网易云音乐 网易云 QQ音乐 spotify music album ost",
  其他: "其他 其它 other",
};
const aliases = new Map(
  Object.entries(categories).flatMap(([kind, names]) =>
    names.split(" ").map((x) => [x.toLowerCase(), kind]),
  ),
);
const label = (s) => aliases.get(s?.trim().toLowerCase());
const formats = {
  书籍: "epub pdf mobi azw azw3 txt cbz cbr djvu fb2",
  影视: "mp4 mkv mov webm avi m4v wmv flv m2ts mpg mpeg rmvb",
  音乐: "mp3 flac ogg wav m4a ape aac opus wma alac",
  游戏: "exe",
};
const extensions = new Map(
  Object.entries(formats).flatMap(([kind, names]) =>
    names.split(" ").map((ext) => [ext, kind]),
  ),
);
function fileInfo(file, scan = false) {
  const parts = file.split(/[\\/]/);
  const name = parts.pop();
  const ext = name.match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase();
  let kind = extensions.get(ext);
  if (!kind) return;
  let title = name.slice(0, -ext.length - 1);
  if (
    kind === "游戏" &&
    /^(?:unins\d*|uninstall|setup|install|vcredist|vc_redist|dxsetup|crash(?:report|handler)|unitycrashhandler|updater|steamerrorreporter|easyanticheat)(?:[ ._-]|\d|$)/i.test(
      title,
    )
  )
    return;
  const anime =
    kind === "影视" &&
    (parts.some(
      (x) =>
        label(x) === "动漫" ||
        /番剧|动漫|动画|kazumi|(?:^|\W)anime(?:\W|$)/i.test(x),
    ) ||
      /字幕组|动漫|番剧|简日双语|繁日双语|\[(?:ANi|桜都|喵萌奶茶屋|LoliHouse|动漫国|漫猫|SweetSub|诸神)/i.test(
        title,
      ));
  if (anime) kind = "动漫";
  title = title
    .replace(/[._]+/g, " ")
    .replace(
      /\s*[\[(]?(?:1080[pi]|720p|2160p|bluray|blu-ray|web-dl|x26[45]|h26[45])\b.*/i,
      "",
    )
    .trim();
  if (anime) title = title.replace(/^(?:\[[^\]]+\]\s*)+(?=\S)/u, "");
  let year = title.match(/\s+[\[(]?((?:19|20)\d\d)[\])]?$/)?.[1];
  if (
    year &&
    !/[\[(]\d{4}[\])]$/.test(title) &&
    (Number(year) > new Date().getFullYear() + 1 || kind !== "影视")
  )
    year = undefined;
  if (year) title = title.replace(/\s+[\[(]?(?:19|20)\d\d[\])]?$/, "").trim();
  if (!title) return;
  return {
    title,
    kind,
    year,
    hint: anime ? "动画目录或字幕组" : ext.toUpperCase() + " 文件",
    ...(scan ? { file } : {}),
  };
}
const split = (s) => s.split(/\t|[|｜]/).map((x) => x.trim());
const heading = (s) =>
  /^(?:名称|标题|作品名|作品名称|片名|书名|title|name)$/i.test(s);
function parseList(input, mode) {
  const lines = input
    .split(/\r?\n/)
    .map((s) => s.trimEnd())
    .filter((s) => s.trim());
  const header = split(lines[0] || "");
  const titleIndex = header.findIndex(heading);
  const typeIndex = header.findIndex((s) =>
    /^(类型|类别|分类|平台|来源|kind|type|category)$/i.test(s),
  );
  const yearIndex = header.findIndex((s) => /^(年份|发行年|year)$/i.test(s));
  const table = titleIndex >= 0 && (header.length > 1 || lines.length > 1);
  if (table) lines.shift();
  let section;
  const rows = [];
  for (const line of lines) {
    const cells = split(line);
    if (!table && cells.length === 1) {
      const group = line.trim().match(/^(?:【(.+?)】|\[(.+?)\]|(.+?)[：:])$/);
      const found = group && label(group[1] || group[2] || group[3]);
      if (found) {
        section = found;
        continue;
      }
    }
    let title = table ? cells[titleIndex] : cells[0];
    let kind = table ? label(cells[typeIndex]) : undefined;
    let year =
      table && /^(19|20)\d\d$/.test(cells[yearIndex])
        ? cells[yearIndex]
        : undefined;
    if (!title) continue;
    if (!table && cells.length > 1) {
      if (label(cells[0])) {
        kind = label(cells[0]);
        title = cells[1];
      } else kind = cells.slice(1).map(label).find(Boolean);
      year = cells.slice(1).find((x) => /^(19|20)\d\d$/.test(x) && x !== title);
    }
    title = title.replace(/^(?:[-•*]\s+|\d{1,4}(?:、|[.．)]\s+))/, "").trim();
    const prefix = title.match(
      /^(?:【([^】]+)】|\[([^\]]+)\]|([^:：,，]{1,16})[:：,，])\s*(.+)$/,
    );
    const suffix = title.match(
      /^(.+?)\s*(?:[（(【\[]([^）)】\]]+)[）)】\]]|[,，]\s*([^,，]+))$/,
    );
    if (prefix && label(prefix[1] || prefix[2] || prefix[3])) {
      kind ||= label(prefix[1] || prefix[2] || prefix[3]);
      title = prefix[4];
    } else if (suffix && label(suffix[2] || suffix[3])) {
      kind ||= label(suffix[2] || suffix[3]);
      title = suffix[1];
    }
    if (/^https?:\/\//i.test(title)) continue;
    const info = fileInfo(title);
    if (info) {
      title = info.title;
      year ||= info.year;
    } else if (/^[a-z]:[\\/]|^\\\\/i.test(title))
      title = title.split(/[\\/]/).at(-1);
    if (!title || /^https?:\/\//i.test(title)) continue;
    const date = title.match(/^(.+?)\s*[（(]((?:19|20)\d\d)[）)]$/);
    if (date) {
      title = date[1];
      year ||= date[2];
    }
    title = title.replace(/^《(.+)》$/, "$1").trim();
    if (!title) continue;
    const forced = Object.hasOwn(categories, mode);
    const hint = forced
      ? "统一指定"
      : kind
        ? "清单标注"
        : section
          ? "分组标题"
          : info?.hint;
    rows.push({
      title,
      year,
      kind: forced ? mode : kind || section || info?.kind || "待识别",
      hint,
    });
  }
  return rows;
}
module.exports = { parseList, fileInfo };
