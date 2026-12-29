const fs = require("node:fs"),
  path = require("node:path");
const WR = "微信读书",
  DB = "豆瓣读书";
const gateway = "https://i.weread.qq.com/api/agent/gateway";
const string = (v) => (typeof v === "string" ? v.trim() : "");
const year = (v) => {
  const s = String(v || "");
  if (/^\d{10}(?:\d{3})?$/.test(s))
    return String(new Date(+s * (s.length === 10 ? 1000 : 1)).getUTCFullYear());
  return s.match(/(?:18|19|20)\d{2}/)?.[0] || "";
};
function isbnOf(s) {
  const v = string(s)
    .toUpperCase()
    .replace(/^ISBN(?:-1[03])?[:：]?\s*/, "")
    .replace(/[\s-]/g, "");
  return /^(?:97[89]\d{10}|\d{9}[\dX])$/.test(v) ? v : "";
}
const decode = (s) =>
  string(s)
    .replace(/<br\s*\/?>|<\/p>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(
      /&(amp|nbsp|lt|gt|quot|#39|#x27);/g,
      (_, k) =>
        ({
          amp: "&",
          nbsp: " ",
          lt: "<",
          gt: ">",
          quot: '"',
          "#39": "'",
          "#x27": "'",
        })[k],
    )
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n\s*/g, "\n")
    .trim();
const group = (s, re) => s.match(re)?.[1] || "";
function parseDouban(html, base = {}) {
  const meta = (k) =>
    decode(
      group(
        html,
        new RegExp('<meta\\s+property="' + k + '"\\s+content="([^"]*)"', "i"),
      ),
    );
  let schema = {};
  try {
    schema = JSON.parse(
      group(html, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/i),
    );
  } catch {}
  const title = meta("og:title") || string(schema.name);
  if (
    !title ||
    (!meta("book:isbn") &&
      schema["@type"] !== "Book" &&
      !meta("og:url").includes("/subject/"))
  )
    throw Error("豆瓣读书暂时无法提供该版本详情");
  const info = group(html, /<div[^>]*id="info"[^>]*>([\s\S]*?)<\/div>/i);
  const field = (k) =>
    decode(
      group(
        info,
        new RegExp(
          '<span class="pl">\\s*' +
            k +
            "\\s*[:：]?\\s*</span>\\s*[:：]?([\\s\\S]*?)<br\\s*/?>",
          "i",
        ),
      ),
    )
      .replace(/\s*\n\s*/g, " ")
      .trim();
  const block =
    html.split(/id="link-report[^"]*"/)[1]?.split(/<h2|id="author_intro"/)[0] ||
    "";
  const intros = Array.from(
    block.matchAll(/<div class="intro">([\s\S]*?)<\/div>/g),
    (m) => decode(m[1]),
  );
  const summary =
    intros[block.includes('class="all hidden"') && intros.length > 1 ? 1 : 0] ||
    "";
  return {
    ...base,
    title,
    kind: "书籍",
    source: DB,
    doubanId: group(meta("og:url"), /subject\/(\d+)/) || base.doubanId,
    maker: field("作者") || base.maker || schema.author?.[0]?.name || "",
    isbn: meta("book:isbn") || string(schema.isbn),
    publisher: field("出版社"),
    translator: field("译者"),
    year: year(field("出版(?:时间|年)")) || base.year || "",
    url: meta("og:image") || base.url || "",
    summary,
    details: true,
  };
}
function fromWeRead(b) {
  return {
    wrId: String(b.bookId || ""),
    kind: "书籍",
    source: WR,
    title: string(b.title),
    maker: string(b.author),
    url: string(b.cover).replace(/^http:/, "https:"),
    summary: string(b.intro),
    publisher: string(b.publisher),
    translator: string(b.translator),
    isbn: string(b.isbn),
    year: year(b.publishTime),
  };
}
function createBooks({ root, net, safeStorage, shell }) {
  const file = path.join(root, "runtime", "weread.key");
  const configured = () => fs.existsSync(file);
  async function key() {
    if (!configured()) throw Error("请先在设置的数据源管理中连接微信读书");
    try {
      return (
        await safeStorage.decryptStringAsync(await fs.promises.readFile(file))
      ).result;
    } catch {
      throw Error("无法读取微信读书密钥，请在当前 Windows 账户下重新连接");
    }
  }
  async function request(api_name, params, token) {
    const secret = token || (await key());
    let response;
    try {
      response = await net.fetch(gateway, {
        method: "POST",
        credentials: "omit",
        redirect: "error",
        signal: AbortSignal.timeout(10000),
        headers: {
          Authorization: "Bearer " + secret,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ api_name, skill_version: "1.0.7", ...params }),
      });
    } catch {
      throw Error("微信读书连接失败，请检查网络后重试");
    }
    if (response.status === 429)
      throw Error("微信读书请求过于频繁，请稍后重试");
    const j = await response.json().catch(() => null);
    if (!response.ok || !j || Number(j.errcode || 0))
      throw Error("微信读书未通过验证，请检查密钥、授权或网络");
    return j.data || j;
  }
  async function wrSearch(q, token) {
    const j = await request(
      "/store/search",
      { keyword: q, context: q, scope: 10 },
      token,
    );
    if (!Array.isArray(j.results)) throw Error("微信读书未返回有效的书目列表");
    const seen = new Set();
    return j.results
      .flatMap((g) => (g.books || []).map((i) => fromWeRead(i.bookInfo || i)))
      .filter(
        (h) => h.title && h.wrId && !seen.has(h.wrId) && seen.add(h.wrId),
      );
  }
  async function manage(op, value) {
    if (op === "status") return configured();
    if (op === "open" || op === "verify") {
      await shell.openExternal(
        op === "open"
          ? "https://weread.qq.com/r/weread-skills"
          : "https://pdc.capub.cn/",
      );
      return configured();
    }
    if (op === "clear") {
      if (configured()) await fs.promises.unlink(file);
      return false;
    }
    if (op !== "test" && op !== "connect") throw Error("不支持的操作");
    const token = op === "connect" ? string(value) : await key();
    if (!/^wrk-[\x21-\x7e]{5,512}$/.test(token))
      throw Error("请粘贴以 wrk- 开头的完整 API Key");
    const check = await wrSearch("白鹿原", token);
    if (!check.length) throw Error("测试检索未返回书籍，请稍后再试");
    if (op === "connect") {
      if (!(await safeStorage.isAsyncEncryptionAvailable()))
        throw Error("系统加密不可用，密钥未保存");
      const encrypted = await safeStorage.encryptStringAsync(token);
      await require("./files.cjs").replaceFile(file, encrypted);
    }
    return true;
  }
  async function douban(url) {
    const res = await net.fetch("https://book.douban.com/" + url, {
      signal: AbortSignal.timeout(8500),
      credentials: "omit",
    });
    if (!res.ok || (res.url && new URL(res.url).hostname !== "book.douban.com"))
      throw Error("豆瓣读书暂时不可用，请稍后再试");
    return res;
  }
  async function dbSearch(q) {
    const isbn = isbnOf(q);
    if (isbn) {
      const h = parseDouban(await (await douban("isbn/" + isbn + "/")).text());
      if (isbn.length === 13 && isbnOf(h.isbn) !== isbn) return [];
      return [{ ...h, aliases: [q] }];
    }
    const data = await (
      await douban("j/subject_suggest?q=" + encodeURIComponent(q))
    ).json();
    if (!Array.isArray(data)) throw Error("豆瓣读书暂时不可用");
    return data
      .filter(
        (x) =>
          /^\d+$/.test(x.id) &&
          x.title &&
          (!x.url || x.url.includes("/subject/")),
      )
      .slice(0, 10)
      .map((x) => ({
        title: string(x.title),
        kind: "书籍",
        maker: string(x.author_name),
        year: year(x.year),
        source: DB,
        doubanId: String(x.id),
        url: string(x.pic),
      }));
  }
  async function details(hit) {
    if (hit.details) return hit;
    if (hit.source === WR && /^[\w-]+$/.test(hit.wrId)) {
      const data = await request("/book/info", { bookId: hit.wrId });
      const h = fromWeRead(data.bookInfo || data);
      if (h.wrId && h.wrId !== hit.wrId)
        throw Error("书籍编号不一致，请重新查询");
      return {
        ...hit,
        ...Object.fromEntries(Object.entries(h).filter(([, v]) => v)),
        details: true,
      };
    }
    if (hit.source === DB && /^\d+$/.test(hit.doubanId))
      return parseDouban(
        await (await douban("subject/" + hit.doubanId + "/")).text(),
        hit,
      );
    return hit;
  }
  return { manage, configured, wrSearch, dbSearch, details };
}
module.exports = { createBooks, parseDouban, fromWeRead, isbnOf, WR, DB };
