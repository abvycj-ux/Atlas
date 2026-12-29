const { net, nativeImage } = require("electron");
const { WR, DB, isbnOf } = require("./books.cjs");
let books;
function initBooks(b) {
  books = b;
}
const {
  matches: exact,
  names,
  rank,
  variations,
  alternativeQuery,
  plain,
} = require("./titles.mjs");
const types = { 游戏: 4, 影视: 6, 书籍: 1, 动漫: 2, 音乐: 3 };
function creator(x) {
  const keys =
    {
      1: ["作者", "原作"],
      2: ["导演", "动画制作"],
      3: ["艺术家", "作曲"],
      4: ["开发", "开发商"],
      6: ["导演"],
    }[x.type] || [];
  for (const key of keys) {
    const v = x.infobox?.find((i) => i.key === key)?.value;
    if (typeof v === "string" && v) return v;
    if (Array.isArray(v))
      return v
        .map((r) => r.v)
        .filter(Boolean)
        .join("、");
  }
  return "";
}
async function request(url, opt = {}) {
  const r = await net.fetch(url, {
    ...opt,
    headers: {
      "User-Agent": "AtlasPersonal/0.10 (Windows personal library)",
      "Content-Type": "application/json",
    },
    signal: opt.signal || AbortSignal.timeout(8500),
    credentials: "omit",
  });
  if (!r.ok) throw Error("数据源暂时无法访问 (" + r.status + ")");
  return r;
}
async function search(q, source, kind) {
  const name = encodeURIComponent(q.trim().slice(0, 150));
  if (!name) return [];
  if (source === "Open Library") {
    const data = await (
      await request(
        "https://openlibrary.org/search.json?limit=10&fields=key,title,author_name,first_publish_year,cover_i&title=" +
          name,
      )
    ).json();
    return data.docs.map((x) => ({
      title: x.title,
      book: x.key,
      kind: "书籍",
      maker: x.author_name?.join("、") || "",
      year: String(x.first_publish_year || ""),
      url: x.cover_i
        ? "https://covers.openlibrary.org/b/id/" + x.cover_i + "-M.jpg"
        : "",
    }));
  }
  if (source === "Wikidata") {
    const base = "https://www.wikidata.org/w/api.php?format=json&";
    const search = await (
      await request(
        base +
          "action=wbsearchentities&language=zh&uselang=zh-cn&limit=6&search=" +
          name,
      )
    ).json();
    const hits = (search.search || []).filter((x) => /^Q\d+$/.test(x.id));
    if (!hits.length) return [];
    const entities = async (ids, props) =>
      (
        await (
          await request(
            base +
              "action=wbgetentities&languages=zh-cn%7Czh-hans%7Czh%7Cen&props=" +
              props +
              "&ids=" +
              ids.join("%7C"),
          )
        ).json()
      ).entities;
    const details = await entities(
      hits.map((x) => x.id),
      "labels%7Cclaims%7Csitelinks",
    );
    const director = (x) =>
      details[x.id]?.claims?.P57?.[0]?.mainsnak?.datavalue?.value?.id;
    const ids = [...new Set(hits.map(director).filter(Boolean))];
    const people = ids.length ? await entities(ids, "labels") : {};
    return hits.map((x) => {
      const film = details[x.id],
        labels = people[director(x)]?.labels;
      const maker =
        labels?.["zh-cn"] || labels?.["zh-hans"] || labels?.zh || labels?.en;
      const dates = (film?.claims?.P577 || [])
        .map((v) => v.mainsnak?.datavalue?.value?.time?.slice(1, 5))
        .filter(Boolean)
        .sort();
      return {
        title: x.label || q,
        kind: "影视",
        media:
          !!director(x) ||
          /电影|电视剧|纪录片|影集|電視劇|電影|紀錄片|\bfilm\b|television series/i.test(
            x.description || "",
          ),
        summary: x.description || "",
        wiki: film?.sitelinks?.zhwiki?.title || "",
        enwiki: film?.sitelinks?.enwiki?.title || "",
        alt: film?.labels?.en?.value || "",
        year: dates[0] || "",
        maker: maker?.value || "",
      };
    });
  }
  const d = await (
    await request("https://api.bgm.tv/v0/search/subjects?limit=12", {
      method: "POST",
      body: JSON.stringify({
        keyword: q.trim().slice(0, 150),
        filter: {
          nsfw: false,
          ...(types[kind] ? { type: [types[kind]] } : {}),
        },
      }),
    })
  ).json();
  return d.data.map((x) => ({
    title: x.name_cn || x.name,
    alt: x.name_cn ? x.name : "",
    aliases: (x.infobox || [])
      .filter((i) => /^(别名|英文名|中文名|其他名称)$/.test(i.key))
      .flatMap((i) =>
        Array.isArray(i.value) ? i.value.map((v) => v.v) : [i.value],
      )
      .filter(
        (s) =>
          typeof s === "string" &&
          s.trim().length >= 2 &&
          s.length <= 150 &&
          !/https?:/i.test(s),
      ),
    kind:
      { 1: "书籍", 2: "动漫", 3: "音乐", 4: "游戏", 6: "影视" }[x.type] ||
      "其他",
    maker: creator(x),
    summary: x.summary || "",
    year: x.date?.slice(0, 4) || "",
    url: x.images?.common || x.images?.medium || "",
  }));
}
async function cover(url) {
  const u = new URL(url);
  if (
    u.protocol !== "https:" ||
    !/^(img\.3dmgame\.com|p\d+\.pipi\.cn|p\d+\.meituan\.net|p\d+\.music\.126\.net|img\d*\.doubanio\.com|cdn\.weread\.qq\.com|wfqqreader-\d+\.image\.myqcloud\.com|wfqqreader\.oss-cn-shanghai\.aliyuncs\.com|weread-\d+\.file\.myqcloud\.com|bookcover\.yuewen\.com|wfqqreader\.3g\.qq\.com|res\.weread\.qq\.com|lain\.bgm\.tv|covers\.openlibrary\.org|upload\.wikimedia\.org|shared\.akamai\.steamstatic\.com|cdn\.cloudflare\.steamstatic\.com)$/.test(
      u.hostname,
    )
  )
    throw Error("请手动上传封面");
  const r = await request(url, {
    redirect: u.hostname === "covers.openlibrary.org" ? "follow" : "error",
  });
  const img = nativeImage.createFromBuffer(
    await require("./files.cjs").imageBytes(r),
  );
  if (img.isEmpty() || img.getSize().width < 30) throw Error("无法读取封面");
  const { width, height } = img.getSize();
  const target = Math.max(
    1,
    Math.round(width * Math.min(1, 420 / width, 840 / height)),
  );
  return (
    "data:image/jpeg;base64," +
    img.resize({ width: target }).toJPEG(83).toString("base64")
  );
}

async function steamRequest(q) {
  const data = await (
    await request(
      "https://store.steampowered.com/api/storesearch/?l=schinese&cc=CN&term=" +
        encodeURIComponent(q.slice(0, 150)),
    )
  ).json();
  return (data.items || [])
    .filter((x) => x.type === "app" && Number.isInteger(x.id))
    .map((x) => ({
      title: x.name,
      kind: "游戏",
      steam: x.id,
      source: "Steam",
    }));
}
async function steamSearch(q) {
  const term = variations(q)[0].replace(/^怪猎/, "怪物猎人");
  const hits = await steamRequest(term);
  const alternate = alternativeQuery(term);
  const prefix = plain(term).split(/[:·\s\-]+/)[0];
  // Steam can index the series in Chinese but only the full title in English.
  const queries = [alternate];
  if (prefix.length >= 2 && prefix !== plain(term)) queries.push(prefix);
  for (const retry of new Set(queries)) {
    if (!retry) continue;
    if (hits.some((h) => exact(h, q)) || (retry === prefix && hits.length))
      break;
    const more = await steamRequest(retry).catch(() => []);
    for (const h of more)
      if (!hits.some((x) => x.steam === h.steam)) hits.push(h);
  }
  return rank(hits, q);
}
async function bangumi(q, kind) {
  let rows = await search(q, "Bangumi", kind);
  const alternate = alternativeQuery(q);
  if (alternate && !rows.some((h) => exact(h, q))) {
    const more = await search(alternate, "Bangumi", kind).catch(() => []);
    if (more.some((h) => exact(h, q)) || !rows.length) rows = more;
  }
  return rank(
    rows.map((h) => ({ ...h, source: "Bangumi" })),
    q,
  );
}
async function chineseBooks(q) {
  if (books.configured() && !isbnOf(q)) {
    const found = await books.wrSearch(q).catch(() => []);
    if (found.some((h) => exact(h, q))) return rank(found, q);
    const extra = await books.dbSearch(q).catch(() => []);
    return rank([...extra, ...found], q);
  }
  return rank(await books.dbSearch(q), q);
}
async function lookup(q, source, kind) {
  q = q.trim();
  if (!q) return [];
  if (source === WR) return rank(await books.wrSearch(q), q);
  if (source === DB) return rank(await books.dbSearch(q), q);
  const auto = source === "自动" || source === "跨类别";
  if (auto && isbnOf(q)) {
    const result = await chineseBooks(q).catch(() => []);
    if (result.length) return result;
    return [];
  }
  if (auto || sources.includes(source))
    return domesticMedia.lookup(q, source, kind);
  if (source === "Steam") return steamSearch(q);
  if (source === "Bangumi") return bangumi(q);
  return rank(
    (await search(q, source)).map((h) => ({ ...h, source })),
    q,
  );
}
const { domestic, sources } = require("./domestic.cjs");
const domesticMedia = domestic({ request, books: chineseBooks, cover });
async function steamInfo(hit) {
  let id = hit.steam || hit.storeId;
  if (!id) {
    const english = names(hit).filter(
      (s) => /^[\x20-\x7e®™]+$/.test(s) && /[a-z]{3}/i.test(s),
    );
    const terms = new Set([...english, hit.title].map((s) => variations(s)[0]));
    for (const name of [...terms].slice(0, 2)) {
      const hits = (await steamSearch(name)).filter((x) => exact(x, name));
      if (hits.length > 1) return;
      if (hits.length === 1) {
        id = hits[0].steam;
        break;
      }
    }
  }
  if (!Number.isSafeInteger(id) || id <= 0) return;
  const result = await (
    await request(
      "https://store.steampowered.com/api/appdetails?l=schinese&cc=cn&appids=" +
        id,
    )
  ).json();
  const app = result[id]?.data;
  if (!app) return;
  if (
    !hit.steam &&
    hit.year &&
    Math.abs(
      Number(hit.year) - Number(app.release_date?.date?.match(/\d{4}/)?.[0]),
    ) > 3
  )
    return;
  return {
    id,
    title: app.name,
    summary: app.short_description || "",
    maker: app.developers?.join("、") || "",
    year: app.release_date?.date?.match(/\d{4}/)?.[0] || "",
    images: [
      "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/" +
        id +
        "/library_600x900_2x.jpg",
      "https://cdn.cloudflare.steamstatic.com/steam/apps/" +
        id +
        "/library_600x900.jpg",
    ],
  };
}
async function wikiPoster(hit) {
  for (const [lang, title] of [
    ["zh", hit.wiki],
    ["en", hit.enwiki],
  ]) {
    if (!title) continue;
    const data = await (
      await request(
        "https://" +
          lang +
          ".wikipedia.org/w/api.php?action=query&prop=pageimages&piprop=original&pilicense=any&format=json&formatversion=2&redirects=1&titles=" +
          encodeURIComponent(title),
      )
    ).json();
    const pic = data.query?.pages?.[0]?.original;
    if (pic?.height > pic?.width && pic.height < 4000) return pic.source;
  }
}
async function description(key) {
  if (!/^\/works\/OL\d+W$/.test(key)) return "";
  const data = await (
    await request("https://openlibrary.org" + key + ".json")
  ).json();
  return typeof data.description === "string"
    ? data.description
    : data.description?.value || "";
}
async function enrich(hit) {
  if (sources.includes(hit.source)) return domesticMedia.enrich(hit);
  if (hit.source === WR || hit.source === DB) {
    let book = await books.details(hit).catch(() => hit);
    let photo = book.url ? await cover(book.url).catch(() => "") : "";
    let summary = book.summary || "",
      coverSource = photo ? hit.source : "",
      summarySource = summary ? hit.source : "";
    if (hit.source === WR && (!photo || !summary) && isbnOf(book.isbn)) {
      const extra = (await books.dbSearch(book.isbn).catch(() => []))[0];
      if (!photo && extra?.url) {
        photo = await cover(extra.url).catch(() => "");
        if (photo) coverSource = DB;
      }
      if (!summary && extra?.summary) {
        summary = extra.summary;
        summarySource = DB;
      }
    }
    if (
      hit.source === DB &&
      books.configured() &&
      (!photo || !summary) &&
      isbnOf(book.isbn)
    ) {
      const alternatives = await books.wrSearch(book.title).catch(() => []);
      for (const alt of alternatives
        .filter((h) => exact(h, book.title))
        .slice(0, 2)) {
        const same = await books.details(alt).catch(() => null);
        if (!same || isbnOf(same.isbn) !== isbnOf(book.isbn)) continue;
        if (!photo && same.url) {
          photo = await cover(same.url).catch(() => "");
          if (photo) coverSource = WR;
        }
        if (!summary && same.summary) {
          summary = same.summary;
          summarySource = WR;
        }
        break;
      }
    }
    return {
      kind: "书籍",
      title: book.title,
      maker: book.maker || "",
      year: book.year || "",
      publisher: book.publisher || "",
      translator: book.translator || "",
      isbn: book.isbn || "",
      cover: photo,
      coverSource,
      summary,
      summarySource,
    };
  }
  const { title, kind, alt = "", maker = "", year = "", source } = hit;
  let summary = hit.summary || "",
    summarySource = source,
    coverSource = "",
    photo = "";
  const images = [];
  const out = { title, kind, alt, maker, year };
  const filmInfo =
    kind === "影视" && source === "Bangumi" && !maker
      ? search(title, "Wikidata").catch(() => [])
      : null;
  if (kind === "游戏" && (hit.steam || source === "Bangumi")) {
    const info = await steamInfo(hit).catch(() => null);
    if (info) {
      if (info.title && info.title !== out.title) out.alt = info.title;
      out.maker ||= info.maker;
      out.year ||= info.year;
      if (info.summary) {
        summary = info.summary;
        summarySource = "Steam";
      }
      for (const url of info.images) images.push([url, "Steam"]);
    }
  }
  if (hit.url) images.push([hit.url, source]);
  if (hit.book) summary = await description(hit.book).catch(() => "");
  if (
    source === "Wikidata" ||
    source === "Open Library" ||
    !summary ||
    !images.length
  ) {
    const other =
      source === "Bangumi"
        ? null
        : await search(title, "Bangumi", kind).catch(() => []);
    const related = other?.filter(
      (x) =>
        exact(x, title) &&
        x.kind === kind &&
        (!year || !x.year || x.year === year),
    );
    if (related?.length === 1) {
      const x = related[0];
      if (
        x.summary &&
        (!summary || source === "Wikidata" || /[\u4e00-\u9fff]/.test(title))
      ) {
        summary = x.summary;
        summarySource = "Bangumi";
      }
      if (x.url) images.push([x.url, "Bangumi"]);
    }
  }
  for (const [url, label] of images) {
    photo = await cover(url).catch(() => "");
    if (photo) {
      coverSource = label;
      break;
    }
  }
  if (
    (!photo || !summary) &&
    source === "Bangumi" &&
    ["书籍", "影视"].includes(kind)
  ) {
    const provider = kind === "书籍" ? "Open Library" : "Wikidata";
    const matches = (
      await (filmInfo || search(title, provider).catch(() => []))
    ).filter((h) => exact(h, title) && (!h.year || !year || h.year === year));
    if (matches.length === 1) {
      const h = matches[0];
      if (!photo) {
        const url = h.url || (await wikiPoster(h).catch(() => ""));
        if (url) {
          photo = await cover(url).catch(() => "");
          if (photo) coverSource = h.url ? provider : "Wikipedia";
        }
      }
      if (!summary) {
        summary = h.book
          ? await description(h.book).catch(() => "")
          : h.summary;
        summarySource = provider;
      }
    }
  }
  if (!photo && source === "Wikidata") {
    const poster = await wikiPoster(hit).catch(() => "");
    if (poster) {
      photo = await cover(poster).catch(() => "");
      if (photo) coverSource = "Wikipedia";
    }
  }
  if (filmInfo) {
    const matches = (await filmInfo).filter(
      (x) => exact(x, title) && x.year === year,
    );
    if (matches.length === 1) out.maker = matches[0].maker || "";
  }
  return {
    ...out,
    cover: photo,
    coverSource,
    summarySource: summary ? summarySource : "",
    summary: summary
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]*>/g, "")
      .replaceAll("&amp;", "&")
      .replaceAll("&quot;", '"')
      .trim(),
  };
}
module.exports = { lookup, cover, enrich, initBooks };
