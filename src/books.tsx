import { useState, useEffect, useRef } from "react";
import { BookOpen, ExternalLink } from "lucide-react";
import { api, msg } from "./model";

export function BookSources() {
  const [active, setActive] = useState(false),
    [busy, setBusy] = useState(false),
    [note, setNote] = useState(""),
    [error, setError] = useState("");
  const token = useRef<HTMLInputElement>(null);
  useEffect(() => {
    api
      .bookSource("status")
      .then(setActive)
      .catch((e) => setError(msg(e)));
  }, []);
  async function run(op: Parameters<typeof api.bookSource>[0]) {
    if (busy) return;
    setBusy(true);
    setNote("");
    setError("");
    try {
      const value = op === "connect" ? token.current?.value.trim() : undefined;
      if (op === "connect" && !value) {
        setError("请先粘贴微信读书 API Key");
        return;
      }
      const done = await api.bookSource(op, value);
      setActive(done);
      if (op === "connect" || op === "test")
        setNote("已通过《白鹿原》检索测试，中文书籍将优先使用微信读书。");
      if (op === "clear")
        setNote("本机密钥已移除。需要撤销账号授权时，请到微信读书管理。");
    } catch (e) {
      setError(msg(e));
    } finally {
      if (token.current && ["connect", "clear"].includes(op))
        token.current.value = "";
      setBusy(false);
    }
  }
  return (
    <section className="bookSources">
      <h3>数据源管理</h3>
      <div className="sourceHeading">
        自动匹配 <small>仅使用国内来源</small>
      </div>
      <small>
        游戏用
        3DM，影视和动漫用猫眼，音乐用网易云音乐，书籍用微信读书和豆瓣读书。其他来源可在作品编辑页手动选择。
      </small>
      <div className="sourceHeading">
        <BookOpen />
        微信读书 <small>{active ? "已配置 · 优先使用" : "未配置"}</small>
        <i />
        <button disabled={busy} onClick={() => run("open")}>
          获取 API Key <ExternalLink />
        </button>
      </div>
      <small>
        仅搜索书城和读取书籍详情。使用《白鹿原》测试，通过后在本机加密保存。
      </small>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run("connect");
        }}
      >
        <input
          aria-label="微信读书 API Key"
          type="password"
          autoComplete="off"
          spellCheck={false}
          ref={token}
          maxLength={516}
          disabled={busy}
          placeholder={
            active ? "粘贴新密钥可更换" : "粘贴以 wrk- 开头的 API Key"
          }
        />
        <button className="primary" disabled={busy}>
          {busy ? "处理中…" : "测试并保存"}
        </button>
      </form>
      {active && (
        <div className="sourceActions">
          <button disabled={busy} onClick={() => run("test")}>
            测试连接
          </button>
          <button disabled={busy} onClick={() => run("clear")}>
            移除本机密钥
          </button>
        </div>
      )}
      {!!note && <small role="status">{note}</small>}
      {!!error && <small role="alert">{error}</small>}
      <div className="setting">
        <div>
          豆瓣读书<small>中文书目备用 · 可用 ISBN 查版本</small>
        </div>
        <button className="glass" disabled={busy} onClick={() => run("verify")}>
          国家版本数据中心核验 <ExternalLink />
        </button>
      </div>
    </section>
  );
}
