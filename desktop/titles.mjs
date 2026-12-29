// Shared by the renderer and main process. Keep edition and sequel words.
const separators = /[\s:·・•‐‑–—_\-《》「」『』【】()[\]‘’'"“”]+/gu;
export function plain(value = "") {
  return value.replace(/[®™℠]/gu, "").normalize("NFKC").toLowerCase().trim();
}
export function compact(value = "") {
  const text = plain(value);
  return text.replace(separators, "") || text;
}
// Shortcuts for names not indexed by storefronts in Chinese. Never use a series name as a specific entry.
const games = [
  ["Monster Hunter: World", "怪物猎人：世界", "怪猎世界", "MHW", "猛汉王"],
  [
    "Monster Hunter World: Iceborne",
    "怪物猎人世界：冰原",
    "怪猎世界冰原",
    "怪猎冰原",
    "MHWI",
  ],
  ["Monster Hunter Rise", "怪物猎人崛起", "怪猎崛起"],
  ["Monster Hunter Wilds", "怪物猎人荒野", "怪猎荒野"],
  ["Hollow Knight", "空洞骑士"],
  ["Hollow Knight: Silksong", "空洞骑士丝之歌"],
  ["Stardew Valley", "星露谷物语"],
  ["Outer Wilds", "星际拓荒"],
];
const byName = new Map(
  games.flatMap((group) => group.map((n) => [compact(n), group])),
);
export function variations(q, kind = "游戏") {
  return (kind === "游戏" && byName.get(compact(q))) || [q];
}
export function identity(q, kind) {
  return compact(variations(q, kind)[0]);
}
export function names(h) {
  return [...new Set([h.title, h.alt, ...(h.aliases || [])].filter(Boolean))];
}
export function matches(h, q) {
  const target = identity(q, h.kind);
  return !!target && names(h).some((s) => identity(s, h.kind) === target);
}
// Partial matches are for ordering suggestions only, never for automatic import.
export function rank(hits, q) {
  const target = compact(q);
  const words = plain(q).split(separators).filter(Boolean);
  function score(h) {
    if (matches(h, q)) return 100;
    const options = names(h)
      .flatMap((s) => variations(s, h.kind))
      .map(compact);
    if (options.some((s) => s.startsWith(target))) return 70;
    if (options.some((s) => s.includes(target))) return 60;
    if (
      words.length > 1 &&
      words.every((w) => options.some((s) => s.includes(w)))
    )
      return 50;
    if (
      target.length >= 3 &&
      options.some((s) => {
        let pos = 0;
        for (const c of target) {
          const j = s.indexOf(c, pos);
          if (j < 0) return false;
          pos = j + 1;
        }
        return true;
      })
    )
      return 35;
    return 0;
  }
  return hits
    .map((h) => ({ h, score: score(h) }))
    .sort((a, b) => b.score - a.score)
    .map((x) => x.h);
}
export function alternativeQuery(q) {
  const spaced = plain(q).replace(separators, " ").trim();
  if (spaced && spaced !== plain(q)) return spaced;
  if (/\p{Script=Han}/u.test(spaced) && spaced.includes(" "))
    return compact(spaced);
  return "";
}
export function localSearch(q) {
  const raw = compact(q);
  const words = plain(q).split(separators).filter(Boolean);
  return (w) => {
    const titles = [w.title, w.alt]
      .filter(Boolean)
      .flatMap((s) => variations(s, w.kind));
    const text = compact(
      [
        ...titles,
        w.maker,
        w.isbn,
        w.publisher,
        w.translator,
        w.tags,
        w.collection,
        w.note,
        w.kind,
        w.year,
      ].join(" "),
    );
    return (
      text.includes(raw) ||
      (words.length > 1 && words.every((s) => text.includes(s)))
    );
  };
}
