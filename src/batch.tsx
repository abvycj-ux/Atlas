import { useEffect, useMemo, useRef, useState } from "react";
import {
  Search,
  Upload,
  FolderOpen,
  Gamepad2,
  BookOpen,
  Film,
  Tv,
  Music,
  Ellipsis,
  CircleHelp,
  Sparkles,
} from "lucide-react";
import {
  Hit,
  Work,
  kinds,
  tones,
  statuses,
  blank,
  clean,
  api,
  msg,
} from "./model";
import { Modal, Choice, missing } from "./forms";
import { bookChoice, bookFields, edition } from "./model";
import { matches as titleMatches, identity } from "../desktop/titles.mjs";

const unknown = "待识别";
const incomplete = (r: Hit) => r.kind === unknown || !!missing(r);
const icons = [Gamepad2, BookOpen, Film, Tv, Music, Ellipsis];
const key = (h: Hit) =>
  h.kind +
  ":" +
  identity(h.title, h.kind) +
  (h.kind === unknown && h.year ? ":" + h.year : "");
type Row = Hit & {
  checked: boolean;
  result?: string;
  override?: boolean;
  candidates?: Hit[];
};
const reset = {
  ...bookFields({}),
  result: "",
  cover: "",
  summary: "",
  alt: "",
  maker: "",
  coverSource: "",
  summarySource: "",
  candidates: undefined,
};
function classify(row: Row, hits: Hit[]) {
  const exact = hits.filter(
    (h) =>
      (row.kind === unknown || row.kind === h.kind) &&
      titleMatches(h, row.title) &&
      (!row.year || !h.year || h.year === row.year),
  );
  const dated = row.year ? exact.filter((h) => h.year === row.year) : [];
  const matches = dated.length ? dated : exact;
  const types = [...new Set(matches.map((h) => h.kind))];
  const kind = types.length === 1 ? types[0] : row.kind;
  if (
    matches.length === 1 &&
    matches[0].source === "网易云音乐" &&
    (!row.maker || row.maker !== matches[0].maker)
  )
    return { kind, hit: undefined, result: "请核对歌手和版本" };
  const result =
    types.length > 1
      ? "多种类型 · " + types.join(" / ")
      : matches.length > 1
        ? "请选择版本"
        : !matches.length
          ? hits.length
            ? "找到相近作品，请选择"
            : "未找到"
          : "";
  return {
    kind,
    result,
    hit: matches.length === 1 ? matches[0] : bookChoice(matches),
  };
}
export function Batch({
  repair = false,
  works,
  close,
  save,
}: {
  repair?: boolean;
  works: Work[];
  close: () => void;
  save: (w: Work[]) => Promise<void>;
}) {
  const [kind, K] = useState("自动分类"),
    [status, S] = useState("已完成"),
    [input, I] = useState<string>(() => localStorage.atlasDraft || ""),
    [rows, R] = useState<Row[]>(() =>
      repair ? works.map((w) => ({ ...w, checked: true })) : [],
    ),
    [err, E] = useState(""),
    [busy, B] = useState(false),
    [progress, P] = useState(""),
    [filter, F] = useState("全部"),
    [open, A] = useState<number>(),
    [attempted, setAttempted] = useState(false);
  const stopped = useRef(false);
  useEffect(
    () => () => {
      stopped.current = true;
    },
    [],
  );
  const known = useMemo(() => new Set(works.map(key)), [works]);
  function dedup(list: Row[]) {
    if (repair) return list;
    const seen = new Set(known);
    return list.map((r) => {
      const id = key(r);
      if (!r.checked) return r;
      if (seen.has(id) && !r.override) return { ...r, checked: false };
      seen.add(id);
      return r;
    });
  }
  function edit(i: number, patch: Partial<Row>, syncDuplicates = false) {
    R((all) => {
      const next = all.slice();
      next[i] = { ...next[i], ...patch };
      if (!repair && key(next[i]) !== key(all[i])) {
        if (
          syncDuplicates &&
          all[i].kind === unknown &&
          patch.kind &&
          patch.kind !== unknown
        ) {
          const previous = key(all[i]);
          for (const [j, other] of all.entries()) {
            if (!other.checked && !other.override && key(other) === previous)
              next[j] = { ...other, ...patch };
          }
        }
        next[i].override = false;
        if (!all[i].checked && !all[i].override) next[i].checked = true;
        return dedup(next);
      }
      return next;
    });
  }
  const first = new Map<string, number>();
  rows.forEach((r, i) => {
    const id = key(r),
      prev = first.get(id);
    if (prev === undefined || (!rows[prev].checked && r.checked))
      first.set(id, i);
  });
  const dup = rows.map((r, i) => known.has(key(r)) || first.get(key(r)) !== i);
  const review = rows.map(
    (r, i) =>
      (!dup[i] || r.checked) &&
      (r.kind === unknown || (attempted && incomplete(r))),
  );
  const pending = review.filter(Boolean).length;
  const index = rows
    .map((_, i) => i)
    .filter(
      (i) => filter === "全部" || (filter === "待确认" ? review[i] : dup[i]),
    );
  const selected = rows.filter((r) => r.checked && r.title.trim());
  const visible = new Set(index);
  const visibleCount = index.filter(
    (i) => rows[i].checked && rows[i].title.trim(),
  ).length;
  const count = selected.length;
  const remaining = selected.filter(incomplete).length;
  const changes = repair
    ? rows.flatMap((r, i) => {
        const w = works[i];
        if (!r.checked || (r.cover === w.cover && r.summary === w.summary))
          return [];
        return [
          {
            ...w,
            ...bookFields(r),
            cover: r.cover || w.cover,
            coverSource: r.coverSource || "",
            summary: r.summary || w.summary,
            summarySource: r.summarySource || "",
          },
        ];
      })
    : [];
  async function apply(i: number, r: Row, hit: Hit) {
    const h = await api.enrich(hit);
    if (stopped.current) return;
    if (repair) {
      const original = works[i],
        cover = original.cover || h.cover || "",
        summary = original.summary.trim() ? original.summary : h.summary || "";
      const absent = missing({ ...r, cover, summary });
      edit(i, {
        ...bookFields(
          original.kind === "书籍" && h.kind === "书籍"
            ? {
                publisher: original.publisher || h.publisher,
                translator: original.translator || h.translator,
                isbn: original.isbn || h.isbn,
              }
            : original,
        ),
        cover,
        summary,
        coverSource: original.cover ? original.coverSource : h.coverSource,
        summarySource: original.summary.trim()
          ? original.summarySource
          : h.summarySource,
        checked: true,
        result: absent ? "缺少" + absent : "已匹配",
      });
      return;
    }
    const same = key(r) === key(h) && (!r.year || !h.year || r.year === h.year);
    const cover = h.cover || (same ? r.cover : "");
    const summary = h.summary || (same ? r.summary : "");
    const absent = missing({ ...r, cover, summary });
    edit(i, {
      ...reset,
      ...h,
      year: h.year || (same || clean(r.title) === clean(h.title) ? r.year : ""),
      cover,
      coverSource: h.cover ? h.coverSource : same ? r.coverSource : "",
      summary,
      summarySource: h.summary ? h.summarySource : same ? r.summarySource : "",
      hint: hit.source || "联网匹配",
      result: absent ? "缺少" + absent : "已匹配",
    });
  }
  async function query(r: Row) {
    return api.lookup(
      r.kind === "书籍" && r.isbn ? r.isbn : r.title,
      r.kind === unknown ? "跨类别" : "自动",
      r.kind,
    );
  }
  async function find(i: number, chosen?: Hit) {
    const r = rows[i];
    if (open === i && !chosen) {
      A(undefined);
      return;
    }
    B(true);
    E("");
    A(undefined);
    stopped.current = false;
    try {
      if (chosen) {
        await apply(i, r, chosen);
        return;
      }
      const hits = r.candidates?.length ? r.candidates : await query(r);
      const { hit } = classify(r, hits);
      if (hit && !r.result) await apply(i, r, hit);
      else if (hits.length) {
        edit(i, { candidates: hits });
        A(i);
      } else edit(i, { result: "未找到，可修改标题重试" });
    } catch (e) {
      E(msg(e));
    } finally {
      B(false);
    }
  }
  async function run(list: Row[]) {
    const todo = list
      .map((r, i) => ({ r, i }))
      .filter(({ r }) => r.checked && r.title.trim() && incomplete(r));
    if (!todo.length) return;
    setAttempted(true);
    stopped.current = false;
    B(true);
    A(undefined);
    E("");
    const cache = new Map<string, Hit[]>();
    const resolved = new Set(known);
    for (const r of list) if (r.checked && !incomplete(r)) resolved.add(key(r));
    for (const [n, { r, i }] of todo.entries()) {
      if (stopped.current) break;
      P(
        (repair ? "补全 " : "识别作品与资料 ") +
          (n + 1) +
          " / " +
          todo.length +
          "　" +
          r.title,
      );
      try {
        const hits = cache.get(key(r)) || (await query(r));
        cache.set(key(r), hits);
        if (stopped.current) break;
        const { kind, hit, result } = classify(r, hits);
        const hint = r.kind !== kind ? hit?.source || "联网识别" : r.hint;
        const identified = { ...r, kind };
        const canonical = hit ? key(hit) : key(identified);
        const skip =
          !repair &&
          !r.override &&
          (resolved.has(key(identified)) || resolved.has(canonical));
        edit(
          i,
          {
            kind,
            hint,
            candidates: hits,
            result,
            ...(skip ? { checked: false, title: hit?.title || r.title } : {}),
          },
          true,
        );
        resolved.add(key(identified));
        resolved.add(canonical);
        if (hit && !skip) await apply(i, identified, hit);
      } catch {
        edit(i, { result: "请求失败，可重试" });
      }
      if (n < todo.length - 1 && !stopped.current)
        await new Promise((resolve) => setTimeout(resolve, 400));
    }
    P("");
    B(false);
  }
  async function prepare(mode: "scan" | "local" | "online") {
    const scan = mode === "scan";
    setAttempted(false);
    A(undefined);
    E("");
    F("全部");
    B(true);
    try {
      stopped.current = false;
      const list = scan ? await api.scan() : await api.parseList(input, kind);
      if (stopped.current) return;
      if (!list.length) {
        E(
          scan
            ? "没有选择目录或未找到可导入的文件。"
            : "未找到作品名，请每行输入一个名称。",
        );
        return;
      }
      const ready = dedup(list.map((x) => ({ ...x, checked: true })));
      R(ready);
      S(scan ? "想体验" : "已完成");
      if (mode === "online") await run(ready);
    } catch (e) {
      E(msg(e));
    } finally {
      B(false);
    }
  }
  async function submit() {
    if (busy) return;
    B(true);
    const batch = crypto.randomUUID(),
      t = Date.now();
    try {
      if (repair) {
        await save(changes);
        return;
      }
      await save(
        selected.map((r, i) => ({
          ...blank(r.kind === unknown ? "其他" : r.kind),
          ...bookFields(r),
          maker: r.maker || "",
          alt: r.alt || "",
          summary: r.summary || "",
          summarySource: r.summarySource || "",
          coverSource: r.coverSource || "",
          year: r.year || "",
          cover: r.cover || "",
          title: r.title.trim(),
          file: r.file || "",
          added: t - i,
          updated: t - i,
          status,
          batch,
        })),
      );
      if (!rows.some((r) => r.file)) localStorage.removeItem("atlasDraft");
    } catch (e) {
      E(msg(e));
    } finally {
      B(false);
    }
  }
  const allChecked = index.length > 0 && index.every((i) => rows[i].checked);
  function selectVisible() {
    const ids = new Set(index);
    R(
      rows.map((r, i) =>
        ids.has(i) ? { ...r, checked: !allChecked, override: true } : r,
      ),
    );
  }
  const unresolved = selected.filter((r) => r.kind === unknown).length;

  return (
    <Modal title={repair ? "补全缺失资料" : "批量导入"} close={close}>
      {!rows.length ? (
        <>
          <p>每行一个作品名。使用国内资料源自动分类、匹配封面和简介。</p>
          <textarea
            autoFocus
            aria-label="作品清单"
            className="bulk"
            disabled={busy}
            value={input}
            onKeyDown={(e) => {
              if (
                e.ctrlKey &&
                e.key === "Enter" &&
                !e.nativeEvent.isComposing &&
                input.trim() &&
                !busy
              ) {
                e.preventDefault();
                prepare("online");
              }
            }}
            onChange={(e) => {
              I(e.target.value);
              localStorage.atlasDraft = e.target.value;
            }}
            placeholder={"星际拓荒\n盗梦空间\n葬送的芙莉莲\n三体 (2008)"}
          />
          <div className="batchOptions">
            <small>
              可附年份或类型来区分同名作品。确认导入前不会写入馆藏。
            </small>
            <small>Ctrl + Enter 识别</small>
          </div>
          <footer>
            <button
              className="glass"
              disabled={busy}
              onClick={() => prepare("scan")}
            >
              <FolderOpen />
              {busy ? "正在整理…" : "扫描本地文件夹"}
            </button>
            <i />
            <Choice options={["自动分类", ...kinds]} value={kind} set={K} />
            <button
              disabled={!input.trim() || busy}
              onClick={() => prepare("local")}
            >
              仅本地预览
            </button>
            <button
              className="primary"
              disabled={!input.trim() || busy}
              onClick={() => prepare("online")}
            >
              <Sparkles />
              识别并预览
            </button>
          </footer>
          <small>清单草稿保存在本机。扫描文件夹只关联路径，默认不联网。</small>
        </>
      ) : (
        <>
          {repair && (
            <p>仅补充空缺的封面或简介。取消勾选不合适的作品，再保存。</p>
          )}
          <div className="bulkMatch">
            {progress ? (
              <>
                <small role="status">{progress}</small>
                <button
                  onClick={() => {
                    stopped.current = true;
                    P("正在停止…");
                  }}
                >
                  停止
                </button>
              </>
            ) : (
              <>
                {!repair && (
                  <div className="batchTabs">
                    {["全部", "待确认", "重名"].map((name, j) => (
                      <button
                        key={name}
                        aria-pressed={filter === name}
                        onClick={() => {
                          F(name);
                          A(undefined);
                        }}
                      >
                        {name}{" "}
                        <span>
                          {
                            [rows.length, pending, dup.filter(Boolean).length][
                              j
                            ]
                          }
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                {repair && <small>按名称和类型联网匹配</small>}
                <div className="batchTools">
                  {!repair && attempted && !!count && (
                    <small role="status">
                      资料齐全 {count - remaining} / {count}
                    </small>
                  )}
                  {(repair || !!remaining) && (
                    <button
                      className="glass"
                      disabled={busy || !remaining}
                      onClick={() => run(rows)}
                    >
                      <Sparkles />
                      {repair
                        ? "补全所选封面和简介"
                        : attempted
                          ? "重试未完成项"
                          : "联网识别并补全"}
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
          <fieldset disabled={busy}>
            <div className="rows importList" key={filter}>
              {!index.length && <p>没有{filter}的作品</p>}
              {index.map((i) => {
                const r = rows[i],
                  k = kinds.indexOf(r.kind),
                  Icon = icons[k] || CircleHelp;
                return (
                  <div key={i} className="importEntry">
                    <div className="row" title={r.file}>
                      <input
                        type="checkbox"
                        aria-label={"选择" + r.title}
                        checked={r.checked}
                        onChange={() =>
                          edit(i, { checked: !r.checked, override: true })
                        }
                      />
                      {r.cover ? (
                        <img
                          loading="lazy"
                          className="mini"
                          src={
                            r.cover.startsWith("atlas-cover:")
                              ? r.cover + "?mini"
                              : r.cover
                          }
                          alt=""
                        />
                      ) : (
                        <span
                          className="kindMark"
                          style={{ color: tones[k] || "#f0be77" }}
                        >
                          <Icon />
                        </span>
                      )}
                      <div className="rowName">
                        <input
                          readOnly={repair}
                          aria-label={"作品名 " + (i + 1)}
                          value={r.title}
                          onChange={(e) => {
                            A(undefined);
                            edit(i, {
                              ...reset,
                              title: e.target.value,
                              year: "",
                              ...(r.hint &&
                              [
                                "Bangumi",
                                "Steam",
                                "Wikidata",
                                "Open Library",
                                "联网识别",
                              ].includes(r.hint)
                                ? { kind: unknown, hint: "" }
                                : {}),
                            });
                          }}
                        />
                        <small title={edition(r) || r.file}>
                          {!repair && dup[i] && (
                            <b>
                              {known.has(key(r)) ? "已在馆藏" : "本批重名"}　
                            </b>
                          )}
                          {[r.hint, r.result, r.year, r.maker, edition(r)]
                            .filter(Boolean)
                            .join(" · ") ||
                            (r.kind === unknown
                              ? "可联网识别或手动选择类型"
                              : "")}
                        </small>
                        {r.summary && (
                          <details className="batchSummary">
                            <summary aria-label={"查看简介 " + r.title}>
                              {r.summary}
                            </summary>
                          </details>
                        )}
                      </div>
                      {repair ? (
                        <small>{r.kind}</small>
                      ) : (
                        <select
                          aria-label={"分类 " + (i + 1)}
                          value={r.kind}
                          className={k < 0 ? "pending" : ""}
                          onChange={(e) => {
                            A(undefined);
                            edit(i, {
                              ...reset,
                              kind: e.target.value,
                              hint:
                                e.target.value === unknown ? "" : "手动指定",
                            });
                          }}
                        >
                          {[unknown, ...kinds].map((x) => (
                            <option key={x}>{x}</option>
                          ))}
                        </select>
                      )}
                      <button
                        disabled={!r.title.trim()}
                        onClick={() => find(i)}
                      >
                        <Search />
                        {open === i
                          ? "收起结果"
                          : r.candidates?.length && r.result
                            ? "选择版本"
                            : r.cover || r.maker
                              ? "重新匹配"
                              : "联网匹配"}
                      </button>
                    </div>
                    {open === i && (
                      <div className="hits">
                        {r.candidates?.map((h, j) => (
                          <button key={j} onClick={() => find(i, h)}>
                            {h.title}{" "}
                            <small>
                              {h.kind} {h.hint} {h.year} {h.maker} {h.alt}{" "}
                              {edition(h)} {h.source}
                            </small>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </fieldset>
          {!repair && (
            <div className="batchOptions">
              <small>
                {unresolved
                  ? unresolved + " 项待识别，直接导入将归入「其他」"
                  : "同类型同名的作品默认跳过，可手动勾选。"}
              </small>
              <select
                value=""
                aria-label="修改已选作品的分类"
                disabled={busy || !visibleCount}
                onChange={(e) => {
                  const value = e.target.value;
                  A(undefined);
                  R(
                    dedup(
                      rows.map((r, i) =>
                        visible.has(i) && r.checked && r.kind !== value
                          ? {
                              ...r,
                              ...reset,
                              kind: value,
                              hint: "手动指定",
                              override: false,
                            }
                          : r,
                      ),
                    ),
                  );
                }}
              >
                <option value="" disabled>
                  {filter === "全部" ? "已选" : "当前已选"} {visibleCount}{" "}
                  项改为…
                </option>
                {kinds.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </div>
          )}
          <footer>
            <button disabled={busy} onClick={() => (repair ? close() : R([]))}>
              {repair ? "取消" : "返回"}
            </button>
            <button disabled={busy || !index.length} onClick={selectVisible}>
              {allChecked ? "全不选" : "全选"}
              {filter === "全部" ? "" : "当前页"}
            </button>
            <i />
            {repair ? (
              <button
                className="primary"
                disabled={!changes.length || busy}
                onClick={submit}
              >
                保存更新 {changes.length} 项
              </button>
            ) : (
              <>
                统一状态
                <Choice value={status} set={S} options={statuses} />
                <button
                  className="primary"
                  disabled={!count || busy}
                  onClick={submit}
                >
                  <Upload />
                  导入 {count} 项
                </button>
              </>
            )}
          </footer>
        </>
      )}
      {err && <p role="alert">{err}</p>}
    </Modal>
  );
}
