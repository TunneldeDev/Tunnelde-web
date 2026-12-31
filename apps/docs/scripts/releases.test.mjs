import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { candidate } from "./refresh.mjs";
import { sources, sdk, snapshot, digest, verifySnapshots } from "./sources.mjs";
import { collection } from "../src/lib/collection.ts";

const data = JSON.parse(readFileSync(new URL("../.data/sources.json", import.meta.url), "utf8"));
const source = (channel) => data.find((item) => item.channel === channel);
const nextMajor = Number(sdk.tag.split(".")[0].slice(1)) + 1;
const sdkTag = "v" + nextMajor + ".0.0";
const sha = "c".repeat(40);

function release(repo, tag) {
  return {
    draft: false,
    prerelease: tag.includes("-beta."),
    tag_name: tag,
    published_at: "2026-01-01T00:00:00Z",
    html_url: "https://github.com/" + repo + "/releases/tag/" + tag,
  };
}

// Build a small, in-memory archive. No live pin, snapshot or release metadata is changed.
function archive(files) {
  const blocks = [];
  for (const [name, content] of Object.entries(files)) {
    const header = Buffer.alloc(512);
    const bytes = Buffer.from(content);
    header.write("tag/" + name);
    header.write(bytes.length.toString(8).padStart(11, "0"), 124);
    header.write("0", 156);
    blocks.push(header, bytes, Buffer.alloc((512 - (bytes.length % 512)) % 512));
  }
  return gzipSync(Buffer.concat(blocks));
}

function mockRelease(t, { repo, tag, files, releaseFields = {}, commit = sha }) {
  const requests = [];
  const base = "https://api.github.com/repos/" + repo + "/";
  t.mock.method(globalThis, "fetch", async (url, options) => {
    requests.push(url);
    assert.equal(options.redirect, "error");
    assert.equal(options.method ?? "GET", "GET");
    if (url === base + "releases/" + (repo === sdk.repo ? "latest" : "tags/" + tag))
      return Response.json({ ...release(repo, tag), ...releaseFields });
    if (url === base + "commits/" + encodeURIComponent("refs/tags/" + tag)) {
      assert.equal(options.headers.Accept, "application/vnd.github.sha");
      return new Response(commit);
    }
    assert.equal(url, "https://codeload.github.com/" + repo + "/tar.gz/" + commit);
    assert.equal(options.headers.Authorization, undefined);
    return new Response(archive(files));
  });
  return requests;
}

test("promoting a beta removes beta pages, selector options and search records without editing the snapshot", () => {
  const metadata = { stable: { tag: "v11.0.0" }, beta: null };
  const beta = source("beta") ?? source("stable");
  const promoted = { ...beta, channel: "stable", tag: metadata.stable.tag, digest: digest(beta.files) };
  const current = [promoted, source("sdk")];
  const library = collection(current, metadata);
  assert.deepEqual([...library.tags.keys()], ["stable", "sdk"]);
  for (const lang of ["zh-cn", "en-us"]) {
    for (const path of ["", "guide/", "development/", "sdk/"])
      assert.ok(library.pages.has("/" + lang + "/" + path));
    assert.ok(library.indexName(lang, "stable").includes(metadata.stable.tag));
    assert.throws(() => library.indexName(lang, "beta"), /Unavailable/);
    assert.throws(() => library.searchIndex(lang, "beta"), /Unavailable/);
    const index = library.searchIndex(lang, "stable");
    assert.ok(index.every((doc) => doc.url.startsWith("/" + lang + "/") && !doc.url.includes("/beta/")));
    assert.ok(index.some((doc) => doc.url.endsWith("/sdk/")));
  }
  for (const page of library.allPages) {
    assert.notEqual(page.channel, "beta");
    assert.doesNotMatch(page.html, /href="\/(?:en-us|zh-cn)\/beta\//);
  }
  for (const old of [undefined, null, { tag: "v11.0.0-beta.8" }, { tag: "v10.9.3-beta.9" }]) {
    verifySnapshots(current, { ...metadata, beta: old });
  }
  assert.throws(() => verifySnapshots([...current, beta], metadata), /channels changed/);
  assert.throws(
    () => verifySnapshots(current, { stable: { tag: "v11.0.1" }, beta: null }),
    /Stale docs/,
  );
  assert.throws(
    () => verifySnapshots([{ ...promoted, files: {} }, source("sdk")], metadata),
    /digest mismatch/,
  );
});

for (const channel of ["stable", "beta"]) {
  test(
    "future " +
      channel +
      " resolves a published tag to an exact commit and supports English-only additions",
    async (t) => {
      const refs = sources({ stable: { tag: "v3.9.0" }, beta: { tag: "v3.10.0-beta.2" } });
      const ref = refs.find((item) => item.channel === channel);
      const files = { "docs/en-us/guide/next.md": "# Future guide\n\n[Guide](README.md)" };
      for (const lang of ["zh-cn", "en-us"]) {
        for (const section of ["", "guide/", "development/"])
          files["docs/" + lang + "/" + section + "README.md"] = "# " + section + "Index";
      }
      mockRelease(t, { ...ref, files });
      const result = await snapshot(ref);
      assert.equal(result.sha, sha);
      assert.equal(result.digest, digest(files));
      const stable = { ...result, channel: "stable", tag: "v3.9.0" };
      const metadata = { stable, beta: channel === "beta" ? result : null };
      const library = collection([stable, ...(metadata.beta ? [result] : []), source("sdk")], metadata);
      const slug = channel === "beta" ? "/beta/guide/" : "/guide/";
      const fallback = library.pages.get("/zh-cn" + slug + "next/");
      assert.equal(fallback.englishOnly, true);
      assert.equal(fallback.source, "docs/en-us/guide/next.md");
      assert.equal(library.pages.get("/en-us" + slug + "next/").englishOnly, false);
    },
  );
}

test("default SDK sync uses only the pinned archive even if an update is available", async (t) => {
  const requests = mockRelease(t, { ...sdk, files: source("sdk").files, commit: sdk.sha });
  const result = await snapshot(sdk);
  assert.equal(result.digest, sdk.digest);
  assert.equal(requests.length, 1);
});

test("SDK refresh validates the next release, computes its content digest and leaves the active pin alone", async (t) => {
  const files = { ...source("sdk").files, "docs/en-us/development/next.md": "# New feature" };
  mockRelease(t, { ...sdk, tag: sdkTag, files });
  assert.deepEqual(await candidate(), { tag: sdkTag, sha, digest: digest(files) });
  assert.notEqual(sdk.tag, sdkTag);
});

test("SDK refresh is idempotent and rejects changes under the same tag", async (t) => {
  const config = { ...sdk, commit: sdk.sha, files: source("sdk").files };
  mockRelease(t, config);
  assert.equal(await candidate(), null);
  t.mock.restoreAll();
  mockRelease(t, { ...config, commit: sha });
  await assert.rejects(candidate(), /changed under/);
  t.mock.restoreAll();
  mockRelease(t, { ...config, files: { ...config.files, "README.md": "# Modified" } });
  await assert.rejects(candidate(), /changed under/);
});

test("SDK refresh rejects draft, beta, downgrade, malformed reference and incomplete archives", async (t) => {
  for (const opts of [
    { releaseFields: { draft: true } },
    { releaseFields: { prerelease: true } },
    { releaseFields: { published_at: null } },
    { releaseFields: { html_url: "https://example.org" } },
    { tag: "v0.0.0" },
    { tag: "v1.2.0-beta.1" },
    { tag: "v1.2.0/../../" },
    { commit: "main" },
    { files: {} },
    { files: { ...source("sdk").files, "sdk/api.md": "# No methods" } },
    {
      files: {
        ...source("sdk").files,
        "docs/en-us/development/next.md": "# New\n\n[Missing](missing.md)",
      },
    },
  ]) {
    mockRelease(t, { repo: sdk.repo, tag: sdkTag, files: source("sdk").files, ...opts });
    await assert.rejects(candidate(), /Invalid release|Unexpected public release|downgrade|Missing/);
    t.mock.restoreAll();
  }
});
