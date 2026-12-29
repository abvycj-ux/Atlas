import { useEffect, useRef, useState } from "react";
import {
  Sparkles,
  ExternalLink,
  Settings2,
  ArrowLeftRight,
  LoaderCircle,
} from "lucide-react";
import { api, msg, Library, Link, Work, AIConfig } from "./model";
import { Modal, Cover } from "./forms";

const official = "https://api.deepseek.com";
function useConfig() {
  const [config, set] = useState<AIConfig>(),
    [error, fail] = useState("");
  useEffect(() => {
    api
      .ai("status")
      .then(set)
      .catch((e) => fail(msg(e)));
  }, []);
  return { config, set, error, fail };
}
function Connection({
  current,
  done,
  back,
}: {
  current: ReturnType<typeof useConfig>;
  done?: () => void;
  back?: () => void;
}) {
  const { config, set, error, fail } = current;
  const [url, U] = useState(config?.url || official),
    [model, M] = useState(config?.model || "deepseek-flash"),
    [busy, B] = useState(false),
    [note, N] = useState("");
  const key = useRef<HTMLInputElement>(null);
  const custom = url !== official;
  async function run(remove = false) {
    if (busy) return;
    fail("");
    N("");
    B(true);
    try {
      if (remove) {
        await api.ai("clear");
        const next = await api.ai("status");
        set(next);
        U(next.url);
        M(next.model);
        N("已移除本机配置");
        return;
      }
      const next = await api.ai("connect", {
        url,
        model: model.trim(),
        key: key.current?.value || "",
      });
      set(next);
      U(next.url);
      M(next.model);
      N("测试通过，配置已加密保存");
      done?.();
    } catch (e) {
      fail(msg(e));
    } finally {
      B(false);
      if (key.current) key.current.value = "";
    }
  }
  return (
    <form
      className="aiConfig"
      onSubmit={(e) => {
        e.preventDefault();
        run();
      }}
    >
      <div className="row">
        <Sparkles />
        AI 关联 <small>{config?.ready ? "已配置" : "未配置"}</small>
        <i />
        {!custom && (
          <button
            type="button"
            onClick={() => api.ai("open").catch((e) => fail(msg(e)))}
          >
            获取 DeepSeek API Key <ExternalLink />
          </button>
        )}
      </div>
      <fieldset disabled={busy}>
        <label>
          模型
          <input
            aria-label="AI 模型"
            value={model}
            onChange={(e) => M(e.target.value)}
            list="aiModels"
            required
          />
        </label>
        <datalist id="aiModels">
          <option value="deepseek-flash" />
          <option value="deepseek-v4-pro" />
        </datalist>
        <label>
          API Key
          <input
            ref={key}
            aria-label="AI API Key"
            type="password"
            autoComplete="off"
            spellCheck={false}
            maxLength={512}
            placeholder={
              config?.ready && config.url === url
                ? "已保存，留空沿用"
                : "粘贴密钥"
            }
          />
        </label>
      </fieldset>
      <details open={(config?.ready && config.url !== official) || undefined}>
        <summary>接口地址 · {custom ? "自定义" : "DeepSeek 官方"}</summary>
        <input
          aria-label="AI 接口地址"
          value={url}
          disabled={busy}
          onChange={(e) => {
            U(e.target.value);
            if (key.current) key.current.value = "";
          }}
          required
        />
        <small>
          兼容 Chat Completions 的服务根地址，可带 /v1。本机服务可留空密钥。
        </small>
      </details>
      <small>
        测试只发送固定格式示例。测试和分析都会调用服务，可能产生费用。
      </small>
      {note && <small role="status">{note}</small>}
      {error && <small role="alert">{error}</small>}
      <div className="row">
        {back && (
          <button type="button" disabled={busy} onClick={back}>
            返回
          </button>
        )}
        {(config?.ready || (!config && error)) && (
          <button type="button" onClick={() => run(true)} disabled={busy}>
            移除配置
          </button>
        )}
        <i />
        <button className="primary" disabled={busy}>
          {busy ? "正在测试…" : "测试并保存"}
        </button>
      </div>
    </form>
  );
}
export function AISettings() {
  const current = useConfig();
  return current.config || current.error ? (
    <Connection current={current} />
  ) : null;
}
type Suggestion = Link & { checked: boolean };
export function Discover({
  d,
  focus,
  close,
  save,
}: {
  d: Library;
  focus?: Work;
  close: () => void;
  save: (links: Link[]) => Promise<void>;
}) {
  const cfg = useConfig(),
    { config } = cfg;
  const works = d.works.filter((w) => !w.demo),
    byId = new Map(works.map((w) => [w.id, w]));
  const [editing, edit] = useState(false),
    [summary, S] = useState(false),
    [mode, M] = useState("all"),
    [busy, B] = useState(false),
    [saving, saveBusy] = useState(false),
    [rows, R] = useState<Suggestion[]>(),
    [error, E] = useState(""),
    [q, Q] = useState(""),
    [picked, P] = useState(() => new Set(works.map((w) => w.id)));
  const chosen = rows?.filter((x) => x.checked) || [];
  const filtered = works.filter((w) =>
    (w.title + w.maker + w.kind).toLowerCase().includes(q.trim().toLowerCase()),
  );
  const change = (idx: number, patch: Partial<Suggestion>) =>
    R((prev) => prev?.map((x, i) => (idx === i ? { ...x, ...patch } : x)));
  const toggle = (items: Work[], add: boolean) =>
    P((prev) => {
      const next = new Set(prev);
      for (const w of items)
        if (w.id !== focus?.id) add ? next.add(w.id) : next.delete(w.id);
      return next;
    });
  async function analyze() {
    if (!config?.ready || busy) return;
    E("");
    B(true);
    try {
      const links = await api.ai("suggest", {
        url: config.url,
        model: config.model,
        ids: [...picked],
        focus: focus?.id,
        summary,
        mode,
      });
      R(links.map((l) => ({ ...l, checked: false })));
    } catch (e) {
      E(msg(e));
    } finally {
      B(false);
    }
  }
  async function apply() {
    saveBusy(true);
    E("");
    try {
      await save(
        chosen.map(({ a, b, reason }) => ({ a, b, reason: reason.trim() })),
      );
    } catch (e) {
      E(msg(e));
      saveBusy(false);
    }
  }
  const exit = () => {
    if (saving) return;
    if (busy || editing || !config?.ready) api.ai("cancel").catch(() => {});
    close();
  };
  const title = focus ? "围绕《" + focus.title + "》" : "在所选作品之间";
  return (
    <Modal close={exit} title="AI 发现关联">
      <section className="aiDiscover">
        {!config && !cfg.error ? (
          <small>正在读取配置…</small>
        ) : editing || !config?.ready ? (
          <Connection
            current={cfg}
            done={() => edit(false)}
            back={config?.ready ? () => edit(false) : undefined}
          />
        ) : works.length < 2 || focus?.demo ? (
          <p>请先添加至少两部个人作品。示例馆藏不参与分析。</p>
        ) : rows ? (
          <>
            <div className="row">
              <strong>找到 {rows.length} 条新建议</strong>
              <i />
              <small>请核对事实，理由可直接修改</small>
            </div>
            <div className="aiList">
              {rows.map(({ a, b, reason, checked }, i) => {
                const left = byId.get(a)!,
                  right = byId.get(b)!;
                return (
                  <div className="aiPair" key={i}>
                    <input
                      type="checkbox"
                      checked={checked}
                      aria-label={"采纳建议 " + (i + 1)}
                      onChange={() => change(i, { checked: !checked })}
                    />
                    <div
                      className="aiCovers"
                      onClick={() => change(i, { checked: !checked })}
                    >
                      <Cover w={left} />
                      <ArrowLeftRight />
                      <Cover w={right} />
                    </div>
                    <div>
                      <button
                        className="aiTitles"
                        onClick={() => change(i, { checked: !checked })}
                      >
                        <span>
                          {left.title}{" "}
                          <small>
                            {left.kind} {left.year}
                          </small>
                        </span>
                        <span>
                          {right.title}{" "}
                          <small>
                            {right.kind} {right.year}
                          </small>
                        </span>
                      </button>
                      <textarea
                        aria-label={"关联理由 " + (i + 1)}
                        rows={2}
                        maxLength={150}
                        value={reason}
                        onChange={(e) => change(i, { reason: e.target.value })}
                      />
                    </div>
                  </div>
                );
              })}
              {!rows.length && (
                <p>没有找到合适的新关联。可以扩大选取范围或加入简介再试。</p>
              )}
            </div>
            <footer>
              <button
                disabled={saving}
                onClick={() => {
                  R(undefined);
                  E("");
                }}
              >
                返回选择
              </button>
              {!!rows.length && (
                <button
                  disabled={saving}
                  onClick={() =>
                    R(
                      rows.map((x) => ({
                        ...x,
                        checked: chosen.length !== rows.length,
                      })),
                    )
                  }
                >
                  {chosen.length === rows.length ? "全不选" : "全选"}
                </button>
              )}
              <i />
              <button
                className="primary"
                disabled={
                  saving ||
                  !chosen.length ||
                  chosen.some((x) => !x.reason.trim())
                }
                onClick={apply}
              >
                建立 {chosen.length} 条关联
              </button>
            </footer>
          </>
        ) : (
          <>
            <div className="row aiScope">
              <strong>{title}寻找关联</strong>
              <i />
              <button disabled={busy} onClick={() => edit(true)}>
                <Settings2 />
                {config.model}
              </button>
            </div>
            <fieldset disabled={busy}>
              <div className="row">
                <input
                  placeholder="搜索标题、创作者或类型"
                  aria-label="筛选参与分析的作品"
                  value={q}
                  onChange={(e) => Q(e.target.value)}
                />
                <button
                  onClick={() =>
                    q
                      ? P(
                          new Set([
                            ...filtered.map((w) => w.id),
                            ...(focus ? [focus.id] : []),
                          ]),
                        )
                      : toggle(filtered, true)
                  }
                >
                  {q ? "仅选结果" : "全选"}
                </button>
                <button onClick={() => toggle(filtered, false)}>
                  {q ? "取消结果" : "全不选"}
                </button>
              </div>
              <div className="aiWorks">
                {filtered.map((w) => (
                  <label key={w.id} title={w.title + " · " + w.maker}>
                    <input
                      type="checkbox"
                      disabled={focus?.id === w.id}
                      checked={picked.has(w.id)}
                      onChange={(e) => toggle([w], e.target.checked)}
                    />
                    <Cover w={w} />
                    <span>
                      {w.title}
                      <small>
                        {w.kind}　{w.year}　{w.maker}
                      </small>
                    </span>
                  </label>
                ))}
                {!filtered.length && <small>没有匹配的作品</small>}
              </div>
              <div className="row">
                <select
                  value={mode}
                  onChange={(e) => M(e.target.value)}
                  aria-label="关联范围"
                >
                  <option value="all">包括主题、叙事与风格</option>
                  <option value="fact">仅系列、改编等明确关系</option>
                </select>
                <i />
                <label className="row">
                  <input
                    type="checkbox"
                    checked={summary}
                    onChange={(e) => S(e.target.checked)}
                  />
                  附带简介前 120 字
                </label>
              </div>
            </fieldset>
            <small className="aiNotice">
              {q && "搜索只改变列表显示，已勾选的其他作品仍会参与分析。"}将向{" "}
              {config.url} 发送所选作品的标题、类型、创作者、年份
              {summary ? "、简介片段" : ""}
              和已有连线的临时编号。不会发送笔记、评分、文件路径或图片。
            </small>
            <footer>
              <small>
                {picked.size} 部已选　·　
                {picked.size > 160 || picked.size < 2
                  ? "每次请选择 2 到 160 部"
                  : "1 次请求，可能产生费用"}
              </small>
              <i />
              {busy ? (
                <button className="glass" onClick={() => api.ai("cancel")}>
                  停止分析
                </button>
              ) : (
                <button onClick={exit}>取消</button>
              )}
              <button
                className="primary"
                disabled={busy || picked.size < 2 || picked.size > 160}
                onClick={analyze}
              >
                {busy ? (
                  <>
                    <LoaderCircle />
                    正在分析…
                  </>
                ) : (
                  <>
                    <Sparkles />
                    生成关联建议
                  </>
                )}
              </button>
            </footer>
          </>
        )}
        {error && <small role="alert">{error}</small>}
      </section>
    </Modal>
  );
}
