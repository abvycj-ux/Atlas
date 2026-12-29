const { matches, variations, rank } = require("./titles.mjs");
const GAME = "3DM游戏",
  FILM = "猫眼",
  MUSIC = "网易云音乐";
const text = (v) =>
  typeof v === "string"
    ? v
        .replace(/<[^>]+>/g, "")
        .replace(/&amp;/g, "&")
        .replace(/&nbsp;/g, " ")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .trim()
    : "";
const year = (v) => String(v || "").match(/(?:19|20)\d\d/)?.[0] || "";
const date = (ms) => (ms ? year(new Date(ms + 28800000).getUTCFullYear()) : "");
const term = (q) => encodeURIComponent(q.slice(0, 120));
function gameList(html) {
  return Array.from(
    html.matchAll(
      /<a\s+href="https:\/\/www\.3dmgame\.com\/games\/([a-z0-9_-]+)\/"\s+class="bt"[^>]*>([\s\S]*?)<\/a>\s*<a[^>]*class="img"[^>]*><img src="([^"]+)"/gi,
    ),
    (m) => ({
      source: GAME,
      kind: "游戏",
      title: text(m[2]),
      url: m[3],
      slug: m[1],
    }),
  )
    .filter((x) => x.title)
    .slice(0, 10);
}
function gameInfo(html, h) {
  const info = html.split('class="Gminfo"')[1]?.slice(0, 6000) || "";
  const name = text(info.match(/<h1>(.*?)<\/h1>/)?.[1]);
  if (!name || !matches(h, name)) return h;
  const alt = text(info.match(/<\/h1>\s*<span>(.*?)<\/span>/)?.[1]).replace(
    /^[（(]|[)）]$/g,
    "",
  );
  const yearList =
    text(info.match(/发售[：:]([\s\S]*?)<\/li>/)?.[1]).match(
      /(?:19|20)\d\d/g,
    ) || [];
  return {
    ...h,
    alt,
    maker: text(info.match(/制作[：:]([^<]*)/)?.[1]),
    year: yearList.sort()[0] || "",
    url:
      info.match(/class="cover"[^>]*(?:data-original|src)="([^"]+)"/)?.[1] ||
      h.url,
    summary: text(
      html.match(/<div class="miaoshu">([\s\S]*?)<\/div>/)?.[1],
    ).slice(0, 1400),
  };
}
function films(data, kind) {
  return (data.movies?.list || [])
    .filter((x) => x.nm && Number.isSafeInteger(x.id))
    .map((x) => {
      const animated =
        x.movieType === 8 || /动画|动漫/.test(x.cat + " " + x.movieTypeDesc);
      return {
        source: FILM,
        kind: animated && kind !== "影视" ? "动漫" : "影视",
        title: text(x.nm),
        alt: text(x.enm),
        aliases: text(x.movieAlias)
          .split(/[,，、]/)
          .filter(Boolean),
        movie: x.id,
        maker: text(x.dir),
        year: year(x.frt) || year(x.rt),
        url: x.img,
      };
    })
    .filter((h) => kind !== "动漫" || h.kind === "动漫");
}
function domestic({ request, books, cover }) {
  const get = (url) =>
    request(url, { signal: AbortSignal.timeout(6500), redirect: "error" });
  const json = async (url) => (await get(url)).json();
  async function games(q) {
    const aliases = variations(q);
    const cn = aliases.find((s) => /\p{Script=Han}/u.test(s)) || q;
    const find = async (key) =>
      gameList(
        await (
          await get("https://so.3dmgame.com/?keyword=" + term(key))
        ).text(),
      );
    const first = cn.replace(/[：:·《》]/g, "").trim() || cn;
    const hits = await find(first);
    if (!hits.some((x) => matches(x, q)) && aliases[0] !== first) {
      const other = await find(aliases[0]).catch(() => []);
      hits.push(...other.filter((x) => !hits.some((y) => y.slug === x.slug)));
    }
    return hits;
  }
  async function movies(q, kind) {
    return films(
      await json(
        "https://m.maoyan.com/ajax/search?kw=" + term(q) + "&cityId=1&stype=-1",
      ),
      kind,
    );
  }
  async function music(q) {
    const getList = async (type) =>
      (
        await json(
          "https://music.163.com/api/search/get/web?limit=10&type=" +
            type +
            "&s=" +
            term(q),
        )
      ).result;
    const groups = await Promise.allSettled([getList(10), getList(1)]);
    if (groups.every((x) => x.status === "rejected"))
      throw Error("网易云音乐暂时不可用");
    const albums = (groups[0].value?.albums || []).map((a) => ({
      source: MUSIC,
      title: text(a.name),
      maker: text(a.artist?.name),
      year: date(a.publishTime),
      album: a.id,
      url: a.picUrl,
      kind: "音乐",
      hint: "专辑",
    }));
    const songs = (groups[1].value?.songs || []).map((s) => ({
      source: MUSIC,
      title: text(s.name),
      maker: (s.artists || []).map((x) => text(x.name)).join("、"),
      year: date(s.album?.publishTime),
      album: s.album?.id,
      kind: "音乐",
      song: true,
      hint: "单曲",
    }));
    return [...albums, ...songs].filter(
      (x) => x.title && Number.isSafeInteger(x.album) && x.album > 0,
    );
  }
  async function lookup(q, source, kind) {
    const all = source === "跨类别" || !kind || kind === "其他";
    if (source === FILM) return rank(await movies(q, kind), q);
    if (source === GAME) return rank(await games(q), q);
    if (source === MUSIC) return rank(await music(q), q);
    const tasks = [];
    if (all || kind === "游戏") tasks.push(games(q));
    if (all || kind === "动漫" || kind === "影视")
      tasks.push(movies(q, all ? undefined : kind));
    if (all || kind === "书籍") tasks.push(books(q));
    if (!all && kind === "音乐") tasks.push(music(q));
    const lists = await Promise.allSettled(tasks);
    const hits = lists.flatMap((x) =>
      x.status === "fulfilled" ? x.value : [],
    );
    if (all && !hits.some((h) => matches(h, q))) {
      try {
        hits.push(...(await music(q)));
      } catch (e) {
        if (lists.every((x) => x.status === "rejected")) throw e;
      }
    } else if (lists.length && lists.every((x) => x.status === "rejected"))
      throw Error("国内资料源暂时无法访问，请稍后重试");
    return rank(hits, q);
  }
  async function details(h) {
    if (h.source === GAME && /^[a-z0-9_-]+$/i.test(h.slug)) {
      const html = await (
        await get("https://www.3dmgame.com/games/" + h.slug + "/")
      ).text();
      return gameInfo(html, h);
    }
    if (h.source === FILM && Number.isSafeInteger(h.movie)) {
      const m = (
        await json("https://m.maoyan.com/ajax/detailmovie?movieId=" + h.movie)
      ).detailMovie;
      if (!m || m.id !== h.movie) return h;
      const intro = text(m.dra);
      const end = intro.indexOf("。", 200);
      return {
        ...h,
        summary:
          intro.length > 420
            ? intro.slice(0, end >= 0 && end < 420 ? end + 1 : 420) + "…"
            : intro,
        url: m.img || h.url,
        maker: h.maker || text(m.dir),
      };
    }
    if (h.source === MUSIC && Number.isSafeInteger(h.album)) {
      const a = (await json("https://music.163.com/api/album/" + h.album))
        .album;
      if (!a || a.id !== h.album) return h;
      return {
        ...h,
        url: a.picUrl || h.url,
        summary: h.song
          ? ""
          : text(a.description || a.briefDesc).slice(0, 1000),
      };
    }
    return h;
  }
  async function enrich(hit) {
    const h = await details(hit).catch(() => hit);
    let photo = "";
    for (const url of new Set([h.url, hit.url].filter(Boolean))) {
      photo = await cover(url).catch(() => "");
      if (photo) break;
    }
    return {
      title: h.title,
      alt: h.alt || "",
      maker: h.maker || "",
      kind: h.kind,
      year: h.year || "",
      cover: photo,
      coverSource: photo ? h.source : "",
      summary: h.summary || "",
      summarySource: h.summary ? h.source : "",
    };
  }
  return { lookup, enrich };
}
module.exports = {
  domestic,
  gameList,
  gameInfo,
  films,
  sources: [GAME, FILM, MUSIC],
};
