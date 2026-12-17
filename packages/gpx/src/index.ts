import type { Waypoint } from "@rallywp/domain";
export const escapeXml = (s: string) =>
  s.replace(
    /[<>&"']/g,
    (c) =>
      ({
        "<": "&lt;",
        ">": "&gt;",
        "&": "&amp;",
        '"': "&quot;",
        "'": "&apos;",
      })[c]!,
  );
export function toGpx(points: Waypoint[], name = "Waypoints") {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="RallyWP" xmlns="http://www.topografix.com/GPX/1/1">\n<metadata><name>${escapeXml(name)}</name></metadata>\n${[
    ...points,
  ]
    .sort((a, b) => a.number - b.number)
    .map(
      (p) =>
        `<wpt lat="${p.latitude.toFixed(10)}" lon="${p.longitude.toFixed(10)}"><name>${escapeXml(p.name)}</name></wpt>`,
    )
    .join("\n")}\n</gpx>\n`;
}
