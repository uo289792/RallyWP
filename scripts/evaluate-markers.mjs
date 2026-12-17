import sharp from "sharp";
import { detectCircles } from "@rallywp/recognition/markers";
import { createWorker, PSM } from "tesseract.js";
const { data, info } = await sharp(".local/roadbook-28.jpg")
  .ensureAlpha()
  .raw()
  .toBuffer({ resolveWithObject: true });
const blocks = [
  { x: 840, y: 350, width: 150, height: 48 },
  { x: 870, y: 596, width: 150, height: 48 },
  { x: 898, y: 840, width: 150, height: 48 },
  { x: 934, y: 1086, width: 150, height: 48 },
  { x: 972, y: 1334, width: 150, height: 48 },
].map((b) => ({
  x: b.x / 1.2,
  y: b.y / 1.6,
  width: b.width / 1.2,
  height: b.height / 1.6,
}));
const circles = detectCircles(
  { width: info.width, height: info.height, data },
  blocks,
);
const worker = await createWorker("eng", 1, {
  langPath: "node_modules/@tesseract.js-data/eng/4.0.0_best_int",
  cachePath: ".local",
});
try {
  for (const circle of circles) {
    const crop = await sharp(".local/roadbook-28.jpg")
      .extract({
        left: Math.round(circle.x + circle.width * 0.09),
        top: Math.round(circle.y + circle.height * 0.16),
        width: Math.round(circle.width * 0.82),
        height: Math.round(circle.height * 0.68),
      })
      .resize({ width: 240 })
      .rotate(8.7, { background: "#fff" })
      .extend({ top: 20, bottom: 20, left: 20, right: 20, background: "#fff" })
      .normalize()
      .png()
      .toBuffer();
    const reads = [];
    for (const psm of [PSM.SINGLE_WORD, PSM.SINGLE_LINE]) {
      await worker.setParameters({
        tessedit_pageseg_mode: psm,
        tessedit_char_whitelist: "0123456789",
      });
      const { data } = await worker.recognize(crop);
      reads.push({ text: data.text.trim(), confidence: data.confidence });
    }
    console.log({ circle, reads });
  }
} finally {
  await worker.terminate();
}
