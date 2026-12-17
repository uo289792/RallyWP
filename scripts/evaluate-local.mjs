import sharp from "sharp";
import { createWorker, PSM } from "tesseract.js";
import { combineLocal } from "@rallywp/recognition/local";
import { coordinate } from "@rallywp/domain";
import { writeFile, mkdir, readFile } from "node:fs/promises";
await mkdir(".local", { recursive: true });
const worker = await createWorker("eng", 1, {
  langPath: "node_modules/@tesseract.js-data/eng/4.0.0_best_int",
  cachePath: ".local",
});
try {
  const image = process.argv[2] ?? ".local/roadbook-28.jpg";
  await worker.setParameters({
    tessedit_pageseg_mode: PSM.SPARSE_TEXT,
    preserve_interword_spaces: "1",
  });
  const initial = (
    await worker.recognize(
      image,
      { rotateAuto: true },
      { text: true, blocks: true },
    )
  ).data;
  const angle = ((initial.rotateRadians ?? 0) * 180) / Math.PI;
  const metadata = await sharp(image).metadata();
  const width = metadata.width,
    height = metadata.height;
  const passes = [];
  const lines = (data, area) =>
    data.blocks?.flatMap((b) =>
      b.paragraphs.flatMap((p) =>
        p.lines.flatMap((l) => {
          const words = l.words.filter((w) =>
            /\d{1,3}[°º]\d{1,2}[.,]\d{3,6}['′’]?[NSEW]/i.test(w.text),
          );
          return (words.length ? words : [l]).map((l) => ({
            text: l.text,
            confidence: l.confidence,
            box: {
              x: ((area.left + l.bbox.x0 / area.scale) / width) * 1000,
              y: ((area.top + l.bbox.y0 / area.scale) / height) * 1000,
              width: ((l.bbox.x1 - l.bbox.x0) / area.scale / width) * 1000,
              height: ((l.bbox.y1 - l.bbox.y0) / area.scale / height) * 1000,
            },
          }));
        }),
      ),
    ) ?? [];
  const region = {
    left: Math.round(width * 0.55),
    top: Math.round(height * 0.125),
    width: Math.round(width * 0.45),
    height: Math.round(height * 0.82),
  };
  const column = await sharp(image)
    .extract(region)
    .rotate(angle, { background: "#fff" })
    .png()
    .toBuffer({ resolveWithObject: true });
  const columnWidth = Math.round(region.width * 2.7);
  const columnImage = await sharp(column.data)
    .resize(columnWidth)
    .normalize()
    .png()
    .toBuffer();
  const columnResult = await worker.recognize(
    columnImage,
    {},
    { text: true, blocks: true },
  );
  passes.push(
    lines(columnResult.data, {
      ...region,
      scale: columnWidth / column.info.width,
    }),
  );
  const rotated = await sharp(image)
    .rotate(angle, { background: "#fff" })
    .png()
    .toBuffer({ resolveWithObject: true });
  const fixed = await sharp(rotated.data)
    .extract({
      left: Math.floor((rotated.info.width - width) / 2),
      top: Math.floor((rotated.info.height - height) / 2),
      width,
      height,
    })
    .png()
    .toBuffer();
  for (let top = 0; top < height - 80; top += Math.round(height * 0.18)) {
    const left = Math.round(width * 0.5),
      areaWidth = width - left,
      areaHeight = Math.min(Math.round(height * 0.3), height - top);
    const buffer = await sharp(fixed)
      .extract({ left, top, width: areaWidth, height: areaHeight })
      .resize(Math.round(areaWidth * 2.7))
      .normalize()
      .png()
      .toBuffer();
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
    const { data } = await worker.recognize(
      buffer,
      {},
      { text: true, blocks: true },
    );
    passes.push(lines(data, { left, top, scale: 2.7 }));
  }
  const result = combineLocal(passes, "sample");
  const truth = JSON.parse(
    await readFile("fixtures/roadbook-28.expected.json", "utf8"),
  ).blocks;
  const key = (p) =>
    `${coordinate(p.latitudeText, "lat").toFixed(10)}:${coordinate(p.longitudeText, "lon").toFixed(10)}`;
  const expected = new Set(truth.map(key)),
    actual = new Set(result.drafts.map(key));
  const exact = [...actual].filter((x) => expected.has(x)).length;
  const metrics = {
    expectedCoordinatePairs: expected.size,
    detectedCoordinatePairs: actual.size,
    exactCoordinatePairs: exact,
    unexpectedCoordinatePairs: actual.size - exact,
    missingCoordinatePairs: expected.size - exact,
    waypointNumbersAutomatic: false,
    engine:
      "Tesseract.js 6, Node/Sharp preprocessing; browser Canvas results may differ",
    angle,
  };
  await writeFile(
    ".local/ocr-evaluation.json",
    JSON.stringify({ metrics, result }, null, 2),
  );
  console.log(JSON.stringify(metrics, null, 2));
} finally {
  await worker.terminate();
}
