import { test } from "node:test";
import { marked } from "marked";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { sources, readMarkdown, verify } from "./sources.mjs";
import { render } from "../src/lib/markdown.ts";
import { collection } from "../src/lib/collection.ts";
import { catalog } from "../src/lib/routes.ts";
import { prepare } from "../src/lib/search.ts";

const metadata = { stable: { tag: "v2.14.0" }, beta: { tag: "v2.15.0-beta.7" } };
const [stable, beta, sdk] = sources(metadata);
const sample = {
  ...beta,
  lang: "en-us",
  source: "docs/en-us/guide/sample.md",
  url: "/en-us/beta/guide/sample/",
  slug: "guide/sample",
};

test("metadata controls desktop channels and rejects unsafe tags before any downloads", () => {
  assert.equal(stable.sha, "29a0ae45795d1379d539439b22d53ca1c421335e");
  assert.equal(beta.sha, "935af758f39b1a46e681ebad7583c1ecf97327b7");
  assert.match(sdk.tag, /^v\d+\.\d+\.\d+$/);
  assert.match(sdk.digest, /^[0-9a-f]{64}$/);
  assert.deepEqual(sources({ ...metadata, beta: null }), [stable, sdk]);
  const future = sources({ stable: { tag: "v3.1.0" }, beta: { tag: "v3.2.0-beta.1" } });
  assert.equal(future[0].tag, "v3.1.0");
  assert.equal(future[1].tag, "v3.2.0-beta.1");
  assert.deepEqual(future[2], sdk);
  for (const tag of ["main", "../v1.0.1", "v1.2.3-beta.1", "v3.4.2?x", "v1.1.1#x", null]) {
    assert.throws(() => sources({ ...metadata, stable: { tag } }), /Invalid release/);
  }
  assert.throws(() => sources({ ...metadata, beta: stable }), /Invalid release/);
  assert.throws(() => verify({ ...sdk, files: { "sdk/README.md": "unreviewed" } }), /digest mismatch/);
});

test("archive filtering never follows symlinks, accepts only published paths and bounds records", () => {
  function entry(path, type = "0", size = 10) {
    const header = Buffer.alloc(512);
    header.write("tag/" + path);
    header.write(size.toString(8).padStart(11, "0"), 124);
    header.write(type, 156);
    return Buffer.concat([header, Buffer.alloc(512, 65)]);
  }
  const required = ["en-us", "zh-cn"].flatMap((lang) =>
    ["", "guide/", "development/"].map((folder) => "docs/" + lang + "/" + folder + "README.md"),
  );
  const base = Buffer.concat(required.map((path) => entry(path)));
  const untrusted = [
    entry("docs/en-us/link.md", "2"),
    entry("docs/en-us/malware.js"),
    entry("tests/README.md"),
  ];
  assert.deepEqual(Object.keys(readMarkdown(Buffer.concat([base, ...untrusted]), "stable")), required);
  assert.throws(
    () => readMarkdown(Buffer.concat([base, entry("docs/en-us/../escape.md")]), "stable"),
    /Invalid Markdown/,
  );
  assert.throws(
    () => readMarkdown(Buffer.concat([base, entry(required[0])]), "stable"),
    /Invalid Markdown/,
  );
  assert.throws(() => readMarkdown(entry("docs/en-us/README.md", "0", 4096), "stable"), /Short archive/);
  assert.throws(() => readMarkdown(Buffer.alloc(30), "stable"), /header/);
});

test("raw HTML, external embeds and executable destinations cannot become active markup", () => {
  const { resolveLink } = catalog([]);
  const bad = [
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    "java\\script:x",
    "java\tscript:x",
    "data:text/html,test",
    "//untrusted.test",
    "file:///etc/passwd",
    "ftp://host",
    "https://user:secret@example.com",
    "%2f%2funtrusted.test",
    "../../../../outside.md",
  ];
  for (const href of bad) assert.equal(resolveLink(sample, href), undefined, href);
  const md = [
    "# Example",
    "",
    "<script>throw Error(1)</script>",
    "",
    '<a id="x" name="td-main" onclick="alert(1)">bad</a>',
    '<iframe src="https://example.com/"></iframe>',
    "",
    "![External](https://example.com/pixel) [a](javascript:alert%281%29) [b](data:text/html,hello)",
    "",
    "<img src=x onerror=alert(1)>",
    "",
    "[Allowed](https://example.com/)",
    "",
    '<a id="rule-trusted-anchor"></a>',
    "",
    "## 网络设置",
    "",
    "## 网络设置",
    "",
    "```html",
    "<script>example()</script>",
    "```",
  ].join("\n");
  const { html, headings } = render(md, sample, resolveLink);
  assert.doesNotMatch(
    html,
    /<(?:script|iframe|img|object|embed)|javascript:|data:text|onclick|onerror|name="td-main"/i,
  );
  assert.match(html, /href="https:\/\/example.com\/"/);
  assert.match(html, /&lt;script&gt;example/);
  assert.match(html, /id="rule-trusted-anchor"/);
  assert.deepEqual(
    headings.map((h) => h.id),
    ["网络设置", "网络设置-1"],
  );
});

test("relative Markdown, explicit locales, fragments and repository source links stay versioned", () => {
  const files = { "docs/en-us/guide/README.md": "# Guide", "docs/zh-cn/guide/README.md": "# 指南" };
  const { resolveLink } = catalog([{ ...beta, files }]);
  assert.equal(resolveLink(sample, "README.md#contents"), "/en-us/beta/guide/#contents");
  assert.equal(
    resolveLink(sample, "../../zh-cn/guide/README.md#连接"),
    "/zh-cn/beta/guide/#" + encodeURIComponent("连接"),
  );
  assert.equal(resolveLink(sample, "./"), "/en-us/beta/guide/");
  assert.equal(resolveLink(sample, "#contents"), "#contents");
  assert.equal(
    resolveLink(sample, "../../../src/file.ts"),
    "https://github.com/" + beta.repo + "/blob/" + beta.sha + "/src/file.ts",
  );
  assert.throws(() => resolveLink(sample, "missing.md"), /Missing linked document/);
});

test("CJK and keyboard search supports width folding, multi-word terms, literal punctuation and scope", () => {
  const docs = [
    { url: "/zh-cn/development/setup/", title: "开发", sections: [["rdp", "RDP 登录", "远程主机配置"]] },
    { url: "/zh-cn/guide/setup/", title: "连接方式", sections: [["rdp", "RDP 登录", "远程主机配置"]] },
    { url: "/zh-cn/guide/keys/", title: "快捷键", sections: [["", "", "匹配字符 [.*]"]] },
  ];
  const find = prepare(docs);
  assert.equal(find("ｒＤＰ")[0].url, "/zh-cn/guide/setup/#rdp");
  assert.equal(find("主机 RDP")[0].url, "/zh-cn/guide/setup/#rdp");
  assert.equal(find("快捷键")[0].title, "快捷键");
  assert.equal(find("[.*]")[0].title, "快捷键");
  assert.equal(prepare(docs, "development")("rdp")[0].title, "开发");
  assert.deepEqual(find("  "), []);
  assert.deepEqual(find("登录 缺失"), []);
});

const data = JSON.parse(readFileSync(new URL("../.data/sources.json", import.meta.url), "utf8"));
const releases = JSON.parse(
  readFileSync(new URL("../../../packages/content/releases.json", import.meta.url), "utf8"),
);
const { pages, searchIndex } = collection(data, releases);

test("SDK catalogue keeps every populated cell and links directly to indexed methods", () => {
  const markdown = data.find((source) => source.channel === "sdk").files["sdk/api.md"];
  const table = marked.lexer(markdown).find((token) => token.type === "table");
  const methods = table.rows.map((row) => row[0].tokens[0].text);
  const values = table.rows.flatMap((row) => row.slice(1).filter((cell) => cell.text));
  for (const lang of ["zh-cn", "en-us"]) {
    const api = pages.get("/" + lang + "/sdk/api/");
    const links = api.headings.filter((h) => h.depth === 3);
    assert.deepEqual(links.map((h) => h.title).sort(), [...methods].sort());
    assert.equal(api.html.match(/<dd>/g).length, values.length);
    const find = prepare([api.search]);
    const method = links.find((h) => h.title.includes(".")) ?? links[0];
    assert.equal(find(method.title)[0].url, api.url + "#" + method.id);
  }
});

test("synced release sources cover both languages and every internal Markdown target exists", () => {
  for (const source of data) verify(source);
  const covered = new Set();
  for (const page of pages.values()) {
    covered.add(page.channel + ":" + page.source);
    const other = page.lang === "zh-cn" ? "en-us" : "zh-cn";
    assert.ok(pages.has(page.url.replace(page.lang, other)), page.url);
    assert.doesNotMatch(page.html, /<(?:script|iframe|img|object|embed|style)\b/i);
    for (const [, href] of page.html.matchAll(/href="([^"]+)"/g)) {
      if (/^(https:|mailto:)/.test(href)) continue;
      const [path, hash] = href.split("#");
      const target = pages.get(path || page.url);
      assert.ok(target, page.url + " → " + href);
      if (hash) {
        const id = decodeURIComponent(hash);
        assert.ok(id === target.id || target.html.includes('id="' + id + '"'), page.url + " → " + href);
      }
    }
  }
  for (const { files, channel } of data)
    for (const name of Object.keys(files)) {
      // Bilingual example dispatchers redirect to the more specific language pages.
      if (files[name.replace(/README\.md$/, "README.en-us.md")] && name.endsWith("/README.md")) continue;
      assert.ok(covered.has(channel + ":" + name), channel + ":" + name);
    }
});

test("release search stays bounded by locale and channel and finds everyday connection tasks", (t) => {
  for (const lang of ["en-us", "zh-cn"])
    for (const { channel } of data) {
      const index = searchIndex(lang, channel);
      const size = gzipSync(JSON.stringify(index)).length;
      t.diagnostic(lang + " " + channel + " " + size + " bytes gzipped");
      assert.ok(size < 600 * 1024, "search payload exceeded 600 KiB compressed");
      const find = prepare(index);
      if (channel !== "sdk") {
        const prefix = "/" + lang + "/" + (channel === "beta" ? "beta/" : "");
        const shortcuts = pages.get(prefix + "guide/shortcuts/");
        if (shortcuts)
          assert.ok(find(shortcuts.title).some((hit) => hit.url.split("#")[0] === shortcuts.url));
        const methods = pages.get(prefix + "guide/connection-methods/");
        if (methods) assert.ok(find("rdp").some((hit) => hit.url.split("#")[0] === methods.url));
      }
      const start = performance.now();
      for (const query of [
        "host.describe",
        "SSH",
        "命令历史",
        "快捷键",
        "plugin api",
        "profile",
        "mount",
        "a".repeat(128),
      ]) {
        const results = find(query);
        assert.ok(results.length <= 24);
        assert.ok(results.every((hit) => pages.has(hit.url.split("#")[0])));
      }
      assert.ok(performance.now() - start < 1500, "interactive searches exceeded 1.5s for 8 queries");
    }
});
