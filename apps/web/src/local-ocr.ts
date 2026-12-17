import { createWorker, PSM, type Page, type Worker } from "tesseract.js";
import { combineLocal, type OcrLine } from "@rallywp/recognition/local";
import type { Box } from "@rallywp/domain";
import { decodePhoto } from "./media";
import {
  detectCircles,
  attachWaypointNumbers,
  confirmMarkerNumber,
  type DigitReading,
  type NumberMarker,
} from "@rallywp/recognition/markers";
let worker: Worker | undefined;
let initializing: Promise<Worker> | undefined;
let progress: (text: string) => void = () => {};
const base = new URL("./ocr/", location.href).href;
export async function prepareOffline(report: (s: string) => void) {
  const response = await fetch(`${base}manifest.json`, { cache: "reload" });
  if (!response.ok)
    throw new Error(
      "No se encuentra el motor local. Vuelve a cargar la aplicación.",
    );
  if (!("caches" in globalThis) || !crypto.subtle)
    throw new Error(
      "Para preparar el modo offline, abre la aplicación mediante HTTPS o localhost.",
    );
  const names: { path: string; bytes: number; sha256: string }[] =
    await response.json();
  const cache = await caches.open("rallywp-ocr-v1");
  for (let i = 0; i < names.length; i++) {
    report(`Preparando OCR sin conexión: ${i + 1}/${names.length}`);
    const item = names[i];
    const url = base + item.path;
    const intact = async (r: Response) => {
      const bytes = await r.clone().arrayBuffer();
      if (bytes.byteLength !== item.bytes) return false;
      const hash = await crypto.subtle.digest("SHA-256", bytes);
      return (
        [...new Uint8Array(hash)]
          .map((n) => n.toString(16).padStart(2, "0"))
          .join("") === item.sha256
      );
    };
    const cached = await cache.match(url);
    if (!cached || !(await intact(cached))) {
      const r = await fetch(url, { cache: "reload" });
      if (!r.ok)
        throw new Error(
          "No se pudo descargar el motor OCR. Reintenta con conexión.",
        );
      if (!(await intact(r)))
        throw new Error(
          "La descarga del motor está incompleta. Reintenta con conexión.",
        );
      await cache.put(url, r);
    }
  }
  await getWorker(report);
  if ("storage" in navigator && navigator.storage.persist)
    await navigator.storage.persist().catch(() => false);
  localStorage.setItem("rallywp-ocr-ready", "1");
  report(
    "Reconocimiento local preparado. Ya puede utilizarse sin conexión en este navegador.",
  );
}
async function getWorker(report: (s: string) => void) {
  progress = report;
  if (!worker) {
    initializing ??= createWorker("eng", 1, {
      workerPath: `${base}worker.min.js`,
      corePath: `${base}core`,
      langPath: base,
      workerBlobURL: false,
      logger: (m) => {
        if (m.status === "recognizing text")
          progress(`Leyendo coordenadas: ${Math.round(m.progress * 100)} %`);
      },
    });
    try {
      worker = await initializing;
    } finally {
      initializing = undefined;
    }
  }
  return worker;
}
interface Area {
  left: number;
  top: number;
  width: number;
  height: number;
  angle: number;
  fixed: boolean;
  normalize?: boolean;
  scale?: number;
}
function render(image: HTMLImageElement, area: Area) {
  const { width: w, height: h, angle } = area;
  const canvas = document.createElement("canvas");
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const rw = area.fixed
    ? image.naturalWidth
    : Math.ceil(Math.abs(w * c) + Math.abs(h * s));
  const rh = area.fixed
    ? image.naturalHeight
    : Math.ceil(Math.abs(h * c) + Math.abs(w * s));
  const rotated = document.createElement("canvas");
  rotated.width = rw;
  rotated.height = rh;
  const ctx = rotated.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, rw, rh);
  ctx.translate(rw / 2, rh / 2);
  ctx.rotate(angle);
  if (area.fixed)
    ctx.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2);
  else ctx.drawImage(image, area.left, area.top, w, h, -w / 2, -h / 2, w, h);
  const left = area.fixed ? area.left : 0,
    top = area.fixed ? area.top : 0,
    cw = area.fixed ? w : rw,
    ch = area.fixed ? h : rh;
  const scale = Math.min(area.scale ?? 2.7, 2400 / cw);
  canvas.width = Math.round(cw * scale);
  canvas.height = Math.round(ch * scale);
  const out = canvas.getContext("2d", { willReadFrequently: true })!;
  out.imageSmoothingQuality = "high";
  out.drawImage(rotated, left, top, cw, ch, 0, 0, canvas.width, canvas.height);
  const pixels = out.getImageData(0, 0, canvas.width, canvas.height);
  const histogram = new Uint32Array(256);
  if (area.normalize)
    for (let i = 0; i < pixels.data.length; i += 4)
      histogram[
        Math.round(
          0.299 * pixels.data[i] +
            0.587 * pixels.data[i + 1] +
            0.114 * pixels.data[i + 2],
        )
      ]++;
  const total = pixels.data.length / 4;
  let low = 0,
    high = 255,
    count = 0;
  if (area.normalize) {
    for (let i = 0; i < 256; i++) {
      count += histogram[i];
      if (count >= total * 0.01) {
        low = i;
        break;
      }
    }
    count = 0;
    for (let i = 255; i >= 0; i--) {
      count += histogram[i];
      if (count >= total * 0.01) {
        high = i;
        break;
      }
    }
  }
  for (let i = 0; i < pixels.data.length; i += 4) {
    const gray =
      0.299 * pixels.data[i] +
      0.587 * pixels.data[i + 1] +
      0.114 * pixels.data[i + 2];
    const value = Math.max(
      0,
      Math.min(
        255,
        area.normalize
          ? ((gray - low) * 255) / Math.max(1, high - low)
          : (gray - 115) * 1.25 + 128,
      ),
    );
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = value;
  }
  out.putImageData(pixels, 0, 0);
  const map = (b: { x0: number; y0: number; x1: number; y1: number }): Box => {
    const corners = [
      [b.x0, b.y0],
      [b.x1, b.y0],
      [b.x0, b.y1],
      [b.x1, b.y1],
    ].map(([x, y]) => {
      const rx = x / scale + left - rw / 2,
        ry = y / scale + top - rh / 2;
      return {
        x:
          ((c * rx +
            s * ry +
            (area.fixed ? image.naturalWidth / 2 : w / 2 + area.left)) /
            image.naturalWidth) *
          1000,
        y:
          ((-s * rx +
            c * ry +
            (area.fixed ? image.naturalHeight / 2 : h / 2 + area.top)) /
            image.naturalHeight) *
          1000,
      };
    });
    const x = Math.max(0, Math.min(...corners.map((p) => p.x))),
      y = Math.max(0, Math.min(...corners.map((p) => p.y)));
    return {
      x,
      y,
      width: Math.max(
        1,
        Math.min(1000 - x, Math.max(...corners.map((p) => p.x)) - x),
      ),
      height: Math.max(
        1,
        Math.min(1000 - y, Math.max(...corners.map((p) => p.y)) - y),
      ),
    };
  };
  return { canvas, map };
}
async function runLocal(
  blob: Blob,
  photoId: string,
  report: (s: string) => void,
) {
  const image = await decodePhoto(blob);
  const w = await getWorker(report);
  await w.setParameters({
    tessedit_pageseg_mode: PSM.SPARSE_TEXT,
    preserve_interword_spaces: "1",
    tessedit_char_whitelist: "",
  });
  report("Calculando la inclinación de la página…");
  const initial = await w.recognize(
    blob,
    { rotateAuto: true },
    { text: true, blocks: true },
  );
  const angle =
    Math.abs(initial.data.rotateRadians ?? 0) < 0.3
      ? (initial.data.rotateRadians ?? 0)
      : 0;
  const width = image.naturalWidth,
    height = image.naturalHeight;
  const page =
    width >= 800 &&
    height >= 1000 &&
    width / height > 0.55 &&
    width / height < 1.4;
  const areas: Area[] = [
    {
      left: page ? Math.round(width * 0.55) : 0,
      top: page ? Math.round(height * 0.125) : 0,
      width: page ? Math.round(width * 0.45) : width,
      height: page ? Math.round(height * 0.82) : height,
      angle,
      fixed: false,
    },
  ];
  if (page)
    for (let top = 0; top < height - 80; top += Math.round(height * 0.18))
      areas.push({
        left: Math.round(width * 0.5),
        top,
        width: width - Math.round(width * 0.5),
        height: Math.min(Math.round(height * 0.3), height - top),
        angle,
        fixed: true,
      });
  else areas.push({ ...areas[0], angle: angle + 0.015 });
  // Conserva también la lectura completa: no todos los roadbooks colocan las coordenadas a la derecha.
  const passes: OcrLine[][] = [
    lines(initial.data, (b) => ({
      x: (b.x0 / width) * 1000,
      y: (b.y0 / height) * 1000,
      width: ((b.x1 - b.x0) / width) * 1000,
      height: ((b.y1 - b.y0) / height) * 1000,
    })),
  ];
  const extra = areas.map((area) => ({ ...area, normalize: true }));
  areas.push(...extra);
  for (let i = 0; i < areas.length; i++) {
    report(`Analizando zona ${i + 1} de ${areas.length}…`);
    const input = render(image, areas[i]);
    await w.setParameters({
      tessedit_pageseg_mode:
        i === 0 || i === extra.length ? PSM.SPARSE_TEXT : PSM.SINGLE_BLOCK,
    });
    const { data } = await w.recognize(
      input.canvas,
      {},
      { text: true, blocks: true },
    );
    passes.push(lines(data, input.map));
    input.canvas.width = input.canvas.height = 1;
  }
  const result = combineLocal(passes, photoId);
  try {
    report("Buscando números de waypoint rodeados por un círculo…");
    const source = document.createElement("canvas"),
      ratio = Math.min(1, 1600 / Math.max(width, height));
    source.width = Math.round(width * ratio);
    source.height = Math.round(height * ratio);
    const context = source.getContext("2d", { willReadFrequently: true })!;
    context.drawImage(image, 0, 0, source.width, source.height);
    const pixels = context.getImageData(0, 0, source.width, source.height);
    const circles = detectCircles(
      pixels,
      result.drafts.map((p) => p.evidence[0].box),
    );
    const markers: NumberMarker[] = [];
    for (let i = 0; i < Math.min(circles.length, 30); i++) {
      report(
        `Leyendo número de waypoint ${i + 1} de ${Math.min(circles.length, 30)}…`,
      );
      const circle = circles[i];
      const readings: DigitReading[] = [];
      const crops = [
        { left: 0.09, top: 0.16, width: 0.82, height: 0.68, scale: 6 },
        { left: 0.08, top: 0.2, width: 0.84, height: 0.6, scale: 6 },
      ];
      for (let variant = 0; variant < crops.length; variant++) {
        const crop = crops[variant];
        const input = render(image, {
          left: (circle.x + circle.width * crop.left) / ratio,
          top: (circle.y + circle.height * crop.top) / ratio,
          width: (circle.width * crop.width) / ratio,
          height: (circle.height * crop.height) / ratio,
          angle,
          fixed: false,
          normalize: true,
          scale: crop.scale,
        });
        const padded = document.createElement("canvas");
        padded.width = input.canvas.width + 40;
        padded.height = input.canvas.height + 40;
        const ctx = padded.getContext("2d")!;
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, padded.width, padded.height);
        ctx.drawImage(input.canvas, 20, 20);
        for (const mode of [PSM.SINGLE_WORD, PSM.SINGLE_LINE]) {
          await w.setParameters({
            tessedit_pageseg_mode: mode,
            tessedit_char_whitelist: "0123456789",
          });
          const { data } = await w.recognize(padded);
          const text = data.text.trim();
          if (/^[1-9]\d{0,4}$/.test(text))
            readings.push({
              number: Number(text),
              confidence: data.confidence,
              variant,
            });
        }
        input.canvas.width =
          input.canvas.height =
          padded.width =
          padded.height =
            1;
      }
      const confirmed = confirmMarkerNumber(readings);
      if (confirmed)
        markers.push({
          ...confirmed,
          box: {
            x: (circle.x / source.width) * 1000,
            y: (circle.y / source.height) * 1000,
            width: (circle.width / source.width) * 1000,
            height: (circle.height / source.height) * 1000,
          },
        });
    }
    source.width = source.height = 1;
    await w.setParameters({ tessedit_char_whitelist: "" });
    const drafts = attachWaypointNumbers(result.drafts, markers);
    const numbered = drafts.filter((p) => p.number !== null).length;
    return {
      ...result,
      drafts,
      warnings: [
        `OCR local: ${drafts.length} pares completos; ${numbered} números de waypoint detectados dentro de círculos.`,
        ...(numbered < drafts.length
          ? [
              "Los puntos sin un círculo y un número legibles conservan el número vacío. No se utilizan números de nota ni se completa la secuencia.",
            ]
          : []),
        ...result.warnings.slice(1),
      ],
    };
  } catch {
    await w.terminate().catch(() => {});
    worker = undefined;
    return {
      ...result,
      warnings: [
        ...result.warnings,
        "Se han conservado las coordenadas, pero no se pudo completar la lectura de números. Puedes reanalizar la foto o editarlos.",
      ],
    };
  }
}
export async function recognizeLocal(
  blob: Blob,
  photoId: string,
  report: (s: string) => void,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      runLocal(blob, photoId, report),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () =>
            reject(
              new Error(
                "El análisis ha tardado demasiado. La foto está guardada: prueba con una foto de menos bloques o reintenta.",
              ),
            ),
          240000,
        );
      }),
    ]);
  } catch (error) {
    await worker?.terminate().catch(() => {});
    worker = undefined;
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
function lines(
  data: Page,
  map: (box: { x0: number; y0: number; x1: number; y1: number }) => Box,
): OcrLine[] {
  return (data.blocks ?? []).flatMap((b) =>
    b.paragraphs.flatMap((p) =>
      p.lines.flatMap((l) => {
        const words = l.words.filter((w) =>
          /\d{1,3}[°º]\d{1,2}[.,]\d{3,6}['′’]?[NSEW]/i.test(w.text),
        );
        return words.length
          ? words.map((w) => ({
              text: w.text,
              confidence: w.confidence,
              box: map(w.bbox),
            }))
          : [{ text: l.text, confidence: l.confidence, box: map(l.bbox) }];
      }),
    ),
  );
}
