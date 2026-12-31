import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { sources, snapshot, verifySnapshots } from "./sources.mjs";

const metadata = JSON.parse(await readFile("../../packages/content/releases.json", "utf8"));
const data = await Promise.all(sources(metadata).map(snapshot));
verifySnapshots(data, metadata);
await mkdir(".data", { recursive: true });
const temp = ".data/sources-" + process.pid + ".json";
await writeFile(temp, JSON.stringify(data) + "\n");
await rename(temp, ".data/sources.json");
for (const { repo, tag, sha, files } of data)
  console.log(repo, tag, sha, Object.keys(files).length, "Markdown files");
