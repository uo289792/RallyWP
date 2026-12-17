import { it, expect } from "vitest";
import { makeDraft, reconcile } from "@rallywp/domain";
import {
  attachWaypointNumbers,
  confirmMarkerNumber,
  detectCircles,
  type NumberMarker,
} from "@rallywp/recognition/markers";
it("el número requiere recortes distintos coincidentes y no acepta una lectura fuerte contradictoria", () => {
  const read = (number: number, confidence: number, variant: number) => ({
    number,
    confidence,
    variant,
  });
  expect(
    confirmMarkerNumber([read(36, 96, 0), read(36, 96, 0)]),
  ).toBeUndefined();
  expect(
    confirmMarkerNumber([read(36, 96, 0), read(36, 96, 1), read(38, 95, 1)]),
  ).toBeUndefined();
  expect(
    confirmMarkerNumber([read(36, 96, 0), read(36, 96, 1), read(36, 62, 0)])
      ?.number,
  ).toBe(36);
});
const point = (y = 200) =>
  makeDraft({
    source: "camera",
    latitudeText: "30°42.987'N",
    longitudeText: "4°21.292'W",
    evidence: [
      {
        photoId: "photo",
        box: { x: 700, y, width: 170, height: 28 },
        rawText: "coordenadas",
      },
    ],
  });
const marker = (number = 35, x = 810, y = 155): NumberMarker => ({
  number,
  box: { x, y, width: 40, height: 40 },
  readings: 2,
  confidence: 95,
});
it("asocia un número confirmado dentro del círculo con las coordenadas de debajo", () => {
  const result = attachWaypointNumbers([point()], [marker()]);
  expect(result[0].number).toBe(35);
  expect(result[0].evidence[0].rawText).toContain("WP35");
});
it("no toma una nota en otra columna, un rumbo, ni un círculo de otro bloque", () => {
  expect(
    attachWaypointNumbers(
      [point()],
      [marker(136, 220), marker(173, 400), marker(36, 810, 400)],
    )[0].number,
  ).toBeNull();
});
it.each([
  { ...marker(), readings: 1 },
  { ...marker(), confidence: 40 },
])("deja vacío un número sin dos lecturas suficientes", (m) =>
  expect(attachWaypointNumbers([point()], [m])[0].number).toBeNull(),
);
it("deja vacío un bloque con dos círculos posibles sin adivinar la secuencia", () => {
  expect(
    attachWaypointNumbers([point()], [marker(35), marker(36, 750)])[0].number,
  ).toBeNull();
});
it("no asocia un círculo ambiguo a dos bloques ni repite un mismo número detectado", () => {
  expect(
    attachWaypointNumbers([point(), point(210)], [marker()]).every(
      (p) => p.number === null,
    ),
  ).toBe(true);
  expect(
    attachWaypointNumbers(
      [point(), point(400)],
      [marker(), marker(35, 810, 355)],
    ).every((p) => p.number === null),
  ).toBe(true);
});
it("al reescanear rellena un número antes vacío y conserva un número manual diferente", () => {
  const old = point(),
    incoming = { ...point(), number: 35 };
  const result = reconcile([old], [incoming]);
  expect(result.points).toHaveLength(1);
  expect(result.points[0].id).toBe(old.id);
  expect(result.points[0].number).toBe(35);
  const manual = { ...old, source: "manual" as const, number: 36 };
  const conflict = reconcile([manual], [incoming]);
  expect(conflict.points.find((p) => p.id === manual.id)?.number).toBe(36);
  expect(conflict.points).toHaveLength(2);
});
it("el detector diferencia anillos de un rectángulo y de un círculo relleno", () => {
  const width = 400,
    height = 300,
    data = new Uint8ClampedArray(width * height * 4).fill(255);
  const dark = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = 20;
  };
  for (let y = 10; y < 150; y++)
    for (let x = 10; x < 390; x++) {
      const r = Math.hypot(x - 100, y - 100);
      if (
        Math.abs(r - 24) < 2 ||
        (x > 180 &&
          x < 230 &&
          y > 75 &&
          y < 125 &&
          (x < 183 || x > 226 || y < 78 || y > 121)) ||
        Math.hypot(x - 310, y - 100) < 24
      )
        dark(x, y);
    }
  const circles = detectCircles({ width, height, data }, [
    { x: 150, y: 470, width: 700, height: 100 },
  ]);
  expect(circles.some((c) => Math.abs(c.x + c.width / 2 - 100) < 5)).toBe(true);
  expect(circles.some((c) => c.x + c.width / 2 > 175)).toBe(false);
});
