import { createWorker, PSM } from "tesseract.js";
import { writeFile } from "node:fs/promises";
const worker = await createWorker("eng", 1, {
  langPath: "node_modules/@tesseract.js-data/eng/4.0.0_best_int",
  cachePath: ".local",
  logger: (m) => {
    if (m.status === "recognizing text") process.stdout.write(".");
  },
});
try {
  await worker.setParameters({
    tessedit_pageseg_mode: PSM.SPARSE_TEXT,
    preserve_interword_spaces: "1",
  });
  const { data } = await worker.recognize(
    ".local/roadbook-28.jpg",
    { rotateAuto: true },
    { text: true, blocks: true },
  );
  await writeFile(".local/ocr-full.json", JSON.stringify(data, null, 2));
  console.log("\nROTATION", data.rotateRadians, "\n", data.text);
} finally {
  await worker.terminate();
}
