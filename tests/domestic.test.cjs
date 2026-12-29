const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  domestic,
  films,
  gameInfo,
  gameList,
} = require("../desktop/domestic.cjs");
const html =
  '<a href="https://www.3dmgame.com/games/demo/" class="bt"><em>怪物猎人</em>：世界</a><a class="img"><img src="https://img.3dmgame.com/f.jpg"/></a>';
test("domestic matches keep aliases and distinguish anime from film", async () => {
  const calls = [];
  const local = domestic({
    request: async (url) => {
      calls.push(url);
      if (url.startsWith("https://so.3dmgame.com/"))
        return { text: async () => html };
      throw Error("unavailable");
    },
    books: async () => [],
  });
  const list = await local.lookup("MHW", "跨类别");
  assert.equal(list.length, 1);
  assert.equal(list[0].title, "怪物猎人：世界");
  assert.equal(calls.length, 2);
  const info = gameInfo(
    '<div class="Gminfo"><h1>怪物猎人：世界</h1><li>制作：卡普空</li><li>发售：2019年 2018年</li><div class="miaoshu">介绍</div>',
    gameList(html)[0],
  );
  assert.equal(info.year, "2018");
  assert.equal(info.maker, "卡普空");
  assert.equal(info.summary, "介绍");
  const data = {
    movies: {
      list: [
        { id: 1, nm: "长片", cat: "科幻" },
        { id: 2, nm: "动画", movieType: 8 },
      ],
    },
  };
  assert.deepEqual(
    films(data).map((x) => x.kind),
    ["影视", "动漫"],
  );
  assert.equal(films(data, "动漫").length, 1);
});
