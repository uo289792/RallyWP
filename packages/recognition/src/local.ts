import { makeDraft, coordinate, type Box, type Draft } from "@rallywp/domain";
export interface OcrLine {
  text: string;
  confidence: number;
  box: Box;
}
const pattern =
  /(\d{1,3})\s*[°º]\s*(\d{1,2})\s*[.,]\s*(\d{3,6})\s*['′’]?\s*([NSEW])/gi;
export function extractLocal(lines: OcrLine[]) {
  const matches = lines
    .flatMap((line) =>
      Array.from(line.text.matchAll(pattern)).map((m) => ({
        axis: ["N", "S"].includes(m[4].toUpperCase()) ? "lat" : "lon",
        text: `${m[1]}°${m[2]}.${m[3]}'${m[4].toUpperCase()}`,
        line,
      })),
    )
    .filter((m) => {
      try {
        coordinate(m.text, m.axis as "lat" | "lon");
        return true;
      } catch {
        return false;
      }
    });
  const used = new Set<number>();
  const readings: {
    latitudeText: string;
    longitudeText: string;
    box: Box;
    rawText: string;
    confidence: number;
  }[] = [];
  let incomplete = 0;
  for (const lat of matches.filter((m) => m.axis === "lat")) {
    const options = matches
      .map((m, i) => ({ m, i }))
      .filter(
        ({ m, i }) =>
          m.axis === "lon" &&
          !used.has(i) &&
          Math.abs(m.line.box.x - lat.line.box.x) < 120 &&
          m.line.box.y >= lat.line.box.y - lat.line.box.height &&
          m.line.box.y - lat.line.box.y <
            Math.max(28, lat.line.box.height * 4.5),
      )
      .sort(
        (a, b) =>
          Math.abs(a.m.line.box.y - lat.line.box.y) -
          Math.abs(b.m.line.box.y - lat.line.box.y),
      );
    if (!options.length) {
      incomplete++;
      continue;
    }
    const { m: lon, i } = options[0];
    used.add(i);
    const x = Math.min(lat.line.box.x, lon.line.box.x),
      y = Math.min(lat.line.box.y, lon.line.box.y);
    const right = Math.max(
        lat.line.box.x + lat.line.box.width,
        lon.line.box.x + lon.line.box.width,
      ),
      bottom = Math.max(
        lat.line.box.y + lat.line.box.height,
        lon.line.box.y + lon.line.box.height,
      );
    readings.push({
      latitudeText: lat.text,
      longitudeText: lon.text,
      box: { x, y, width: right - x, height: bottom - y },
      rawText: `${lat.line.text.trim()}\n${lon.line.text.trim()}`,
      confidence: Math.min(lat.line.confidence, lon.line.confidence),
    });
  }
  return { readings, incomplete };
}
export function combineLocal(passes: OcrLine[][], photoId: string) {
  const candidates = new Map<string, { draft: Draft; seen: Set<number> }>();
  let incomplete = 0;
  passes.forEach((lines, pass) => {
    const result = extractLocal(lines);
    incomplete += result.incomplete;
    for (const r of result.readings) {
      const key = `${coordinate(r.latitudeText, "lat").toFixed(10)}:${coordinate(r.longitudeText, "lon").toFixed(10)}`;
      const existing = candidates.get(key);
      if (existing) {
        existing.seen.add(pass);
        continue;
      }
      candidates.set(key, {
        draft: makeDraft({
          source: "camera",
          latitudeText: r.latitudeText,
          longitudeText: r.longitudeText,
          evidence: [{ photoId, box: r.box, rawText: r.rawText }],
          issues: [
            "OCR local: asigna el número de waypoint comparándolo con la foto. No uses el número de nota. ",
            ...(r.confidence < 85
              ? [
                  "Lectura de baja confianza del motor OCR: compara todos los caracteres.",
                ]
              : []),
          ],
        }),
        seen: new Set([pass]),
      });
    }
  });
  const drafts = [...candidates.values()]
    .map(({ draft, seen }) => ({
      ...draft,
      issues: [
        ...draft.issues,
        ...(seen.size < 2
          ? ["Solo una lectura recuperó estas coordenadas."]
          : []),
      ],
    }))
    .sort((a, b) => a.evidence[0].box.y - b.evidence[0].box.y);
  return {
    drafts,
    warnings: [
      `OCR local: ${drafts.length} pares completos. Los números de waypoint deben asignarse o comprobarse manualmente.`,
      ...(incomplete
        ? [
            "Algunas lecturas encontraron bloques incompletos. Compara la foto completa con la lista; recorta o añade manualmente cualquier punto que falte.",
          ]
        : []),
      ...(!drafts.length
        ? [
            "No se ha podido leer ningún par completo. Recorta uno o dos bloques, mejora el encuadre o usa entrada manual.",
          ]
        : []),
    ],
  };
}
