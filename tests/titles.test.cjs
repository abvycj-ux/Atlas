const { test } = require("node:test"),
  assert = require("node:assert/strict");
const {
  matches,
  identity,
  rank,
  localSearch,
  alternativeQuery,
} = require("../desktop/titles.mjs");
const game = (title, aliases = []) => ({ title, kind: "游戏", aliases });
test("equivalent punctuation and bilingual names, separate editions", () => {
  const world = game("Monster Hunter: World");
  for (const q of [
    "怪物猎人：世界",
    "怪物猎人 世界",
    "怪物猎人世界",
    "MHW",
    "怪猎世界",
    "Monster Hunter™: World",
    "《MONSTER HUNTER WORLD》",
  ]) {
    assert.ok(matches(world, q), q);
    assert.equal(identity(q, "游戏"), identity(world.title, "游戏"));
    assert.ok(localSearch(q)(world));
  }
  for (const q of [
    "怪物猎人",
    "怪物猎人：世界 冰原",
    "Monster Hunter World: Iceborne",
    "Monster Hunter: World Original Soundtrack",
    "Monster Hunter: World - Deluxe Kit",
    "Monster Hunter World 2",
  ])
    assert.ok(!matches(world, q), q);
  assert.ok(!matches(game("C++"), "C"));
  assert.ok(!matches(game("Outer Wilds"), "The Outer Worlds"));
  assert.ok(matches(game("作品：第一部", ["Sample: One"]), "Sample One"));
  assert.ok(matches(game("Alpha – Beta™"), "alpha beta"));
  assert.equal(alternativeQuery("天空：之城"), "天空 之城");
  assert.equal(
    rank([game("怪物猎人：世界 冰原"), world], "怪物猎人世界")[0],
    world,
  );
  assert.ok(localSearch("世界 怪物")(world));
  assert.ok(!matches({ title: "MHW", kind: "音乐" }, "怪物猎人世界"));
});
