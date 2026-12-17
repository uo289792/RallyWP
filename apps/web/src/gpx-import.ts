import { makeDraft, type Draft } from "@rallywp/domain";
export function parseGpx(xml: string): { name: string; points: Draft[] } {
  if (xml.length > 10 * 1024 * 1024) throw new Error("El GPX supera 10 MB.");
  if (/<!DOCTYPE|<!ENTITY/i.test(xml))
    throw new Error("GPX no admitido: contiene entidades XML.");
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (
    doc.getElementsByTagName("parsererror").length ||
    doc.documentElement.localName !== "gpx"
  )
    throw new Error("El archivo no es un GPX válido.");
  const elements = Array.from(doc.getElementsByTagNameNS("*", "wpt"));
  if (!elements.length)
    throw new Error(
      "Este GPX no contiene waypoints. Las rutas y tracks no se importan.",
    );
  if (elements.length > 10000)
    throw new Error("El GPX supera 10.000 waypoints.");
  const child = (el: Element, name: string) =>
    Array.from(el.children)
      .find((c) => c.localName === name)
      ?.textContent?.trim() || "";
  const points = elements.map((el, index) => {
    const values = ["lat", "lon"].map((key, axis) => {
      const raw = el.getAttribute(key);
      if (raw === null || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw.trim()))
        throw new Error(`Coordenada inválida en el punto ${index + 1}.`);
      const value = Number(raw);
      if (!Number.isFinite(value) || Math.abs(value) > (axis === 0 ? 90 : 180))
        throw new Error(`Coordenada fuera de rango en el punto ${index + 1}.`);
      return value.toFixed(10);
    });
    const name = child(el, "name");
    const number = name.match(/^(?:WP\s*)?([1-9]\d{0,4})$/i);
    return makeDraft({
      name,
      number: number ? Number(number[1]) : null,
      latitudeText: values[0],
      longitudeText: values[1],
    });
  });
  const metadata = Array.from(doc.documentElement.children).find(
    (c) => c.localName === "metadata",
  );
  return { name: metadata ? child(metadata, "name") : "", points };
}
