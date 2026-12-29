import { useLayoutEffect, useMemo, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { localSearch } from "../desktop/titles.mjs";
import {
  House,
  LayoutGrid,
  Star,
  Network,
  Clock3,
  Gamepad2,
  BookOpen,
  Film,
  Tv,
  Music,
  Upload,
  Settings,
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
  ArrowUpRight,
  Heart,
  PencilLine,
  Ellipsis,
  FolderOpen,
  Check,
  Link2,
  X,
  Sparkles,
  Save,
  List,
  Trash2,
  PanelLeft,
} from "lucide-react";
import {
  api,
  Work,
  Library,
  art,
  kinds,
  statuses,
  seed,
  remove,
  related,
  blank,
  msg,
} from "./model";
import { Graph } from "./graph";
import { Batch } from "./batch";
import { BookSources } from "./books";
import { AISettings, Discover } from "./ai";
import { edition } from "./model";
import { LayoutControls, ShelfPreview, useDisplay } from "./display";
import { Editor, Relate, Modal, Cover, Choice } from "./forms";
import "./style.css";
import { navigateWithCover } from "./transitions";
function StorageInfo() {
  const [info, set] = useState<Awaited<ReturnType<typeof api.stats>>>();
  useEffect(() => {
    api
      .stats()
      .then(set)
      .catch(() => {});
  }, []);
  if (!info) return null;
  const size = (n: number) =>
    n < 1048576
      ? Math.round(n / 1024) + " KB"
      : (n / 1048576).toFixed(1) + " MB";
  return (
    <small className="stats">
      {info.root}
      <br />
      数据库 {size(info.dbBytes)}　·　独立封面 {info.files} 张，共{" "}
      {size(info.coverBytes)}
    </small>
  );
}
const nav = ["首页", "全部馆藏", "收藏夹", "关系图谱", "时间回廊", ...kinds];
const icons = [
  House,
  LayoutGrid,
  Star,
  Network,
  Clock3,
  Gamepad2,
  BookOpen,
  Film,
  Tv,
  Music,
  Ellipsis,
];
type Page = { name: string; id?: string; q?: string; anchor?: string };
type LastView = {
  top: number;
  filter: string;
  order: string;
  group: string;
  slide: number;
  list: boolean;
  tab: string;
};
type Popup = {
  type: "edit" | "repair" | "batch" | "link" | "confirm" | "discover";
  work?: Work;
  note?: boolean;
  title?: string;
  body?: string;
  action?: () => Promise<void>;
};
function LibrarySearch({
  input,
  page,
  submit,
}: {
  input: React.RefObject<HTMLInputElement | null>;
  page: Page;
  submit: (q: string) => void;
}) {
  const [query, Q] = useState(page.q || "");
  useLayoutEffect(() => Q(page.q || ""), [page]);
  return (
    <form
      className="search glass"
      onSubmit={(e) => {
        e.preventDefault();
        submit(query.trim());
      }}
    >
      <Search />
      <input
        ref={input}
        value={query}
        onChange={(e) => Q(e.target.value)}
        placeholder="搜索作品、作者或标签"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            Q("");
            input.current?.blur();
          }
        }}
      />
      {query ? (
        <button
          type="button"
          aria-label="清空搜索"
          onClick={() => {
            Q("");
            if (page.q) submit("");
          }}
        >
          <X />
        </button>
      ) : (
        <kbd>Ctrl K</kbd>
      )}
    </form>
  );
}
function App({ initial }: { initial: Library }) {
  const display = useDisplay();
  const [d, D] = useState(initial),
    [stack, Stack] = useState<Page[]>([{ name: "首页" }]),
    [pos, Pos] = useState(0);
  const page = stack[pos],
    name = page.name,
    all = d.works,
    current = all.find((w) => w.id === page.id),
    detail = name === "详情" && current;
  const [pop, P] = useState<Popup>(),
    [toast, Toast] = useState(""),
    [slide, Slide] = useState(0),
    [filter, F] = useState("全部状态"),
    [order, O] = useState("最近入馆"),
    [group, G] = useState("全部收藏"),
    [tab, T] = useState("我的记录"),
    [list, View] = useState(false);
  const [motion, M] = useState(
      localStorage.motion !== "off" &&
        !matchMedia("(prefers-reduced-motion: reduce)").matches,
    ),
    [theme, Theme] = useState(localStorage.theme || "星夜");
  const input = useRef<HTMLInputElement>(null),
    main = useRef<HTMLElement>(null),
    locked = useRef(false);
  const home = name === "首页",
    settings = name === "设置",
    graph = name === "关系图谱",
    timeline = name === "时间回廊",
    fav = name === "收藏夹";
  const [drawer, setDrawer] = useState(false);
  const memory = useRef(new WeakMap<Page, LastView>());
  function remember() {
    memory.current.set(page, {
      top: main.current?.scrollTop || 0,
      filter,
      order,
      group,
      slide,
      list,
      tab,
    });
  }
  function go(n: string, id?: string, q?: string, anchor?: string) {
    remember();
    setDrawer(false);
    Stack([...stack.slice(0, pos + 1), { name: n, id, q, anchor }]);
    Pos(pos + 1);
  }
  function target(id: string, anchor: string) {
    const match = '[data-work="' + CSS.escape(id) + '"]';
    return document.querySelector<HTMLElement>(
      anchor === "graph"
        ? ".node" + match
        : anchor === "hero"
          ? ".feature .cover" + match + ",.hero[data-work]" + match
          : anchor === "related"
            ? ".rels .cover" + match
            : ".poster .cover" + match,
    );
  }
  function open(w: Work, anchor = graph ? "graph" : "poster") {
    navigateWithCover(
      motion,
      false,
      () => target(w.id, anchor),
      () => go("详情", w.id, undefined, anchor),
    );
  }
  function travel(delta: number) {
    const next = stack[pos + delta];
    if (!next) return;
    remember();
    const focus = delta < 0 ? page : next;
    navigateWithCover(
      motion && !!focus.anchor,
      delta < 0,
      () => target(focus.id!, focus.anchor!),
      () => {
        setDrawer(false);
        Pos(pos + delta);
      },
    );
  }
  function edit(w?: Work, note = false) {
    P({ type: "edit", work: w, note });
  }
  function relate(w: Work) {
    P({ type: "link", work: w });
  }
  function discover(work?: Work) {
    P({ type: "discover", work });
  }
  function confirm(title: string, body: string, action: () => Promise<void>) {
    P({ type: "confirm", title, body, action });
  }
  useLayoutEffect(() => {
    const v = memory.current.get(page);

    F(v?.filter || "全部状态");
    O(v?.order || "最近入馆");
    G(v?.group || "全部收藏");
    T(v?.tab || "我的记录");
    Slide(v?.slide || 0);
    if (v) View(v.list);
  }, [page]);
  useLayoutEffect(() => {
    const v = memory.current.get(page);
    if (
      !v ||
      (v.filter === filter &&
        v.order === order &&
        v.group === group &&
        v.list === list &&
        v.tab === tab)
    )
      main.current?.scrollTo(0, v?.top || 0);
  }, [page, filter, order, group, list, tab]);
  useEffect(() => {
    const t = setTimeout(() => Toast(""), 3800);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (
        !pop &&
        e.key === "Escape" &&
        detail &&
        document.activeElement !== input.current
      ) {
        if (drawer) setDrawer(false);
        else travel(-1);
        return;
      }
      if (!pop && e.ctrlKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    }
    document.addEventListener("keydown", keys);
    return () => document.removeEventListener("keydown", keys);
  }, [pop, page, drawer, filter, order, group, tab, list, slide, motion]);
  async function commit(next: Library, text = "已保存", safe = false) {
    if (locked.current) throw Error("正在保存，请稍后再试");
    locked.current = true;
    try {
      let changes: Map<string, string>;
      if (safe) {
        const refs = await api.save(next);
        changes = new Map(
          Object.entries(refs).map(([i, ref]) => [next.works[+i].id, ref]),
        );
      } else {
        const before = new Map(all.map((w) => [w.id, w]));
        const updates = next.works.filter((w) => {
          const changed = before.get(w.id) !== w;
          before.delete(w.id);
          return changed;
        });
        changes = new Map(
          await api.patch({
            updates,
            deleted: [...before.keys()],
            links: next.links === d.links ? undefined : next.links,
          }),
        );
      }
      D(
        changes.size
          ? {
              ...next,
              works: next.works.map((w) =>
                changes.has(w.id) ? { ...w, cover: changes.get(w.id)! } : w,
              ),
            }
          : next,
      );
      P(undefined);
      Toast(text);
    } finally {
      locked.current = false;
    }
  }
  async function attempt(fn: () => Promise<unknown>) {
    try {
      await fn();
    } catch (e) {
      P(undefined);
      Toast(msg(e));
    }
  }
  function heart(w: Work) {
    attempt(() =>
      commit(
        { ...d, works: all.map((x) => (x === w ? { ...x, fav: !x.fav } : x)) },
        w.fav ? "已取消喜欢" : "已加入我喜欢的作品",
      ),
    );
  }
  const { demos, personal, highlight, shelf, batch, groups } = useMemo(() => {
    const demos = all.filter((w) => w.demo),
      personal = all.filter((w) => !w.demo);
    const highlight = (personal.length ? personal : all)
      .slice()
      .sort((a, b) => b.updated - a.updated)
      .slice(0, 4);

    const batch = all.find((w) => w.batch)?.batch;
    const shelf = all.slice().sort((a, b) => b.added - a.added);
    const groups = [
      "全部收藏",
      "我喜欢的",
      ...new Set(
        all
          .map((w) => w.collection.trim())
          .filter((x) => x && x !== "全部收藏" && x !== "我喜欢的"),
      ),
    ];
    return { demos, personal, highlight, shelf, batch, groups };
  }, [all]);
  const hero = highlight[slide % highlight.length];
  const filtered = useMemo(() => {
    const search = page.q ? localSearch(page.q) : undefined;
    const filtered = shelf.filter(
      (w) =>
        (!kinds.includes(name) || name === w.kind) &&
        (!fav ||
          (group === "全部收藏"
            ? w.fav || w.collection
            : group === "我喜欢的"
              ? w.fav
              : w.collection.trim() === group)) &&
        (!search || search(w)) &&
        (filter === "全部状态" || filter === w.status),
    );
    if (order === "个人评分")
      filtered.sort((a, b) => +(b.rating || -1) - +(a.rating || -1));
    if (order === "最近更新") filtered.sort((a, b) => b.updated - a.updated);
    if (order === "作品名称")
      filtered.sort((a, b) => a.title.localeCompare(b.title, "zh-CN"));
    return filtered;
  }, [shelf, name, group, filter, order, page.q]);
  const periods = useMemo(() => {
    const map = new Map<string, Work[]>();
    if (timeline)
      for (const w of filtered) {
        const key = w.when.trim() || "时间未知";
        if (!map.has(key)) map.set(key, []);
        map.get(key)!.push(w);
      }
    return [...map.entries()].sort(([a], [b]) =>
      a === "时间未知"
        ? 1
        : b === "时间未知"
          ? -1
          : b.localeCompare(a, "zh-CN", { numeric: true }),
    );
  }, [filtered, timeline]);
  const posters = (items: Work[], asList = false) => (
    <div className={asList ? "list" : "grid"}>
      {items.map((w) => (
        <article key={w.id}>
          <button className="poster" title={w.title} onClick={() => open(w)}>
            <Cover w={w} />
            <div>
              <strong>{w.title}</strong>
              <small>
                {w.kind}
                {asList && "　" + w.maker}
              </small>
            </div>
            {asList && (
              <>
                <span>{w.status}</span>
                <span>{w.rating ? "★ " + w.rating : "—"}</span>
              </>
            )}
          </button>
          <button
            className={"heart " + (w.fav ? "liked" : "")}
            aria-label={"喜欢" + w.title}
            onClick={() => heart(w)}
          >
            <Heart fill={w.fav ? "currentColor" : "none"} />
          </button>
        </article>
      ))}
    </div>
  );
  const empty = (
    <div className="empty">
      <Sparkles />
      <h2>{all.length ? "这里还没有匹配的作品" : "从第一部作品开始"}</h2>
      <div className="row">
        <button className="primary" onClick={() => edit()}>
          <Plus />
          添加作品
        </button>
        <button className="glass" onClick={() => P({ type: "batch" })}>
          <Upload />
          批量导入
        </button>
      </div>
    </div>
  );
  const rel = detail ? related(d, detail) : [];
  const relationships = detail && (
    <div className="rels">
      <div className="row">
        <h3>关联作品</h3>
        <i />
        <button onClick={() => go("关系图谱", detail.id)}>
          查看图谱
          <ArrowUpRight />
        </button>
      </div>
      {rel.map(({ work, link }) => (
        <button key={work.id} onClick={() => open(work, "related")}>
          <Cover w={work} />
          <div>
            {work.title}
            <small>{link.reason}</small>
          </div>
          <i />
          <ChevronRight />
        </button>
      ))}
      <button onClick={() => relate(detail)}>
        <Link2 />
        管理关联
      </button>
      {!detail.demo && (
        <button onClick={() => discover(detail)}>
          <Sparkles />
          AI 发现关联
        </button>
      )}
    </div>
  );
  const incomplete = useMemo(
    () => filtered.filter((w) => !w.demo && (!w.cover || !w.summary.trim())),
    [filtered],
  );
  const reset = (next: Library, text: string) => async () => {
    await commit(next, text, true);
    Stack([{ name: "首页" }]);
    Pos(0);
  };
  return (
    <div
      className={
        "app " +
        (detail ? "immersive " : "") +
        (drawer ? "drawer " : "") +
        (motion ? "" : "still") +
        (theme === "石墨" ? " mono" : theme === "琥珀" ? " warm" : "")
      }
      style={display.style}
      onPointerMove={(e) => {
        if (!motion) return;
        const b = (e.target as Element).closest<HTMLElement>(
          "button.primary,button.glass",
        );
        if (b) {
          const r = b.getBoundingClientRect();
          b.style.setProperty("--x", e.clientX - r.x + "px");
        }
      }}
    >
      <aside>
        <div className="brand">
          <svg viewBox="0 0 50 50">
            <path
              fill="currentColor"
              d="M25 0 Q26 23 50 25 Q26 27 25 50 Q24 27 0 25 Q24 23 25 0"
            />
          </svg>
          <div>
            万象馆<small>ATLAS</small>
          </div>
        </div>
        {nav.map((n, i) => {
          const Icon = icons[i];
          return (
            <div key={n}>
              {i === 5 && <div className="sep">分类</div>}
              <button
                className={name === n || (detail && i === 1) ? "active" : ""}
                onClick={() => go(n)}
              >
                <Icon />
                {n}
              </button>
            </div>
          );
        })}
        <div className="bottom">
          <button onClick={() => P({ type: "batch" })}>
            <Upload />
            批量导入
          </button>
          <button
            className={settings ? "active" : ""}
            onClick={() => go("设置")}
          >
            <Settings />
            设置
          </button>
        </div>
      </aside>
      {drawer && (
        <button
          aria-label="收起导航"
          className="shade"
          onClick={() => setDrawer(false)}
        />
      )}
      <main ref={main}>
        <div className={"top " + ((home && hero) || detail ? "overlay" : "")}>
          {detail && (
            <button title="导航" onClick={() => setDrawer(!drawer)}>
              <PanelLeft />
            </button>
          )}
          <button title="后退" disabled={!pos} onClick={() => travel(-1)}>
            <ChevronLeft />
          </button>
          <button
            title="前进"
            disabled={pos === stack.length - 1}
            onClick={() => travel(1)}
          >
            <ChevronRight />
          </button>
          <LibrarySearch
            input={input}
            page={page}
            submit={(q) => go("全部馆藏", undefined, q)}
          />
          <i />
          <button className="primary add" onClick={() => edit()}>
            <Plus />
            添加作品
          </button>
          <button
            className="avatar"
            title="本地馆藏设置"
            onClick={() => go("设置")}
          />
        </div>
        {home && hero ? (
          <>
            <section
              className="hero"
              data-work={hero.cover === "hero" ? hero.id : undefined}
              key={hero.id}
            >
              <div
                className={"scene " + (hero.cover === "hero" ? "" : "blur")}
                style={art(hero, true)}
              />
              <div className="heroText">
                <div className="eyebrow">
                  <Sparkles />
                  {hero.demo ? "示例馆藏" : "最近记录"}
                </div>
                <h1 title={hero.title}>{hero.title}</h1>
                <div className="alt">{hero.alt}</div>
                <div className="meta">
                  {[hero.kind, hero.year, hero.maker]
                    .filter(Boolean)
                    .join("　·　")}
                </div>
                <div className="actions">
                  <button
                    className="primary"
                    onClick={() => open(hero, "hero")}
                  >
                    查看详情
                    <ArrowUpRight />
                  </button>
                  <button className="glass" onClick={() => edit(hero, true)}>
                    <Plus />
                    记一笔
                  </button>
                </div>
              </div>
              {hero.cover !== "hero" && (
                <button
                  className="feature"
                  title="打开作品"
                  onClick={() => open(hero, "hero")}
                >
                  <Cover w={hero} />
                </button>
              )}
              <div className="dots">
                {highlight.map((w, i) => (
                  <button
                    title={w.title}
                    aria-label={w.title}
                    key={w.id}
                    className={hero.id === w.id ? "on" : ""}
                    onClick={() => Slide(i)}
                  />
                ))}
              </div>
            </section>
            <section className="content home">
              <div className="heading">
                <h2>最近入馆</h2>
                <i />
                <button onClick={() => go("全部馆藏")}>
                  查看全部
                  <ChevronRight />
                </button>
              </div>
              {posters(shelf.slice(0, display.columns))}
              {demos.length > 0 && (
                <div className="hint">
                  含 {demos.length} 部示例作品，编辑保存后会转为个人记录。
                  <button onClick={() => go("设置")}>管理示例</button>
                </div>
              )}
            </section>
          </>
        ) : settings ? (
          <section className="content settings">
            <h2>设置</h2>
            <div className="settingsLayout">
              <div className="settingsGroup">
                <h3>显示与布局</h3>
                <LayoutControls display={display} />
                <h3>外观</h3>
                <div className="setting">
                  <div>
                    界面主题<small>切换强调色与深色背景</small>
                  </div>
                  <Choice
                    value={theme}
                    options={["星夜", "石墨", "琥珀"]}
                    set={(s) => {
                      Theme(s);
                      localStorage.theme = s;
                    }}
                  />
                </div>
                <div className="setting">
                  <div>
                    界面动效<small>展开封面和返回时播放转场</small>
                  </div>
                  <input
                    aria-label="界面动效"
                    type="checkbox"
                    checked={motion}
                    onChange={() => {
                      M(!motion);
                      localStorage.motion = motion ? "off" : "on";
                    }}
                  />
                </div>
                <BookSources />
                <AISettings />
              </div>
              <div className="settingsGroup">
                <ShelfPreview display={display} works={shelf} />
                <h3>馆藏与数据</h3>
                <div className="setting">
                  <div>
                    本地馆藏 · {personal.length} 部个人作品
                    <StorageInfo />
                  </div>
                  <button
                    className="glass"
                    onClick={() => attempt(() => api.folder())}
                  >
                    <FolderOpen />
                    数据目录
                  </button>
                </div>
                <div className="setting">
                  <div>
                    备份与恢复
                    <small>包含记录、封面和关联。恢复会替换现有馆藏。</small>
                  </div>
                  <div className="row">
                    <button
                      className="glass"
                      onClick={() =>
                        attempt(async () => {
                          const next = await api.restore();
                          if (next)
                            confirm(
                              "恢复备份",
                              "将当前馆藏替换为备份中的 " +
                                next.works.length +
                                " 部作品。确认后会覆盖现有记录，不自动备份。",
                              reset(next, "已恢复馆藏"),
                            );
                        })
                      }
                    >
                      恢复备份
                    </button>
                    <button
                      className="primary"
                      onClick={() =>
                        attempt(async () => {
                          if (await api.backup()) Toast("已导出备份");
                        })
                      }
                    >
                      <Save />
                      导出备份
                    </button>
                  </div>
                </div>
                {batch && (
                  <div className="setting">
                    最近一批导入 · {all.filter((w) => w.batch === batch).length}{" "}
                    部
                    <button
                      className="glass"
                      onClick={() =>
                        confirm(
                          "撤销导入",
                          "这批记录及后续编辑和关联都会移除，本地文件不受影响。",
                          reset(
                            remove(d, (w) => w.batch === batch),
                            "已撤销导入",
                          ),
                        )
                      }
                    >
                      撤销整批
                    </button>
                  </div>
                )}
                {!!demos.length && (
                  <div className="setting">
                    <div>
                      示例作品 · {demos.length} 部
                      <small>
                        已编辑保存的作品会保留。与被移除示例的关联会一并删除。
                      </small>
                    </div>
                    <button
                      className="danger"
                      onClick={() =>
                        confirm(
                          "移除示例",
                          "只移除未编辑的示例作品及对应关联。",
                          reset(
                            remove(d, (w) => !!w.demo),
                            "已移除示例",
                          ),
                        )
                      }
                    >
                      <Trash2 />
                      移除示例
                    </button>
                  </div>
                )}
              </div>
            </div>
            <p>
              万象馆 0.10.0-rc.1　·　按需联网查找资料。AI
              分析前可查看发送范围，私人笔记仅保存在本地。
            </p>
          </section>
        ) : !all.length ? (
          empty
        ) : graph ? (
          <Graph
            key={page.id}
            d={d}
            initial={page.id}
            open={open}
            relate={relate}
            discover={discover}
            motion={motion}
          />
        ) : detail ? (
          <>
            <section className="detail hero">
              <div
                className={detail.cover === "hero" ? "scene" : "scene blur"}
                style={art(detail, true)}
              />
              <Cover w={detail} />
              <div className="info">
                <div className="eyebrow">
                  {detail.kind}
                  {detail.demo && "　/　示例馆藏"}
                </div>
                <h1 title={detail.title}>{detail.title}</h1>
                <div className="alt">{detail.alt}</div>
                <div className="meta">
                  {[detail.year, detail.maker].filter(Boolean).join("　·　")}
                </div>
                <div className="chips">
                  {detail.tags
                    .split(/[,，、]/)
                    .filter(Boolean)
                    .map((s, i) => (
                      <span key={i}>{s}</span>
                    ))}
                </div>
                <div className="actions">
                  <button className="primary" onClick={() => edit(detail)}>
                    <Check />
                    {detail.status}
                  </button>
                  <button className="glass" onClick={() => edit(detail)}>
                    <PencilLine />
                    编辑记录
                  </button>
                  <button
                    className="glass"
                    aria-label="喜欢"
                    onClick={() => heart(detail)}
                  >
                    <Heart
                      color={detail.fav ? "#ffa0a8" : undefined}
                      fill={detail.fav ? "#ffa0a8" : "none"}
                    />
                  </button>
                </div>
              </div>
            </section>
            <section className="content sub">
              <div className="tabs">
                {["我的记录", "作品资料", "关联作品"].map((t) => (
                  <button
                    key={t}
                    onClick={() => T(t)}
                    className={tab === t ? "chosen" : ""}
                  >
                    {t}
                  </button>
                ))}
              </div>
              {tab === "关联作品" ? (
                relationships
              ) : (
                <div className="columns">
                  <div>
                    {tab === "我的记录" ? (
                      <>
                        <div className="metrics">
                          <div>
                            我的评分
                            <strong>
                              <b>★</b> {detail.rating || "—"}{" "}
                              <small>/ 10</small>
                            </strong>
                          </div>
                          <div>
                            体验时长
                            <strong>
                              {detail.hours ? detail.hours + " 小时" : "—"}
                            </strong>
                          </div>
                          <div>
                            体验时间<strong>{detail.when || "未记录"}</strong>
                          </div>
                        </div>
                        <h3>随手记</h3>
                        <p className="note">
                          {detail.note || "还没有写下感想。"}
                        </p>
                        <button onClick={() => edit(detail, true)}>
                          <Plus />
                          记一笔
                        </button>
                      </>
                    ) : (
                      <>
                        <h3>作品简介</h3>
                        {detail.kind === "书籍" && edition(detail) && (
                          <p>{edition(detail)}</p>
                        )}
                        {(detail.coverSource || detail.summarySource) && (
                          <small className="sourceText">
                            {[
                              detail.coverSource &&
                                "封面 · " + detail.coverSource,
                              detail.summarySource &&
                                "简介 · " + detail.summarySource,
                            ]
                              .filter(Boolean)
                              .join("　")}
                          </small>
                        )}
                        <p className="note">
                          {detail.summary ||
                            "打开编辑记录，按作品名获取封面和简介。"}
                        </p>
                        <button className="glass" onClick={() => edit(detail)}>
                          <PencilLine />
                          编辑与联网补全
                        </button>
                        <p>收藏夹　{detail.collection || "未归档"}</p>
                      </>
                    )}
                    {detail.file && (
                      <button
                        className="glass"
                        title={detail.file}
                        onClick={() => attempt(() => api.reveal(detail.id))}
                      >
                        <FolderOpen />
                        在文件夹中显示
                      </button>
                    )}
                  </div>
                  {relationships}
                </div>
              )}
            </section>
          </>
        ) : name === "详情" ? (
          <section className="content">
            <h2>这条记录已移除</h2>
            <button onClick={() => go("全部馆藏")}>回到馆藏</button>
          </section>
        ) : (
          <section className="content">
            <div className="heading">
              <h2>{page.q ? "搜索结果" : name}</h2>
              <small>{filtered.length} 部</small>
              <i />
              {name === "全部馆藏" && incomplete.length > 0 && (
                <button onClick={() => P({ type: "repair" })}>
                  <Sparkles />
                  补全缺失资料
                </button>
              )}
              {fav && <Choice value={group} options={groups} set={G} />}
              <Choice
                value={filter}
                set={F}
                options={["全部状态", ...statuses]}
              />
              {!timeline && (
                <>
                  <Choice
                    value={order}
                    set={O}
                    options={["最近入馆", "最近更新", "个人评分", "作品名称"]}
                  />
                  <button title="切换视图" onClick={() => View(!list)}>
                    {list ? <LayoutGrid /> : <List />}
                  </button>
                </>
              )}
            </div>
            {!filtered.length
              ? empty
              : timeline
                ? periods.map(([y, items]) => (
                    <div className="time" key={y}>
                      <h3>{y}</h3>
                      {posters(items, true)}
                    </div>
                  ))
                : posters(filtered, list)}
          </section>
        )}
      </main>
      {pop?.type === "edit" && (
        <Editor
          initial={pop.work || blank(kinds.includes(name) ? name : "游戏")}
          focusNote={!!pop.note}
          close={() => P(undefined)}
          del={
            pop.work
              ? () =>
                  confirm(
                    "删除记录",
                    "将移除《" +
                      pop.work!.title +
                      "》及其关联，硬盘文件不会删除。",
                    reset(
                      remove(d, (w) => w === pop.work),
                      "记录已删除",
                    ),
                  )
              : undefined
          }
          save={async (w) => {
            await commit({
              ...d,
              works: pop.work
                ? all.map((x) => (w.id === x.id ? w : x))
                : [w, ...all],
            });
            if (!pop.work) go("详情", w.id);
            else T("我的记录");
          }}
        />
      )}
      {pop?.type === "discover" && (
        <Discover
          d={d}
          focus={pop.work}
          close={() => P(undefined)}
          save={(links) =>
            commit(
              { ...d, links: [...d.links, ...links] },
              "已建立 " + links.length + " 条关联",
            )
          }
        />
      )}
      {pop?.type === "link" && (
        <Relate
          d={d}
          w={pop.work!}
          close={() => P(undefined)}
          save={(links) => commit({ ...d, links }, "已更新关联")}
        />
      )}
      {pop?.type === "repair" && (
        <Batch
          repair
          works={incomplete}
          close={() => P(undefined)}
          save={async (changes) => {
            const updated = new Map(changes.map((w) => [w.id, w]));
            await commit(
              { ...d, works: all.map((w) => updated.get(w.id) || w) },
              "已更新 " + changes.length + " 部作品",
              true,
            );
          }}
        />
      )}
      {pop?.type === "batch" && (
        <Batch
          works={all}
          close={() => P(undefined)}
          save={async (items) => {
            await commit(
              { ...d, works: [...items, ...all] },
              "已导入 " + items.length + " 部作品",
            );
            go("全部馆藏");
          }}
        />
      )}
      {pop?.type === "confirm" && (
        <Modal title={pop.title!} close={() => P(undefined)}>
          <p>{pop.body}</p>
          <footer>
            <button onClick={() => P(undefined)}>取消</button>
            <button className="primary" onClick={() => attempt(pop.action!)}>
              确认
            </button>
          </footer>
        </Modal>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
const root = createRoot(document.getElementById("root")!);
async function start() {
  let data = await api.read();
  if (!data) {
    data = seed();
    await api.save(data);
  }
  root.render(<App initial={data} />);
}
start().catch((e) =>
  root.render(<p style={{ color: "white" }}>无法读取本地馆藏。{msg(e)}</p>),
);
