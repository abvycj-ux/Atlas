const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  path = require("node:path"),
  fs = require("node:fs"),
  http = require("node:http");
const { prepare, endpoint } = require("../desktop/ai.cjs");
const { _electron } = require("playwright-core");
const sample = {
  a: 1,
  b: 2,
  type: "相似主题",
  reason: "都通过星际旅行讨论人类文明的延续。",
};
test("only selected metadata, focus, type and undirected deduplication", () => {
  const ids = ["abc", "def", "ghi", "jkl"];
  const d = {
    works: ids.map((id) => ({
      id,
      title: "标题",
      kind: "游戏",
      maker: "作者",
      year: "2020",
      summary: "s".repeat(140),
      note: "private",
    })),
    links: [{ a: "abc", b: "ghi", reason: "private" }],
  };
  const input = [
    sample,
    { ...sample, a: 2, b: 1 },
    { ...sample, b: 1 },
    { ...sample, b: 3 },
    { ...sample, b: 8 },
    { ...sample, a: 4 },
    { ...sample, b: 4, type: "无效" },
  ];
  const p = prepare(d, { ids, focus: "abc" });
  assert.ok(!JSON.stringify(p.messages).includes("private"));
  assert.deepEqual(Object.keys(JSON.parse(p.messages[1].content).works[0]), [
    "id",
    "title",
    "kind",
    "maker",
    "year",
  ]);
  assert.deepEqual(p.parse({ links: input }), [
    { a: "abc", b: "def", reason: sample.type + " · " + sample.reason },
  ]);
  const facts = prepare(d, { ids, mode: "fact", summary: true });
  assert.equal(facts.parse({ links: input }).length, 0);
  assert.equal(
    JSON.parse(facts.messages[1].content).works[0].intro.length,
    120,
  );
  assert.throws(() => prepare(d, { ids: ["abc", "outside"] }));
  assert.throws(() => endpoint("http://example.org"));
  assert.throws(() => endpoint("https://key@example.org"));
  assert.equal(
    endpoint("https://example.org/v1/chat/completions").url,
    "https://example.org/v1",
  );
});
test(
  "AI connection, preview, review before save and graph persistence",
  { timeout: 45000 },
  async () => {
    const calls = [];
    const server = http.createServer((req, res) => {
      let text = "";
      req.on("data", (chunk) => (text += chunk));
      req.on("end", () => {
        const data = JSON.parse(text);
        calls.push({ url: req.url, auth: req.headers.authorization, data });
        const content = JSON.stringify(
          data.messages.length === 1
            ? { ok: true }
            : { links: [sample, { ...sample, b: 3 }, { ...sample, b: 7 }] },
        );
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ choices: [{ message: { content } }] }));
      });
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    fs.mkdirSync("test-output", { recursive: true });
    const db = fs.mkdtempSync(path.resolve("test-output", "ai-"));
    let app;
    try {
      app = await _electron.launch({
        executablePath: process.env.ATLAS_EXE || require("electron"),
        args: process.env.ATLAS_EXE ? [] : ["."],
        env: { ...process.env, ATLAS_TEST_DIR: db },
      });
      const p = await app.firstWindow();
      p.setDefaultTimeout(7000);
      const click = (t) => p.getByText(t, { exact: true }).first().click();
      await p.getByText("全部馆藏", { exact: true }).first().waitFor();
      await p.evaluate(async () => {
        const d = await window.atlas.read();
        d.links = [];
        for (const w of d.works) {
          w.demo = false;
          w.note = "private";
          w.summary = "no summary sent";
        }
        await window.atlas.save(d);
      });
      await p.reload();
      await click("关系图谱");
      await click("AI 发现关联");
      await p.locator("dialog summary").click();
      await p
        .getByLabel("AI 接口地址")
        .fill("http://127.0.0.1:" + server.address().port + "/v1");
      await p.getByLabel("AI API Key").fill("fake-atlas-test-key");
      await click("测试并保存");
      await p.locator(".aiWorks").waitFor();
      const snap = async (name) =>
        p
          .locator("dialog")
          .screenshot({ path: "test-output/ai-" + name + ".png" });
      await snap("select");
      assert.ok(
        !fs
          .readFileSync(path.join(db, "runtime", "ai.key"))
          .includes("fake-atlas-test-key"),
      );
      await click("生成关联建议");
      await p.locator(".aiPair").first().waitFor();
      assert.equal(calls.length, 2);
      assert.equal(calls[1].auth, "Bearer fake-atlas-test-key");
      assert.equal(calls[1].url, "/v1/chat/completions");
      assert.ok(
        !JSON.stringify(calls).includes("private") &&
          !JSON.stringify(calls).includes("no summary sent"),
      );
      assert.equal(
        await p.evaluate(async () => (await window.atlas.read()).links.length),
        0,
      );
      await p.getByLabel("采纳建议 1").check();
      await snap("review");
      await p.getByLabel("关联理由 1").fill("我的理由");
      await click("建立 1 条关联");
      await p.locator("dialog").waitFor({ state: "hidden" });
      await p.reload();
      await click("关系图谱");
      await p.locator(".plane line").waitFor();
      const d = await p.evaluate(() => window.atlas.read());
      assert.equal(d.links.length, 1);
      assert.equal(d.links[0].reason, "我的理由");
      await click("设置");
      await click("移除配置");
      await p.getByText("已移除本机配置").waitFor();
      assert.ok(!fs.existsSync(path.join(db, "runtime", "ai.key")));
    } finally {
      if (app) await app.close();
      server.closeAllConnections();
      server.close();
    }
  },
);

test("DeepSeek contract, failed replacement, bound key, cancellation and no leakage", async () => {
  const dir = fs.mkdtempSync(path.resolve("test-output", "ds-"));
  fs.mkdirSync(path.join(dir, "runtime"));
  const safeStorage = {
    isAsyncEncryptionAvailable: async () => true,
    encryptStringAsync: async (s) => Buffer.from(s),
    decryptStringAsync: async (s) => ({ result: s.toString() }),
  };
  const payloads = [];
  const net = {
    fetch: async (url, opts) => {
      payloads.push([url, JSON.parse(opts.body), opts.headers.Authorization]);
      if (opts.headers.Authorization === "Bearer bad")
        return { ok: false, status: 401 };
      if (payloads.length === 3)
        return new Promise((_, reject) =>
          opts.signal.addEventListener("abort", () =>
            reject(new Error("stop")),
          ),
        );
      return {
        ok: true,
        json: async () => ({
          choices: [{ message: { content: '{"ok":true}' } }],
        }),
      };
    },
  };
  const a = require("../desktop/ai.cjs").createAI({
    root: dir,
    net,
    safeStorage,
  });
  const cfg = await a("status");
  await a("connect", { ...cfg, key: "example" });
  assert.deepEqual(await a("status"), { ...cfg, ready: true });
  assert.equal(payloads[0][0], "https://api.deepseek.com/chat/completions");
  assert.equal(payloads[0][1].response_format.type, "json_object");
  assert.equal(payloads[0][1].thinking.type, "disabled");
  await assert.rejects(
    a("connect", { ...cfg, url: "https://example.org" }),
    /API Key/,
  );
  assert.equal(payloads.length, 1);
  await assert.rejects(a("connect", { ...cfg, key: "bad" }), /无效/);
  const pending = a("connect", cfg);
  while (payloads.length < 3) await new Promise((r) => setTimeout(r, 10));
  await a("cancel");
  await assert.rejects(pending, /停止/);
  assert.equal(payloads[2][2], "Bearer example");
  await a("clear");
});
