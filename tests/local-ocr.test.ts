import { it, expect } from "vitest";
import {
  extractLocal,
  combineLocal,
  type OcrLine,
} from "@rallywp/recognition/local";
import { makeDraft, reconcile } from "@rallywp/domain";
const line = (text: string, y: number): OcrLine => ({
  text,
  confidence: 95,
  box: { x: 700, y, width: 170, height: 14 },
});
it("extrae coordenadas completas sin confundir rumbos, kilómetros ni notas con números de WP", () => {
  const result = combineLocal(
    [
      [
        line("173° 136 140,24", 180),
        line("30°42.987'N", 200),
        line("4°21.292'W", 220),
      ],
    ],
    "photo",
  );
  expect(result.drafts).toHaveLength(1);
  expect(result.drafts[0].number).toBeNull();
  expect(result.drafts[0].latitudeText).toBe("30°42.987'N");
  expect(result.drafts[0].verified).toBe(false);
});
it("no une la latitud de una fila con la longitud de otra alejada", () => {
  expect(
    extractLocal([line("30°42.987'N", 200), line("4°20.529'W", 400)]).readings,
  ).toHaveLength(0);
});
it("no sustituye caracteres dudosos ni inventa el decimal", () => {
  expect(
    extractLocal([line("30°42.g87'N", 200), line("4°21.292'W", 220)]).readings,
  ).toHaveLength(0);
  expect(
    extractLocal([line("30°42987'N", 200), line("4°21.292'W", 220)]).readings,
  ).toHaveLength(0);
});
it("varias lecturas de la misma coordenada producen un solo borrador", () => {
  const lines = [line("30°42.987'N", 200), line("4°21.292'W", 220)];
  expect(combineLocal([lines, lines], "photo").drafts).toHaveLength(1);
});
it("volver a analizar la misma foto no duplica bloques cuyo número aún no se ha asignado", () => {
  const lines = [line("30°42.987'N", 200), line("4°21.292'W", 220)];
  const a = combineLocal([lines], "photo").drafts,
    b = combineLocal([lines], "photo").drafts;
  const result = reconcile(a, b);
  expect(result.points).toHaveLength(1);
  expect(result.matched).toBe(1);
});
it("si el OCR no lee el número pero las coordenadas coinciden con un único WP existente, conserva el WP y pide confirmar la asociación", () => {
  const manual = makeDraft({
    number: 35,
    latitudeText: "30°42.987'N",
    longitudeText: "4°21.292'W",
    verified: true,
  });
  const local = combineLocal(
    [[line("30°42.987'N", 200), line("4°21.292'W", 220)]],
    "photo",
  ).drafts;
  const result = reconcile([manual], local);
  expect(result.points).toHaveLength(1);
  expect(result.points[0].number).toBe(35);
  expect(result.points[0].verified).toBe(false);
  expect(result.matched).toBe(1);
});
it("una coincidencia ambigua con varios WP no asigna un número automáticamente", () => {
  const a = makeDraft({
    number: 35,
    latitudeText: "30°42.987'N",
    longitudeText: "4°21.292'W",
  });
  const b = { ...a, id: crypto.randomUUID(), number: 36 };
  const local = combineLocal(
    [[line(a.latitudeText, 200), line(a.longitudeText, 220)]],
    "photo",
  ).drafts;
  expect(reconcile([a, b], local).points).toHaveLength(3);
});
it("fotos diferentes de las mismas coordenadas sin número no duplican un único punto existente", () => {
  const lines = [line("30°42.987'N", 200), line("4°21.292'W", 220)];
  const a = combineLocal([lines], "photo-a").drafts,
    b = combineLocal([lines], "photo-b").drafts;
  const result = reconcile(a, b);
  expect(result.points).toHaveLength(1);
  expect(result.points[0].number).toBeNull();
  expect(result.points[0].evidence).toHaveLength(2);
});
