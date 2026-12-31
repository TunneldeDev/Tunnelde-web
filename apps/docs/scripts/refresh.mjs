import { rename, writeFile, unlink } from "node:fs/promises";
import { compile } from "../src/lib/markdown.ts";
import { compareVersions, downloadSource, publishedRelease, sdk } from "./sources.mjs";

export async function candidate() {
  const { channel, repo } = sdk;
  const tag = await publishedRelease(repo, channel);
  if (compareVersions(tag, sdk.tag) < 0) throw new Error("Refusing an SDK downgrade");
  const source = await downloadSource({ repo, channel, tag });
  const { sha, digest } = source;
  if (tag === sdk.tag) {
    if (sha !== sdk.sha || digest !== sdk.digest)
      throw new Error("Published SDK changed under an existing tag");
    return null;
  }
  const pages = compile([source]);
  const api = pages.get("/en-us/sdk/api/");
  if (!api?.headings.some((heading) => heading.depth === 3) || !api.html.includes("<dl>"))
    throw new Error("Missing SDK method catalogue");
  for (const page of pages.values()) {
    for (const [, href] of page.html.matchAll(/href="([^"]+)"/g)) {
      if (!href.startsWith("/") && !href.startsWith("#")) continue;
      const [url, fragment] = href.split("#");
      const doc = pages.get(url || page.url);
      const id = decodeURIComponent(fragment || "");
      if (!doc || (id && doc.id !== id && !doc.html.includes('id="' + id + '"')))
        throw new Error("Unresolved SDK link from " + page.url + " to " + href);
    }
  }
  return { tag, sha, digest };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 1 || args[0] !== "--dry-run"))
    throw new Error("Usage: node scripts/refresh.mjs [--dry-run]");
  const pin = await candidate();
  if (!pin) console.log("Verified existing SDK pin", sdk.tag, sdk.sha);
  else if (args.length) console.log("Available SDK pin", pin);
  else {
    const file = new URL("sdk-pin.json", import.meta.url);
    const temp = new URL("sdk-pin." + process.pid + ".tmp", import.meta.url);
    await writeFile(temp, JSON.stringify(pin, null, 2) + "\n", { flag: "wx" });
    try {
      await rename(temp, file);
    } catch (error) {
      await unlink(temp);
      throw error;
    }
    console.log("Updated SDK pin", pin.tag, pin.sha, "Run node scripts/sync.mjs to refresh local docs.");
  }
}
