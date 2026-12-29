import { useRef, useState, useEffect, ReactNode } from "react";
import { matches } from "../desktop/titles.mjs";
import { bookChoice, bookFields, edition } from "./model";
import {
  X,
  FolderOpen,
  Search,
  Trash2,
  ImagePlus,
  LoaderCircle,
} from "lucide-react";
import {
  Work,
  Hit,
  api,
  kinds,
  statuses,
  blank,
  clean,
  art,
  msg,
  Library,
  Link,
  related,
} from "./model";

export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header>
        <h2>{title}</h2>
        <button aria-label="关闭" onClick={close}>
          <X />
        </button>
      </header>
      {children}
    </dialog>
  );
}
export function Choice({
  value,
  options,
  set,
}: {
  value: string;
  options: string[];
  set: (s: string) => void;
}) {
  return (
    <select value={value} onChange={(e) => set(e.target.value)}>
      {options.map((x) => (
        <option key={x} value={x}>
          {x === "自动" ? "自动（国内）" : x}
        </option>
      ))}
    </select>
  );
}
export function Cover({ w }: { w: Work }) {
  return (
    <div
      data-work={w.id}
      className={"cover " + (!w.cover ? "fallback" : "")}
      style={art(w)}
    >
      {(!w.cover || w.cover === "hero" || w.cover.startsWith("tile")) && (
        <b>{w.title}</b>
      )}
    </div>
  );
}
async function compress(f: File) {
  const im = await createImageBitmap(f),
    c = document.createElement("canvas");
  const ratio = Math.min(540 / im.width, 810 / im.height, 1);
  c.width = Math.max(1, im.width * ratio);
  c.height = Math.max(1, im.height * ratio);
  c.getContext("2d")!.drawImage(im, 0, 0, c.width, c.height);
  im.close();
  return c.toDataURL("image/webp", 0.86);
}
// Only accept a unique exact title in the selected medium. Ambiguous years stay in the picker.
function exactHit(hits: Hit[], r: Hit) {
  const candidates = hits.filter(
    (x) =>
      (x.kind === r.kind ||
        (!!x.isbn && x.aliases?.includes(r.title.trim()))) &&
      (!r.year || !x.year || r.year === x.year) &&
      matches(x, r.title),
  );
  if (
    candidates[0]?.source === "网易云音乐" &&
    (!r.maker || candidates[0].maker !== r.maker)
  )
    return undefined;
  return candidates.length === 1 ? candidates[0] : bookChoice(candidates);
}
export function missing(h: Hit) {
  return [!h.cover && "封面", !h.summary && "简介"].filter(Boolean).join("和");
}
export function Editor({
  initial,
  close,
  save,
  del,
  focusNote,
}: {
  initial: Work;
  close: () => void;
  save: (w: Work) => Promise<void>;
  del?: () => void;
  focusNote: boolean;
}) {
  const [w, set] = useState(initial),
    [busy, B] = useState(false),
    [err, E] = useState(""),
    [hits, H] = useState<Hit[]>([]),
    [source, S] = useState("自动"),
    [previous, remember] = useState<Work>(),
    [results, showResults] = useState(false),
    [automatic, auto] = useState(localStorage.atlasAuto === "yes");
  const queued = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  function cancel() {
    clearTimeout(queued.current);
  }
  useEffect(() => cancel, []);
  const note = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (focusNote) note.current?.focus();
  }, []);
  const change = (p: Partial<Work>) => set((v) => ({ ...v, ...p }));
  const field = (k: keyof Work, name: string, ph = "", numeric = false) => (
    <label>
      {name}
      <input
        value={String(w[k] ?? "")}
        autoFocus={k === "title" && !focusNote}
        placeholder={ph}
        required={k === "title"}
        type={numeric ? "number" : "text"}
        min={0}
        step="any"
        max={k === "rating" ? 10 : undefined}
        onCompositionEnd={(e) => {
          const value = e.currentTarget.value;
          if (k === "title" && automatic && value.trim().length >= 2) {
            cancel();
            queued.current = setTimeout(
              () => lookup({ ...w, title: value, isbn: "" }),
              1050,
            );
          }
        }}
        onKeyDown={(e) => {
          if (
            k === "title" &&
            e.key === "Enter" &&
            !e.nativeEvent.isComposing
          ) {
            e.preventDefault();
            lookup();
          }
        }}
        onChange={(e) => {
          const value = e.target.value;
          change({
            [k]: value,
            ...(k === "title" && w.kind === "书籍" ? bookFields({}) : {}),
          });
          if (k === "title") {
            cancel();
            H([]);
            remember(undefined);
            showResults(false);
            E("");
            if (
              automatic &&
              value.trim().length >= 2 &&
              !(e.nativeEvent as InputEvent).isComposing
            )
              queued.current = setTimeout(
                () => lookup({ ...w, title: value, isbn: "" }),
                1050,
              );
          }
        }}
      />
    </label>
  );
  async function run(f: () => Promise<void>) {
    B(true);
    E("");
    try {
      await f();
    } catch (e) {
      E(msg(e));
    } finally {
      B(false);
    }
  }
  function lookup(record = w) {
    cancel();
    if (!record.title.trim() && !(record.kind === "书籍" && record.isbn))
      return;
    run(async () => {
      H([]);
      showResults(false);
      const query =
        record.kind === "书籍" &&
        record.isbn &&
        ["自动", "豆瓣读书"].includes(source)
          ? record.isbn
          : record.title;
      const h = await api.lookup(query, source, record.kind);
      H(h);
      if (!h.length) {
        E("没有找到匹配项，换个来源或用原名再试。");
        return;
      }
      const match =
        query !== record.title && h.length === 1 ? h[0] : exactHit(h, record);
      if (
        match &&
        (!record.cover ||
          !record.summary ||
          !/^(data:|atlas-cover:)/.test(record.cover))
      )
        await useHit(match, record, true);
      else showResults(true);
    });
  }
  async function useHit(hit: Hit, record = w, protect = false) {
    const h = await api.enrich(hit);
    if (
      protect &&
      /^(data:|atlas-cover:)/.test(record.cover) &&
      !record.coverSource
    ) {
      h.cover = record.cover;
      h.coverSource = "";
    }
    if (protect && record.summary && !record.summarySource) {
      h.summary = record.summary;
      h.summarySource = "";
    }
    const same =
      matches(hit, record.title) &&
      !(hit.isbn && hit.aliases?.includes(record.title.trim()));
    showResults(false);
    remember(record);
    set((old) => ({
      ...old,
      title: same ? record.title : h.title,
      kind: h.kind,
      ...bookFields(h),
      maker: h.maker || old.maker,
      year: h.year || old.year,
      alt:
        (same && clean(h.alt || "") === clean(record.title)
          ? h.title
          : h.alt || (same && h.title !== record.title ? h.title : "")) ||
        old.alt,
      cover: h.cover || old.cover,
      coverSource: h.cover ? h.coverSource || "" : old.coverSource,
      summary: h.summary || old.summary,
      summarySource: h.summary ? h.summarySource || "" : old.summarySource,
    }));
    if (missing(h))
      E("本站暂缺" + missing(h) + "，已保留原有内容，可换来源重试。");
  }
  return (
    <Modal title={del ? "编辑记录" : "添加作品"} close={close}>
      <form
        onPointerDown={cancel}
        onSubmit={(e) => {
          e.preventDefault();
          cancel();
          if (!busy && w.title.trim())
            run(() =>
              save({
                ...w,
                title: w.title.trim(),
                updated: Date.now(),
                demo: false,
              }),
            );
        }}
      >
        <fieldset disabled={busy}>
          <div className="editor">
            <div className="pick">
              <Cover w={w} />
              {w.coverSource && <small>封面 · {w.coverSource}</small>}

              <label className="btn glass">
                <ImagePlus />
                本地上传
                <input
                  hidden
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file)
                      run(async () =>
                        change({
                          cover: await compress(file),
                          coverSource: "",
                        }),
                      );
                  }}
                />
              </label>
              {w.cover && (
                <button
                  type="button"
                  onClick={() => change({ cover: "", coverSource: "" })}
                >
                  移除封面
                </button>
              )}
              <button
                type="button"
                className="glass"
                onClick={() =>
                  run(async () => {
                    const file = await api.attach();
                    if (file) change({ file });
                  })
                }
              >
                <FolderOpen />
                {w.file ? "更换文件" : "关联文件"}
              </button>
              {w.file && (
                <small className="path">
                  {w.file}
                  <button type="button" onClick={() => change({ file: "" })}>
                    取消关联
                  </button>
                </small>
              )}
            </div>
            <div className="fields">
              <div className="full lookup">
                {field("title", "作品名称 *", "输入名称即可保存")}
                <Choice
                  value={source}
                  options={[
                    "自动",
                    "3DM游戏",
                    "猫眼",
                    "微信读书",
                    "豆瓣读书",
                    "网易云音乐",
                    "Bangumi",
                    "Steam",
                    "Open Library",
                    "Wikidata",
                  ]}
                  set={(s) => {
                    cancel();
                    if (["微信读书", "豆瓣读书", "Open Library"].includes(s))
                      change({ kind: "书籍" });
                    if (s === "3DM游戏" || s === "Steam")
                      change({ kind: "游戏" });
                    if (s === "网易云音乐") change({ kind: "音乐" });
                    if (s === "猫眼" && w.kind !== "动漫")
                      change({ kind: "影视" });
                    S(s);
                    H([]);
                    showResults(false);
                  }}
                />
                <button
                  type="button"
                  disabled={!w.title.trim() && !(w.kind === "书籍" && w.isbn)}
                  className="primary"
                  onClick={() => lookup()}
                >
                  {busy ? <LoaderCircle /> : <Search />}获取封面和简介
                </button>
              </div>
              <div className="full matchInfo">
                <label>
                  <input
                    type="checkbox"
                    checked={automatic}
                    onChange={(e) => {
                      auto(e.target.checked);
                      localStorage.atlasAuto = e.target.checked ? "yes" : "no";
                    }}
                  />
                  输入后自动联网匹配
                </label>
                {busy ? (
                  <small>正在处理…</small>
                ) : (
                  <>
                    {previous && (
                      <button
                        type="button"
                        onClick={() => {
                          const {
                            cover,
                            coverSource,
                            summary,
                            summarySource,
                            kind,
                            title,
                            maker,
                            year,
                            alt,
                          } = previous;
                          change({
                            ...bookFields(previous),
                            cover,
                            coverSource,
                            summary,
                            summarySource,
                            kind,
                            title,
                            maker,
                            year,
                            alt,
                          });
                          remember(undefined);
                          E("");
                        }}
                      >
                        撤销匹配
                      </button>
                    )}
                    {!results && hits.length > 0 && (
                      <button type="button" onClick={() => showResults(true)}>
                        换一个结果
                      </button>
                    )}
                  </>
                )}
              </div>
              {err && (
                <small className="full" role="alert">
                  {err}
                </small>
              )}
              {results && hits.length > 0 && (
                <div className="hits full">
                  {hits.map((h, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => run(() => useHit(h))}
                    >
                      {h.title}{" "}
                      <small>
                        {h.alt} {h.kind} {h.hint} {h.year} {h.maker}{" "}
                        {edition(h)} {h.source}{" "}
                        {source === "Wikidata" ? h.summary : ""}
                      </small>
                    </button>
                  ))}
                  <button type="button" onClick={() => showResults(false)}>
                    收起
                  </button>
                </div>
              )}
              <label>
                类型
                <Choice
                  value={w.kind}
                  set={(kind) => {
                    change({ kind });
                    S("自动");
                    showResults(false);
                    H([]);
                  }}
                  options={kinds}
                />
              </label>
              <label>
                体验状态
                <Choice
                  value={w.status}
                  set={(status) => change({ status })}
                  options={statuses}
                />
              </label>
              <label className="full">
                作品简介{w.summarySource && "　·　" + w.summarySource}
                <textarea
                  className="blurb"
                  placeholder="联网匹配后自动填入宣传文案或网站简介"
                  value={w.summary}
                  onChange={(e) =>
                    change({ summary: e.target.value, summarySource: "" })
                  }
                />
              </label>
              {w.kind === "书籍" && (
                <>
                  {field("isbn", "ISBN", "可直接按书号匹配")}
                  {field("publisher", "出版社")}
                  {field("translator", "译者")}
                </>
              )}
              {field("maker", "创作者", "作者、导演或工作室")}
              {field("year", "发行年份")}
              {field("alt", "原名 / 别名")}
              {field("when", "体验时间", "2026-12、大学期间…")}
              {field("rating", "个人评分", "0 ~ 10", true)}
              {field("hours", "时长（小时）", "可留空", true)}
              {field("tags", "标签", "用顿号或逗号分隔")}
              {field("collection", "收藏夹", "输入收藏夹名称")}
              <label className="full">
                随手记
                <textarea
                  placeholder="想留下的感受、摘录或进度…"
                  ref={note}
                  value={w.note}
                  onChange={(e) => change({ note: e.target.value })}
                />
              </label>
            </div>
          </div>
        </fieldset>
        <footer>
          {del && (
            <button className="danger" type="button" onClick={del}>
              <Trash2 />
              删除记录
            </button>
          )}
          <i />
          <button type="button" onClick={close}>
            取消
          </button>
          <button disabled={busy || !w.title.trim()} className="primary">
            保存
          </button>
        </footer>
      </form>
    </Modal>
  );
}
export function Relate({
  d,
  w,
  close,
  save,
}: {
  d: Library;
  w: Work;
  close: () => void;
  save: (links: Link[]) => Promise<void>;
}) {
  const [q, Q] = useState(""),
    [reason, R] = useState(""),
    [target, T] = useState(""),
    [err, E] = useState("");
  const rel = related(d, w);
  const choices = d.works.filter(
    (x) =>
      x !== w &&
      !rel.some((y) => y.work === x) &&
      clean(x.title).includes(clean(q)),
  );
  const b = choices.find((x) => x.id === target) || choices[0];
  const submit = (l: Link[]) => save(l).catch((e) => E(msg(e)));
  return (
    <Modal title={"关联作品 · " + w.title} close={close}>
      {rel.map(({ work, link }) => (
        <div className="setting" key={work.id}>
          {work.title}
          <small>{link.reason}</small>
          <button onClick={() => submit(d.links.filter((x) => x !== link))}>
            解除关联
          </button>
        </div>
      ))}
      <div className="row">
        <input
          placeholder="按名称查找"
          value={q}
          onChange={(e) => Q(e.target.value)}
        />
        <select value={b?.id || ""} onChange={(e) => T(e.target.value)}>
          {!b && <option>没有可关联的作品</option>}
          {choices.map((x) => (
            <option key={x.id} value={x.id}>
              {x.title} · {x.kind} {x.year}
            </option>
          ))}
        </select>
      </div>
      <input
        value={reason}
        onChange={(e) => R(e.target.value)}
        placeholder="关联原因，例如时间循环、同名改编…"
      />
      {err && <p role="alert">{err}</p>}
      <footer>
        <button onClick={close}>关闭</button>
        <button
          className="primary"
          disabled={!b}
          onClick={() =>
            submit([
              ...d.links,
              { a: w.id, b: b.id, reason: reason.trim() || "相关作品" },
            ])
          }
        >
          建立关联
        </button>
      </footer>
    </Modal>
  );
}
