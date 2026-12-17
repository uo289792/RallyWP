import "fake-indexeddb/auto";
import Dexie from "dexie";
import { it, expect } from "vitest";
import { makeDraft } from "@rallywp/domain";
import { RallyDb } from "../apps/web/src/db";
it("migra los puntos y fotos anteriores a un archivo sin perderlos", async () => {
  const name = crypto.randomUUID();
  const legacy = new Dexie(name);
  legacy
    .version(1)
    .stores({ points: "id", photos: "id,createdAt,state", settings: "key" });
  await legacy.table("points").add(makeDraft({ id: "old", number: 35 }));
  await legacy
    .table("photos")
    .add({
      id: "photo",
      name: "Original",
      blob: new Blob(["original"]),
      state: "pending",
      createdAt: "2026",
      warnings: [],
    });
  legacy.close();
  const db = new RallyDb(name);
  try {
    const projects = await db.projects.toArray();
    expect(projects).toHaveLength(1);
    expect((await db.points.get("old"))?.projectId).toBe(projects[0].id);
    expect((await db.photos.get("photo"))?.projectId).toBe(projects[0].id);
  } finally {
    await db.delete();
  }
});
it("deduplica dentro del archivo y conserva puntos iguales de archivos diferentes", async () => {
  const db = new RallyDb(crypto.randomUUID());
  try {
    const a = await db.createProject("A"),
      b = await db.createProject("B");
    const p = () =>
      makeDraft({
        number: 35,
        latitudeText: "30.716450",
        longitudeText: "-4.3548666667",
      });
    await db.importPoints([p()], a.id);
    const r = await db.importPoints([p()], a.id);
    await db.importPoints([p()], b.id);
    expect(r.matched).toBe(1);
    expect(await db.points.count()).toBe(2);
    await db.deleteProject(a.id);
    expect(await db.points.count()).toBe(1);
    expect((await db.points.toArray())[0].projectId).toBe(b.id);
  } finally {
    await db.delete();
  }
});
it("eliminar una foto conserva sus puntos y descarta resultados tardíos del OCR", async () => {
  const db = new RallyDb(crypto.randomUUID());
  try {
    const p = await db.createProject("A");
    await db.photos.add({
      id: "photo",
      projectId: p.id,
      name: "foto",
      blob: new Blob(),
      state: "pending",
      createdAt: "2026",
      warnings: [],
    });
    await db.storeAnalysis(
      "photo",
      [
        makeDraft({
          evidence: [
            {
              photoId: "photo",
              box: { x: 1, y: 1, width: 1, height: 1 },
              rawText: "test",
            },
          ],
        }),
      ],
      [],
    );
    await db.deletePhoto("photo");
    expect(await db.points.count()).toBe(1);
    expect((await db.points.toArray())[0].evidence).toHaveLength(0);
    await expect(
      db.storeAnalysis("photo", [makeDraft()], []),
    ).rejects.toThrow();
    expect(await db.points.count()).toBe(1);
  } finally {
    await db.delete();
  }
});
