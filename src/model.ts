export const kinds = ["游戏", "书籍", "影视", "动漫", "音乐", "其他"];
export const statuses = ["想体验", "进行中", "已完成", "已搁置"];
export const tones = [
  "#bc9aff",
  "#f0be77",
  "#98bdff",
  "#79dccb",
  "#f69cbd",
  "#aeb8ce",
];
export function blank(kind = "游戏") {
  const t = Date.now();
  return {
    id: crypto.randomUUID() as string,
    title: "",
    alt: "",
    kind,
    maker: "",
    publisher: "",
    translator: "",
    isbn: "",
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
    summarySource: "",
    coverSource: "",
    added: t,
    updated: t,
    fav: false,
    demo: false,
    batch: "",
  };
}
export type Work = ReturnType<typeof blank>;
export type Link = { a: string; b: string; reason: string };
export type AIConfig = { url: string; model: string; ready: boolean };
export type Library = { version: 1; works: Work[]; links: Link[] };
export type Hit = Partial<Work> & {
  title: string;
  aliases?: string[];
  kind: string;
  url?: string;
  source?: string;
  hint?: string;
};
export const api = (window as any).atlas as {
  ai(
    op: "status" | "connect",
    options?: { url: string; model: string; key: string },
  ): Promise<AIConfig>;
  ai(op: "open" | "clear" | "cancel"): Promise<void>;
  ai(
    op: "suggest",
    options: {
      url: string;
      model: string;
      ids: string[];
      focus?: string;
      summary: boolean;
      mode: string;
    },
  ): Promise<Link[]>;
  bookSource(
    op: "status" | "test" | "connect" | "clear" | "open" | "verify",
    key?: string,
  ): Promise<boolean>;
  displayScale(scale: number): Promise<number>;
  read(): Promise<Library | null>;
  save(d: Library): Promise<Record<number, string>>;
  patch(delta: {
    updates: Work[];
    deleted: string[];
    links?: Link[];
  }): Promise<[string, string][]>;
  stats(): Promise<{
    root: string;
    files: number;
    coverBytes: number;
    dbBytes: number;
  }>;
  lookup(q: string, s: string, kind?: string): Promise<Hit[]>;
  enrich(hit: Hit): Promise<Hit>;
  cover(u: string): Promise<string>;
  attach(): Promise<string | undefined>;
  reveal(id: string): Promise<void>;
  parseList(input: string, mode: string): Promise<Hit[]>;
  scan(): Promise<Hit[]>;
  folder(): Promise<void>;
  backup(): Promise<boolean>;
  restore(): Promise<Library | undefined>;
};
export const clean = (t: string) =>
  t.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
export function bookFields(h: Partial<Work>) {
  return {
    isbn: h.isbn || "",
    publisher: h.publisher || "",
    translator: h.translator || "",
  };
}
export const edition = (h: Partial<Work>) =>
  [
    h.publisher,
    h.translator && h.translator + " 译",
    h.isbn && "ISBN " + h.isbn,
  ]
    .filter(Boolean)
    .join(" · ");
export function bookChoice(hits: Hit[]) {
  if (
    hits.length < 2 ||
    hits.some(
      (h) =>
        h.kind !== "书籍" ||
        !["微信读书", "豆瓣读书"].includes(h.source || "") ||
        !h.maker,
    )
  )
    return undefined;
  const by = new Set(
    hits.map((h) => clean(h.maker!).replace(/^(?:\[.*?\]|\(.*?\))/, "")),
  );
  // A translated name may also be indexed by surname alone.
  const full = [...by].filter((a) => a.includes("·"));
  const surname = full[0]?.split("·").pop();
  return by.size === 1 ||
    (by.size === 2 &&
      full.length === 1 &&
      surname &&
      surname.length >= 2 &&
      by.has(surname))
    ? hits[0]
    : undefined;
}
export function remove(d: Library, pred: (w: Work) => boolean): Library {
  const works = d.works.filter((w) => !pred(w)),
    ids = new Set(works.map((w) => w.id));
  return {
    ...d,
    works,
    links: d.links.filter((l) => ids.has(l.a) && ids.has(l.b)),
  };
}
export function seed(): Library {
  const rows = [
    [
      "星际穿越",
      "影视",
      "Interstellar",
      "克里斯托弗·诺兰",
      "2014",
      "宇宙探索、亲情",
      "tile0",
    ],
    [
      "三体",
      "书籍",
      "The Three-Body Problem",
      "刘慈欣",
      "2008",
      "宇宙文明、科幻",
      "tile1",
    ],
    ["沙丘", "影视", "Dune", "丹尼斯·维伦纽瓦", "2021", "科幻、冒险", "tile2"],
    [
      "幽灵公主",
      "动漫",
      "Princess Mononoke",
      "宫崎骏",
      "1997",
      "自然、冒险",
      "tile3",
    ],
    [
      "海市蜃楼之馆",
      "游戏",
      "The House in Fata Morgana",
      "NOVECT",
      "2012",
      "时间、记忆",
      "tile4",
    ],
    [
      "海边的卡夫卡",
      "书籍",
      "Kafka on the Shore",
      "村上春树",
      "2002",
      "成长、记忆",
      "tile5",
    ],
    [
      "星际拓荒",
      "游戏",
      "Outer Wilds",
      "Mobius Digital",
      "2019",
      "太空探索、时间循环、解谜",
      "hero",
    ],
  ];
  const t = Date.now();
  const works = rows.map(([title, kind, alt, maker, year, tags, cover], i) => ({
    ...blank(),
    id: "demo" + i,
    title,
    kind,
    alt,
    maker,
    year,
    tags,
    cover,
    demo: true,
    added: t - i,
    updated: t - (i === 6 ? 0 : i + 1),
    status: i === 2 ? "进行中" : "已完成",
    rating: ["9.5", "9.3", "", "9", "9.8", "8.5", "9.8"][i],
    fav: [0, 4, 6].includes(i),
    when: ["2026-10", "大学期间", "", "2025", "2026-11", "2024", "2026-12-21"][
      i
    ],
    hours: i === 6 ? "32.6" : "",
    note:
      i === 6
        ? "第一次起飞时，我只顾着学怎么降落。后来每到一个陌生的星球，我都会先拿出信号镜，听听远处是谁在演奏。"
        : "",
    collection: [0, 1, 6].includes(i) ? "遥远的星空" : "",
  }));
  const links: Link[] = [];
  for (const [a, b, reason] of [
    [6, 0, "宇宙探索"],
    [6, 1, "宇宙文明"],
    [6, 4, "时间与记忆"],
    [6, 3, "自然与冒险"],
    [1, 2, "文明兴衰"],
    [0, 2, "太空旅行"],
    [4, 5, "记忆"],
    [3, 5, "成长"],
  ] as const)
    links.push({ a: "demo" + a, b: "demo" + b, reason });
  return { version: 1, works, links };
}
export function art(w: Work, wide = false, mini = false) {
  const t = tones[kinds.indexOf(w.kind)];
  if (w.cover === "hero")
    return {
      backgroundImage: "url(./hero.png)",
      backgroundPosition: "78% center",
    };
  if (w.cover.startsWith("tile")) {
    const n = Number(w.cover[4]);
    return {
      backgroundImage: "url(./posters.png)",
      backgroundSize: wide ? "304% auto" : "304% 203%",
      backgroundPosition:
        [0.45, 50, 99.55][n % 3] +
        "% " +
        (wide ? (n < 3 ? 18 : 82) : n < 3 ? 0.65 : 99.35) +
        "%",
    };
  }
  if (w.cover)
    return {
      backgroundImage:
        "url(" +
        w.cover +
        (mini && w.cover.startsWith("atlas-cover:") ? "?mini" : "") +
        ")",
    };
  return {
    backgroundImage:
      "radial-gradient(ellipse at 72% 16%," +
      t +
      "70,transparent 58%),linear-gradient(150deg,#171825,#11121e 72%," +
      t +
      "57)",
  };
}
export function related(d: Library, w: Work) {
  return d.links
    .filter((l) => l.a === w.id || l.b === w.id)
    .map((l) => ({
      link: l,
      work: d.works.find((x) => x.id === (l.a === w.id ? l.b : l.a))!,
    }));
}
export const msg = (e: unknown) =>
  String(e).split("Error: ").pop() || "操作失败";
