import { readdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const root = "apps/web/dist";
const assets = (await readdir(`${root}/assets`))
  .filter((f) => /\.(js|css)$/.test(f))
  .map((f) => `./assets/${f}`);
const id = createHash("sha256")
  .update(JSON.stringify(assets))
  .digest("hex")
  .slice(0, 12);
await writeFile(`${root}/app-assets.json`, JSON.stringify(assets));
const worker = await readFile(`${root}/sw.js`, "utf8");
await writeFile(`${root}/sw.js`, worker.replaceAll("BUILD_ID", id));
console.log(
  `Caché offline ${id}: ${assets.length} archivos, incluido OCR diferido.`,
);
