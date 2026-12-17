import { z } from "zod";
import { newId, reconcile } from "@rallywp/domain";
import type { RallyDb, Photo } from "./db";
const box = z.object({
  x: z.number().min(0).max(1000),
  y: z.number().min(0).max(1000),
  width: z.number().min(0).max(1000),
  height: z.number().min(0).max(1000),
});
const draft = z.object({
  id: z.string(),
  number: z.number().int().min(1).max(99999).nullable(),
  latitudeText: z.string().max(200),
  longitudeText: z.string().max(200),
  source: z.enum(["manual", "camera"]),
  evidence: z
    .array(
      z.object({ photoId: z.string(), box, rawText: z.string().max(1000) }),
    )
    .max(100),
  issues: z.array(z.string().max(1000)).max(100),
  verified: z.boolean(),
  excluded: z.boolean(),
  updatedAt: z.string(),
});
const photo = z.object({
  id: z.string(),
  name: z.string().max(300),
  image: z.string().max(16000000),
  createdAt: z.string(),
  state: z.enum(["pending", "analyzed"]),
  warnings: z.array(z.string().max(1000)).max(100),
});
export const backupSchema = z.object({
  version: z.literal(2),
  title: z.string().max(300),
  points: z.array(draft).max(10000),
  photos: z.array(photo).max(200),
});
export async function restoreBackup(database: RallyDb, raw: unknown) {
  const data = backupSchema.parse(raw);
  const photoIds = new Map(data.photos.map((p) => [p.id, newId()]));
  const photos: Photo[] = data.photos.map((p) => {
    const match = p.image.match(
      /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/,
    );
    if (!match) throw new Error("La copia contiene una imagen no válida.");
    const binary = atob(match[2]);
    return {
      id: photoIds.get(p.id)!,
      name: p.name,
      blob: new Blob([Uint8Array.from(binary, (c) => c.charCodeAt(0))], {
        type: match[1],
      }),
      createdAt: p.createdAt,
      state: p.state,
      warnings: p.warnings,
    };
  });
  const points = data.points.map((p) => ({
    ...p,
    id: newId(),
    verified: false,
    evidence: p.evidence.map((e) => {
      const photoId = photoIds.get(e.photoId);
      if (!photoId)
        throw new Error("La copia tiene un punto sin su foto original.");
      return { ...e, photoId };
    }),
  }));
  return database.transaction(
    "rw",
    database.points,
    database.photos,
    database.settings,
    async () => {
      const result = reconcile(await database.points.toArray(), points);
      await database.photos.bulkPut(photos);
      await database.points.bulkPut(result.points);
      await database.settings.put({ key: "title", value: data.title });
      return result;
    },
  );
}
