export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface Evidence {
  photoId: string;
  box: Box;
  rawText: string;
}
export interface Draft {
  order?: number;
  projectId?: string;
  name?: string;
  id: string;
  number: number | null;
  latitudeText: string;
  longitudeText: string;
  source: "manual" | "camera";
  evidence: Evidence[];
  issues: string[];
  verified: boolean;
  excluded: boolean;
  updatedAt: string;
}
export interface Waypoint {
  id: string;
  number: number;
  name: string;
  latitude: number;
  longitude: number;
}
export function newId(): string {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
    "",
  );
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
export function coordinate(text: string, axis: "lat" | "lon"): number {
  const s = text.trim().toUpperCase().replace(/O$/, "W");
  const limit = axis === "lat" ? 90 : 180;
  let result: number;
  const ddm = s.match(
    /^(\d{1,3})[\s°º]+(\d{1,2}(?:[.,]\d{1,6})?)\s*['′’]?\s*([NSEW])$/,
  );
  if (ddm) {
    const degrees = Number(ddm[1]);
    const minutes = Number(ddm[2].replace(",", "."));
    const hemisphere = ddm[3];
    if (
      !(axis === "lat" ? ["N", "S"] : ["E", "W"]).includes(hemisphere) ||
      minutes >= 60 ||
      degrees > limit ||
      (degrees === limit && minutes !== 0)
    )
      throw new Error("Coordenada fuera de rango o hemisferio incorrecto");
    result =
      (degrees + minutes / 60) * (["S", "W"].includes(hemisphere) ? -1 : 1);
  } else if (/^[+-]?\d{1,3}[.,]\d{3,12}$/.test(s)) {
    result = Number(s.replace(",", "."));
  } else
    throw new Error(
      "Usa grados y minutos (30°42.987'N) o decimal con signo (30.716450)",
    );
  if (!Number.isFinite(result) || Math.abs(result) > limit)
    throw new Error("Coordenada fuera de rango");
  return result;
}
export function waypoint(p: Draft): Waypoint {
  if (
    p.number !== null &&
    (!Number.isInteger(p.number) || p.number < 1 || p.number > 99999)
  )
    throw new Error("Asigna un número de waypoint entre 1 y 99999");
  return {
    id: p.id,
    number: p.number ?? 0,
    name: p.name || (p.number === null ? "Punto" : `WP${p.number}`),
    latitude: coordinate(p.latitudeText, "lat"),
    longitude: coordinate(p.longitudeText, "lon"),
  };
}
export function valid(p: Draft) {
  try {
    waypoint(p);
    return true;
  } catch {
    return false;
  }
}
function coordinatesEqual(a: Draft, b: Draft) {
  try {
    return (
      Math.abs(
        coordinate(a.latitudeText, "lat") - coordinate(b.latitudeText, "lat"),
      ) < 1e-10 &&
      Math.abs(
        coordinate(a.longitudeText, "lon") - coordinate(b.longitudeText, "lon"),
      ) < 1e-10
    );
  } catch {
    return false;
  }
}
export function problems(p: Draft, points: Draft[]): string[] {
  const result: string[] = [];
  try {
    waypoint(p);
  } catch (e) {
    result.push((e as Error).message);
  }
  if (
    p.number !== null &&
    points.some((x) => x.id !== p.id && !x.excluded && x.number === p.number)
  )
    result.push(`Número WP${p.number} repetido: elige qué versión conservar`);
  return result;
}
export function warnings(p: Draft, points: Draft[]): string[] {
  const same = points.filter(
    (x) =>
      x.id !== p.id &&
      !x.excluded &&
      coordinatesEqual(p, x) &&
      x.number !== p.number,
  );
  return [
    ...p.issues,
    ...same.map(
      (x) =>
        `Mismas coordenadas que ${x.number === null ? "un punto sin número" : `WP${x.number}`}`,
    ),
  ];
}
export function reconcile(
  existing: Draft[],
  incoming: Draft[],
): { points: Draft[]; added: number; matched: number; conflicts: number } {
  const points = existing.map((p) => ({ ...p, evidence: [...p.evidence] }));
  let added = 0,
    matched = 0,
    conflicts = 0;
  for (const candidate of incoming) {
    if (candidate.source === "camera" && candidate.number !== null) {
      const byCoordinates = points.filter(
        (p) => !p.excluded && coordinatesEqual(p, candidate),
      );
      if (byCoordinates.length === 1 && byCoordinates[0].number === null) {
        const old = byCoordinates[0];
        old.number = candidate.number;
        old.verified = false;
        old.evidence.push(
          ...candidate.evidence.filter(
            (e) => !old.evidence.some((x) => x.photoId === e.photoId),
          ),
        );
        // Al reanalizar la misma foto, sustituye la evidencia incompleta por la lectura numerada.
        old.evidence = old.evidence.map(
          (e) => candidate.evidence.find((x) => x.photoId === e.photoId) ?? e,
        );
        old.issues = [
          ...new Set([
            ...old.issues.filter((s) => !s.startsWith("OCR local: asigna")),
            ...candidate.issues,
          ]),
        ];
        matched++;
        continue;
      }
    }
    if (candidate.source === "camera" && candidate.number === null) {
      const byCoordinates = points.filter(
        (p) => !p.excluded && coordinatesEqual(p, candidate),
      );
      if (byCoordinates.length === 1) {
        const old = byCoordinates[0];
        old.evidence.push(
          ...candidate.evidence.filter(
            (e) => !old.evidence.some((x) => x.photoId === e.photoId),
          ),
        );
        old.verified = false;
        old.issues = [
          ...new Set([
            ...old.issues,
            old.number === null
              ? "Estas coordenadas coinciden con otro escaneo guardado."
              : `Un escaneo sin número coincide con las coordenadas de WP${old.number}.`,
          ]),
        ];
        matched++;
        continue;
      }
    }
    const equal = points.find(
      (p) =>
        !p.excluded &&
        (candidate.number !== null ||
          p.evidence.some((e) =>
            candidate.evidence.some((c) => c.photoId === e.photoId),
          )) &&
        p.number === candidate.number &&
        coordinatesEqual(p, candidate),
    );
    if (equal) {
      equal.evidence.push(
        ...candidate.evidence.filter(
          (e) => !equal.evidence.some((x) => x.photoId === e.photoId),
        ),
      );
      matched++;
      continue;
    }
    const collision = points.some(
      (p) =>
        !p.excluded &&
        candidate.number !== null &&
        p.number === candidate.number,
    );
    if (collision) {
      conflicts++;
      for (const p of points)
        if (!p.excluded && p.number === candidate.number) p.verified = false;
    }
    points.push({ ...candidate, verified: false });
    added++;
  }
  return { points, added, matched, conflicts };
}
export function exportable(points: Draft[]): Waypoint[] {
  const included = points.filter((p) => !p.excluded);
  if (!included.length) throw new Error("No hay puntos para exportar");
  if (included.some((p) => problems(p, points).length))
    throw new Error(
      "Corrige las coordenadas inválidas o los números repetidos antes de exportar",
    );
  return included.map((p, index) => ({
    ...waypoint(p),
    name:
      p.name || (p.number === null ? `Punto ${index + 1}` : `WP${p.number}`),
  }));
}
export function makeDraft(values: Partial<Draft> = {}): Draft {
  return {
    id: newId(),
    number: null,
    latitudeText: "",
    longitudeText: "",
    source: "manual",
    evidence: [],
    issues: [],
    verified: false,
    excluded: false,
    updatedAt: new Date().toISOString(),
    ...values,
  };
}
