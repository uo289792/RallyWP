import { describe, it, expect } from "vitest";
import {
  coordinate,
  makeDraft,
  reconcile,
  exportable,
  problems,
  warnings,
} from "@rallywp/domain";
import { toGpx } from "@rallywp/gpx";
const point = (
  number = 35,
  latitudeText = "30°42.987'N",
  longitudeText = "4°21.292'W",
) => makeDraft({ number, latitudeText, longitudeText });
describe("coordenadas y exportación", () => {
  it("convierte DDM con precisión y hemisferio", () => {
    expect(coordinate("30°42.987'N", "lat")).toBeCloseTo(30.71645, 10);
    expect(coordinate("4°21.292'W", "lon")).toBeCloseTo(-4.3548666667, 10);
    expect(coordinate("30,716450", "lat")).toBeCloseTo(30.71645, 10);
  });
  it.each([
    "30°42.?87'N",
    "30°42987'N",
    "90°00.001'N",
    "30°60.000'N",
    "30°42.987'W",
    "30.71N",
  ])("no completa ni corrige %s", (s) => {
    expect(() => coordinate(s, "lat")).toThrow();
  });
  it("exporta sin revisión obligatoria y solo produce wpt", () => {
    const p = point();
    expect(exportable([p])).toHaveLength(1);
    const gpx = toGpx(exportable([p]), "Etapa <1>");
    expect(gpx).toContain('<wpt lat="30.7164500000"');
    expect(gpx).toContain("Etapa &lt;1&gt;");
    expect(gpx).not.toMatch(/<rte|<trk/);
  });
  it("no exporta excluidos y requiere al menos un punto", () => {
    const p = point();
    p.verified = true;
    expect(exportable([p, { ...point(36), excluded: true }])).toHaveLength(1);
    expect(() => exportable([{ ...p, excluded: true }])).toThrow();
  });
});
describe("mezcla de captura manual y fotos", () => {
  it("un escaneo idéntico no duplica el punto manual ni pierde su revisión", () => {
    const old = point();
    old.verified = true;
    const incoming = {
      ...point(),
      source: "camera" as const,
      evidence: [
        {
          photoId: "photo",
          box: { x: 1, y: 1, width: 20, height: 20 },
          rawText: "WP35",
        },
      ],
    };
    const result = reconcile([old], [incoming]);
    expect(result.matched).toBe(1);
    expect(result.points).toHaveLength(1);
    expect(result.points[0].id).toBe(old.id);
    expect(result.points[0].verified).toBe(true);
    expect(result.points[0].evidence).toHaveLength(1);
  });
  it("compara valores decimales, no solo el formato del texto", () => {
    const result = reconcile(
      [point()],
      [point(35, "30.716450", "-4.3548666667")],
    );
    expect(result.matched).toBe(1);
  });
  it("no sobrescribe un WP con coordenadas distintas y bloquea ambas versiones", () => {
    const old = { ...point(), verified: true };
    const result = reconcile([old], [point(35, "30°42.993'N")]);
    expect(result.conflicts).toBe(1);
    expect(result.points).toHaveLength(2);
    expect(result.points[0].latitudeText).toBe(old.latitudeText);
    expect(result.points.every((p) => !p.verified)).toBe(true);
    expect(problems(result.points[0], result.points)).toHaveLength(1);
    expect(() =>
      exportable(result.points.map((p) => ({ ...p, verified: true }))),
    ).toThrow();
  });
  it("un escaneo parcial conserva los puntos anteriores", () => {
    const result = reconcile([point(), point(36)], [point()]);
    expect(result.points).toHaveLength(2);
  });
  it("avisa cuando dos números diferentes tienen las mismas coordenadas", () => {
    const points = [point(), point(36)];
    expect(warnings(points[0], points).join()).toContain("WP36");
  });
  it("sin número no inventa la secuencia ni deduplica por proximidad", () => {
    const p = { ...point(), number: null };
    const result = reconcile([point()], [p]);
    expect(result.points).toHaveLength(2);
    expect(result.points[1].number).toBeNull();
    expect(problems(p, result.points)).toHaveLength(0);
    expect(exportable([p])[0].name).toBe('Punto 1');
  });
});
