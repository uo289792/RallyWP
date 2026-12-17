// @vitest-environment jsdom
import { it, expect } from "vitest";
import { parseGpx } from "../apps/web/src/gpx-import";
import { exportable } from "@rallywp/domain";
import { toGpx } from "@rallywp/gpx";
it("importa GPX con namespaces, conserva nombres y exporta solo waypoints sin validación manual", () => {
  const parsed = parseGpx(
    '<gpx xmlns="http://www.topografix.com/GPX/1/1"><metadata><name>Etapa &amp; prueba</name></metadata><wpt lat="0" lon="-4.35"><name>WP35</name></wpt><wpt lat="30.5" lon="4"><name>Campamento &amp; agua</name></wpt><trk><trkseg><trkpt lat="5" lon="6"/></trkseg></trk></gpx>',
  );
  expect(parsed.name).toBe("Etapa & prueba");
  expect(parsed.points).toHaveLength(2);
  expect(parsed.points[0].number).toBe(35);
  expect(parsed.points[1].number).toBeNull();
  const roundtrip = toGpx(exportable(parsed.points), parsed.name);
  expect(roundtrip).toContain("Campamento &amp; agua");
  expect(roundtrip).not.toMatch(/<trk|<rte/);
  expect(parseGpx(roundtrip).points).toHaveLength(2);
});
it.each([
  '<gpx><wpt lat="NaN" lon="4"/></gpx>',
  '<gpx><wpt lat="91" lon="4"/></gpx>',
  '<gpx><wpt lon="4"/></gpx>',
  '<gpx><wpt lat="30" lon="4"></gpx>',
  '<!DOCTYPE gpx [<!ENTITY x "test">]><gpx/>',
])("rechaza XML o coordenadas inválidas antes de importar", (xml) =>
  expect(() => parseGpx(xml)).toThrow(),
);
it("no convierte tracks en waypoints", () =>
  expect(() =>
    parseGpx('<gpx><trk><trkseg><trkpt lat="5" lon="6"/></trkseg></trk></gpx>'),
  ).toThrow("no contiene waypoints"));
