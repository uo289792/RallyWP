import { z } from 'zod';

export const ddmSchema = z.object({ degrees: z.number().int().min(0), minutes: z.string().regex(/^\d{5}$/), hemisphere: z.enum(['N', 'S', 'E', 'W']) });
export type Ddm = z.infer<typeof ddmSchema>;
export function decimal(input: Ddm, axis: 'lat' | 'lon'): number {
  const c = ddmSchema.parse(input);
  const minutes = Number(c.minutes) / 1000;
  const limit = axis === 'lat' ? 90 : 180;
  if (!(axis === 'lat' ? ['N', 'S'] : ['E', 'W']).includes(c.hemisphere)) throw new Error('Hemisferio incorrecto');
  if (minutes >= 60 || c.degrees > limit || (c.degrees === limit && minutes !== 0)) throw new Error('Coordenada fuera de rango');
  return (c.degrees + minutes / 60) * (['S', 'W'].includes(c.hemisphere) ? -1 : 1);
}
export function displayDdm(c: Ddm) { return `${String(c.degrees).padStart(2, '0')}°${c.minutes.slice(0, 2)}.${c.minutes.slice(2)}′ ${c.hemisphere}`; }
export const waypointSchema = z.object({
  id: z.string().min(1).max(128), stageId: z.string().min(1).max(128), number: z.number().int().min(1).max(99999), name: z.string().min(1).max(128),
  latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180),
  originalCoordinates: z.object({ lat: ddmSchema, lon: ddmSchema }), revision: z.number().int().min(1), createdAt: z.string().datetime(), updatedAt: z.string().datetime()
}).superRefine((p, ctx) => {
  try { if (Math.abs(decimal(p.originalCoordinates.lat, 'lat') - p.latitude) > 1e-9 || Math.abs(decimal(p.originalCoordinates.lon, 'lon') - p.longitude) > 1e-9) ctx.addIssue({ code: 'custom', message: 'DDM y decimal no coinciden' }); }
  catch { ctx.addIssue({ code: 'custom', message: 'Coordenadas DDM inválidas' }); }
});
export type Waypoint = z.infer<typeof waypointSchema>;
export function createWaypoint(stageId: string, number: number, lat: Ddm, lon: Ddm, previous?: Waypoint): Waypoint {
  const now = new Date().toISOString();
  return waypointSchema.parse({ id: previous?.id ?? `${stageId}:WP${number}`, stageId, number, name: `WP${number}`, latitude: decimal(lat, 'lat'), longitude: decimal(lon, 'lon'), originalCoordinates: { lat, lon }, revision: (previous?.revision ?? 0) + 1, createdAt: previous?.createdAt ?? now, updatedAt: now });
}
