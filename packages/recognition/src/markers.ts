import type { Box, Draft } from "@rallywp/domain";
export interface Circle {
  x: number;
  y: number;
  width: number;
  height: number;
  support: number;
}
/** Busca anillos junto a bloques de coordenadas. Las líneas que tocan el círculo no lo invalidan. */
export function detectCircles(
  image: { width: number; height: number; data: ArrayLike<number> },
  blocks: Box[],
): Circle[] {
  const { width: w, height: h, data } = image,
    size = w * h;
  const gray = new Uint8Array(size),
    mask = new Uint8Array(size);
  for (let i = 0; i < size; i++) {
    const r = data[i * 4],
      g = data[i * 4 + 1],
      b = data[i * 4 + 2];
    gray[i] = Math.round((r + g + b) / 3);
    mask[i] =
      gray[i] < 145 && Math.max(r, g, b) - Math.min(r, g, b) < 85 ? 1 : 0;
  }
  const found: Circle[] = [];
  for (const block of blocks) {
    const bx = (block.x * w) / 1000,
      by = (block.y * h) / 1000,
      bw = (block.width * w) / 1000,
      bh = (block.height * h) / 1000;
    const left = Math.max(2, Math.floor(bx - bw * 0.4)),
      right = Math.min(w - 3, Math.ceil(bx + bw * 1.5));
    const top = Math.max(2, Math.floor(by - bh * 3.5)),
      bottom = Math.min(h - 3, Math.ceil(by + bh * 0.2));
    const rw = Math.ceil((right - left + 1) / 2),
      rh = Math.ceil((bottom - top + 1) / 2);
    if (rw < 1 || rh < 1) continue;
    const edges: { x: number; y: number; gx: number; gy: number }[] = [];
    for (let y = top; y <= bottom; y++)
      for (let x = left; x <= right; x++) {
        const i = y * w + x;
        if (gray[i] > 170) continue;
        const gx = gray[i + 1] - gray[i - 1],
          gy = gray[i + w] - gray[i - w],
          length = Math.hypot(gx, gy);
        if (length > 45) edges.push({ x, y, gx: gx / length, gy: gy / length });
      }
    for (
      let radius = Math.max(12, Math.floor(bh * 0.4));
      radius <= Math.min(85, bh * 1.5);
      radius += 2
    ) {
      const votes = new Uint16Array(rw * rh);
      for (const edge of edges)
        for (const sign of [-1, 1]) {
          const x = Math.round((edge.x + sign * radius * edge.gx - left) / 2),
            y = Math.round((edge.y + sign * radius * edge.gy - top) / 2);
          if (x >= 0 && x < rw && y >= 0 && y < rh) votes[y * rw + x]++;
        }
      const peaks: number[] = [];
      for (let i = 0; i < votes.length; i++) if (votes[i] >= 5) peaks.push(i);
      peaks.sort((a, b) => votes[b] - votes[a]);
      for (const peak of peaks.slice(0, 8)) {
        const cx = left + (peak % rw) * 2,
          cy = top + Math.floor(peak / rw) * 2;
        if (
          cy + radius > by + bh * 0.15 ||
          cy - radius < 0 ||
          cx - radius < 0 ||
          cx + radius >= w ||
          cy + radius >= h
        )
          continue;
        let hit = 0;
        const quadrants = [0, 0, 0, 0];
        for (let a = 0; a < 72; a++) {
          const angle = (a * Math.PI * 2) / 72;
          let dark = false;
          for (let offset = -3; offset <= 3; offset++) {
            const x = Math.round(cx + Math.cos(angle) * (radius + offset)),
              y = Math.round(cy + Math.sin(angle) * (radius + offset));
            if (x >= 0 && x < w && y >= 0 && y < h && mask[y * w + x]) {
              dark = true;
              break;
            }
          }
          if (dark) {
            hit++;
            quadrants[Math.floor(a / 18)]++;
          }
        }
        if (hit < 65 || quadrants.some((n) => n < 14)) continue;
        let inner = 0,
          total = 0,
          outer = 0;
        for (let dy = -radius * 0.6; dy <= radius * 0.6; dy += 2)
          for (let dx = -radius * 0.6; dx <= radius * 0.6; dx += 2) {
            if (dx * dx + dy * dy > radius * radius * 0.36) continue;
            const x = Math.round(cx + dx),
              y = Math.round(cy + dy);
            total++;
            inner += mask[y * w + x] || 0;
          }
        for (let a = 0; a < 36; a++) {
          const angle = (a * Math.PI * 2) / 36,
            x = Math.round(cx + Math.cos(angle) * (radius + 9)),
            y = Math.round(cy + Math.sin(angle) * (radius + 9));
          if (x >= 0 && x < w && y >= 0 && y < h) outer += mask[y * w + x];
        }
        if (inner / total > 0.55 || outer / 36 > 0.45) continue;
        const circle = {
          x: cx - radius,
          y: cy - radius,
          width: radius * 2,
          height: radius * 2,
          support: hit / 72,
        };
        const same = found.findIndex(
          (c) =>
            Math.hypot(c.x + c.width / 2 - cx, c.y + c.height / 2 - cy) <
            radius * 0.6,
        );
        if (same < 0) found.push(circle);
        else if (circle.support > found[same].support) found[same] = circle;
      }
    }
  }
  const distinct: Circle[] = [];
  for (const c of found.sort(
    (a, b) => b.support - a.support || b.width - a.width,
  )) {
    if (
      !distinct.some(
        (d) =>
          Math.hypot(
            d.x + d.width / 2 - c.x - c.width / 2,
            d.y + d.height / 2 - c.y - c.height / 2,
          ) <
          Math.max(d.width, c.width) * 0.45,
      )
    )
      distinct.push(c);
  }
  return distinct.sort((a, b) => a.y - b.y);
}
export interface NumberMarker {
  number: number;
  box: Box;
  readings: number;
  confidence: number;
}
export interface DigitReading {
  number: number;
  confidence: number;
  variant: number;
}
export function confirmMarkerNumber(readings: DigitReading[]) {
  const eligible = readings.filter(
    (r) =>
      r.confidence >= 65 &&
      Number.isInteger(r.number) &&
      r.number >= 1 &&
      r.number <= 99999,
  );
  if (
    new Set(eligible.map((r) => r.variant)).size < 2 ||
    new Set(eligible.map((r) => r.number)).size !== 1
  )
    return undefined;
  return {
    number: eligible[0].number,
    readings: eligible.length,
    confidence: Math.min(...eligible.map((r) => r.confidence)),
  };
}
export function attachWaypointNumbers(
  drafts: Draft[],
  markers: NumberMarker[],
): Draft[] {
  const pairs = markers
    .filter(
      (m) =>
        m.readings >= 2 &&
        m.confidence >= 65 &&
        Number.isInteger(m.number) &&
        m.number >= 1 &&
        m.number <= 99999,
    )
    .map((marker) => {
      const c = marker.box,
        cx = c.x + c.width / 2,
        bottom = c.y + c.height;
      const candidates = drafts.filter((p) => {
        const b = p.evidence[0]?.box;
        if (!b) return false;
        const gap = b.y - bottom;
        return (
          cx >= b.x - b.width * 0.3 &&
          cx <= b.x + b.width * 1.3 &&
          gap >= -c.height * 0.2 &&
          gap <= c.height * 1.5
        );
      });
      return { marker, candidates };
    });
  return drafts.map((p) => {
    const matches = pairs.filter(
      (r) => r.candidates.length === 1 && r.candidates[0].id === p.id,
    );
    if (matches.length !== 1) return p;
    const marker = matches[0].marker;
    if (
      pairs.some((r) => r !== matches[0] && r.marker.number === marker.number)
    )
      return p;
    const evidence = p.evidence.map((e) => ({
      ...e,
      rawText: `WP${marker.number} (círculo; dos lecturas coincidentes)\n${e.rawText}`,
    }));
    return {
      ...p,
      number: marker.number,
      evidence,
      issues: [
        ...p.issues.filter((s) => !s.startsWith("OCR local: asigna")),
        "Número leído dentro de un círculo junto a las coordenadas.",
      ],
    };
  });
}
