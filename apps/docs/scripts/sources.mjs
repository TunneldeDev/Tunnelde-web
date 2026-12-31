import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { gunzipSync } from "node:zlib";
import sdkPin from "./sdk-pin.json" with { type: "json" };

const desktop = "TunneldeDev/Tunnelde";
export const sdkRepo = "TunneldeDev/Tunnelde-plugin-sdk";
const audited = new Map([
  [
    "v2.14.0",
    {
      sha: "29a0ae45795d1379d539439b22d53ca1c421335e",
      digest: "4b2e384942c05987840a0ebd1e34c0a0cced7ab7bf1757e63c643e0e8885c674",
    },
  ],
  [
    "v2.15.0-beta.7",
    {
      sha: "935af758f39b1a46e681ebad7583c1ecf97327b7",
      digest: "334d26f4e3f65b5828496deb7ca9e7355f75d551d02c80590cdc88af54f4a383",
    },
  ],
]);

function validateTag(tag, channel) {
  const pattern = channel === "beta" ? /^v\d+\.\d+\.\d+-beta\.\d+$/ : /^v\d+\.\d+\.\d+$/;
  if (
    typeof tag !== "string" ||
    tag.length > 64 ||
    !pattern.test(tag) ||
    tag.match(/\d+/g).some((n) => !Number.isSafeInteger(Number(n)) || String(Number(n)) !== n)
  )
    throw new Error("Invalid release tag for " + channel);
}

// Beta is offered only when the eventual stable version is newer than the current one.
export function compareVersions(left, right) {
  const parts = (tag) => tag.slice(1).split("-")[0].split(".").map(Number);
  const a = parts(left),
    b = parts(right);
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

validateTag(sdkPin.tag, "sdk");
if (!/^[0-9a-f]{40}$/.test(sdkPin.sha) || !/^[0-9a-f]{64}$/.test(sdkPin.digest))
  throw new Error("Invalid SDK pin");
export const sdk = Object.freeze({
  channel: "sdk",
  repo: sdkRepo,
  tag: sdkPin.tag,
  sha: sdkPin.sha,
  digest: sdkPin.digest,
});

export function sources(metadata) {
  function release(channel) {
    const tag = metadata[channel]?.tag;
    validateTag(tag, channel);
    return { channel, repo: desktop, tag, ...audited.get(tag) };
  }
  const stable = release("stable");
  const beta = metadata.beta == null ? null : release("beta");
  return beta && compareVersions(beta.tag, stable.tag) > 0 ? [stable, beta, sdk] : [stable, sdk];
}

// Hash selected Markdown independently of archive metadata or compression.
export function digest(files) {
  const entries = Object.keys(files)
    .sort()
    .map((name) => [name, files[name]]);
  return createHash("sha256").update(JSON.stringify(entries)).digest("hex");
}

export function verify(source) {
  const pin = source.channel === "sdk" ? sdk : audited.get(source.tag);
  if (!/^[0-9a-f]{40}$/.test(source.sha) || (pin && source.sha !== pin.sha))
    throw new Error("Invalid documentation commit for " + source.tag);
  const expected = pin?.digest ?? source.digest;
  if (!expected || (source.digest && source.digest !== expected) || digest(source.files) !== expected)
    throw new Error("Documentation digest mismatch for " + source.tag);
}

export function verifySnapshots(data, metadata) {
  const expected = sources(metadata);
  if (expected.length !== data.length) throw new Error("Release channels changed. Please sync docs.");
  for (const ref of expected) {
    const snapshot = data.find((source) => source.channel === ref.channel);
    if (!snapshot || snapshot.repo !== ref.repo || snapshot.tag !== ref.tag)
      throw new Error("Stale docs snapshot. Run pnpm sync in apps/docs.");
    verify(snapshot);
  }
}

const maxArchive = 96 * 1024 * 1024;
const maxDocument = 1024 * 1024;
const safeName = /^(?:[A-Za-z0-9_-][A-Za-z0-9_.-]*\/)*[A-Za-z0-9_-][A-Za-z0-9_.-]*\.md$/;
const localized = /^docs\/(zh-cn|en-us)\//;
const policies = /^(CONTRIBUTING|SECURITY)(\.zh-cn)?\.md$/;
const extras =
  /^(README|MIGRATION|sdk\/(README|api)|examples\/(?:[a-z0-9-]+\/)*README(?:\.(?:zh-cn|en-us))?)\.md$/;

// Git archives use short, regular ustar entries for these paths. Read just those
// bytes in memory. No archive entry, symlink, mode or path reaches the filesystem.
export function readMarkdown(archive, channel) {
  const files = Object.create(null);
  const decoder = new TextDecoder("utf-8", { fatal: true });
  for (let offset = 0; offset < archive.length;) {
    const header = archive.subarray(offset, offset + 512);
    if (header.length !== 512) throw new Error("Short archive header");
    if (!header[0]) break;
    const field = (start, length) => header.toString("utf8", start, start + length).split("\0")[0];
    const sizeField = field(124, 12).trim();
    if (!/^[0-7]+$/.test(sizeField)) throw new Error("Invalid entry size");
    const size = parseInt(sizeField, 8);
    const start = offset + 512;
    offset = start + Math.ceil(size / 512) * 512;
    if (offset > archive.length) throw new Error("Short archive entry");
    if (header[156] !== 48 && header[156] !== 0) continue;
    const name = [field(345, 155), field(0, 100)].filter(Boolean).join("/");
    const path = name.slice(name.indexOf("/") + 1);
    if (!(localized.test(path) || (channel === "sdk" ? extras : policies).test(path))) continue;
    if (!path.endsWith(".md")) continue;
    if (!safeName.test(path) || size > maxDocument || path in files)
      throw new Error("Invalid Markdown entry");
    files[path] = decoder.decode(archive.subarray(start, start + size)).replaceAll("\r\n", "\n");
  }
  for (const lang of ["en-us", "zh-cn"]) {
    const required = channel === "sdk" ? ["", "development/"] : ["", "guide/", "development/"];
    for (const folder of required) {
      if (!files["docs/" + lang + "/" + folder + "README.md"])
        throw new Error("Missing " + channel + " index in " + lang);
    }
  }
  if (channel === "sdk" && !files["sdk/api.md"]) throw new Error("Missing SDK API");
  return files;
}

async function download(url, limit, headers = {}, onRateLimit) {
  const response = await fetch(url, { headers, redirect: "error", signal: AbortSignal.timeout(90000) });
  if (
    (response.status === 403 || response.status === 429) &&
    response.headers.get("x-ratelimit-remaining") === "0"
  ) {
    if (onRateLimit && !process.env.GITHUB_TOKEN && !process.env.CI) return onRateLimit();
    throw new Error("GitHub rate limit reached. Retry after reset or set GITHUB_TOKEN.");
  }
  if (!response.ok) throw new Error("GitHub documentation request failed (" + response.status + ")");
  const chunks = [];
  let length = 0;
  for await (const chunk of response.body) {
    length += chunk.length;
    if (length > limit) throw new Error("GitHub response exceeded size limit");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function github(repo, path, accept = "application/vnd.github+json") {
  if (repo !== desktop && repo !== sdkRepo) throw new Error("Unexpected documentation repository");
  const headers = { Accept: accept };
  if (process.env.GITHUB_TOKEN) headers.Authorization = "Bearer " + process.env.GITHUB_TOKEN;
  const endpoint = "repos/" + repo + "/" + path;
  const limit = 4 * 1024 * 1024;
  const response = await download("https://api.github.com/" + endpoint, limit, headers, () => {
    // Optional local fallback for exhausted anonymous quotas. No token extraction.
    try {
      return execFileSync(
        "gh",
        ["api", "--hostname", "github.com", "--method", "GET", endpoint, "-H", "Accept: " + accept],
        { timeout: 30000, maxBuffer: limit, stdio: ["ignore", "pipe", "ignore"], windowsHide: true },
      );
    } catch {
      throw new Error("GitHub rate limit reached. Retry after reset or set GITHUB_TOKEN.");
    }
  });
  return response.toString("utf8").trim();
}

export async function publishedRelease(repo, channel, tag) {
  if (tag !== undefined) validateTag(tag, channel);
  const endpoint = tag === undefined ? "latest" : "tags/" + tag;
  const row = JSON.parse(await github(repo, "releases/" + endpoint));
  validateTag(row?.tag_name, channel);
  if (
    row.draft !== false ||
    row.prerelease !== (channel === "beta") ||
    (tag && row.tag_name !== tag) ||
    !Number.isFinite(Date.parse(row.published_at)) ||
    row.html_url !== "https://github.com/" + repo + "/releases/tag/" + row.tag_name
  )
    throw new Error("Unexpected public release for " + channel);
  return row.tag_name;
}

export async function commit({ repo, tag }) {
  const path = "commits/" + encodeURIComponent("refs/tags/" + tag);
  const sha = await github(repo, path, "application/vnd.github.sha");
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error("Invalid release commit");
  return sha;
}

// Pin refresh downloads a candidate before it is trusted by normal sync.
export async function downloadSource({ repo, channel, tag, sha }) {
  validateTag(tag, channel);
  if (repo !== (channel === "sdk" ? sdkRepo : desktop))
    throw new Error("Unexpected documentation repository");
  sha ??= await commit({ repo, tag });
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error("Invalid release commit");
  const bytes = await download("https://codeload.github.com/" + repo + "/tar.gz/" + sha, maxArchive);
  const archive = gunzipSync(bytes, { maxOutputLength: maxArchive });
  const files = readMarkdown(archive, channel);
  return { repo, channel, tag, sha, files, digest: digest(files) };
}

export async function snapshot(ref) {
  if (!ref.sha && ref.channel !== "sdk") await publishedRelease(ref.repo, ref.channel, ref.tag);
  const result = await downloadSource(ref);
  verify(result);
  return result;
}
