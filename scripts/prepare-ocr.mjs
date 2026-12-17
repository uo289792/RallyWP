import { mkdir, cp, readdir, writeFile } from "node:fs/promises";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const root = "apps/web/public/ocr";
await mkdir(`${root}/core`, { recursive: true });
await cp("node_modules/tesseract.js/LICENSE.md", `${root}/TESSERACT-JS-LICENSE.md`);
await cp("node_modules/tesseract.js-core/LICENSE", `${root}/TESSERACT-CORE-LICENSE.txt`);
await writeFile(`${root}/NOTICE.txt`, "OCR: Tesseract.js, Tesseract.js-core and English trained data (tesseract-ocr/tessdata), Apache-2.0. Sources: https://github.com/naptha/tesseract.js ; https://github.com/naptha/tesseract.js-core ; https://github.com/tesseract-ocr/tessdata\n");
await cp(
  "node_modules/tesseract.js/dist/worker.min.js",
  `${root}/worker.min.js`,
);
const files = await readdir("node_modules/tesseract.js-core");
for (const file of files.filter(
  (f) =>
    f.startsWith("tesseract-core") &&
    (f.endsWith(".js") || f.endsWith(".wasm")),
))
  await cp(`node_modules/tesseract.js-core/${file}`, `${root}/core/${file}`);
await cp(
  "node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
  `${root}/eng.traineddata.gz`,
);
const required = [
  "worker.min.js",
  "eng.traineddata.gz",
  ...files
    .filter(
      (f) =>
        f.includes("-lstm") && (f.endsWith(".wasm.js") || f.endsWith(".wasm")),
    )
    .map((f) => `core/${f}`),
];
await writeFile(
  `${root}/manifest.json`,
  JSON.stringify(
    await Promise.all(
      required.map(async (path) => {
        const bytes = await readFile(`${root}/${path}`);
        return {
          path,
          bytes: bytes.length,
          sha256: createHash("sha256").update(bytes).digest("hex"),
        };
      }),
    ),
  ),
);
console.log("OCR local preparado; sin CDN ni clave API.");
