// Writes the list of files and a version made from their content into sw.js. Run it before every upload:
//   node tools/release.mjs

import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

const root = join(import.meta.dirname, "..");
const NEEDED = ["data", "fonts", "icons", "js", "vendor"];

const filesIn = (folder) =>
  readdirSync(join(root, folder), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.name.endsWith(".txt"))
    .map((entry) => relative(root, join(entry.parentPath, entry.name)).replaceAll("\\", "/"));

const files = ["index.html", "manifest.webmanifest", "style.css", ...NEEDED.flatMap(filesIn).sort()];
const hash = createHash("sha256");
for (const file of files) hash.update(file).update(readFileSync(join(root, file)));

const list = ["./", ...files.filter((file) => file !== "index.html")];
const release = `/* release:start */
const VERSION = "${hash.digest("hex").slice(0, 12)}";
const FILES = ${JSON.stringify(list, null, 2).replace(/\n\]$/, ",\n]")};
/* release:end */`;
const worker = join(root, "sw.js");
writeFileSync(worker, readFileSync(worker, "utf8").replace(/\/\* release:start \*\/[^]*\/\* release:end \*\//, release));
console.log(`${files.length} files`);
