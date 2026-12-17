import "fake-indexeddb/auto";
import { it, expect } from "vitest";
import { makeDraft } from "@rallywp/domain";
import { RallyDb } from "../apps/web/src/db";
import { restoreBackup } from "../apps/web/src/backup";
it("reabre puntos y detecta duplicados entre manual e IA; editar anula la revisión", async () => {
  const name = crypto.randomUUID();
  let db = new RallyDb(name);
  try {
    const p = makeDraft({
      number: 35,
      latitudeText: "30°42.987'N",
      longitudeText: "4°21.292'W",
      verified: true,
    });
    await db.points.put(p);
    db.close();
    db = new RallyDb(name);
    expect(await db.points.count()).toBe(1);
    const result = await db.importPoints([
      { ...p, id: crypto.randomUUID(), source: "camera", verified: false },
    ]);
    expect(result.matched).toBe(1);
    expect(await db.points.count()).toBe(1);
    await db.edit(p.id, { latitudeText: "30°42.993'N" });
    expect((await db.points.get(p.id))?.verified).toBe(false);
  } finally {
    await db.delete();
  }
});
it("no guarda resultados sueltos si falta la foto original", async () => {
  const db = new RallyDb(crypto.randomUUID());
  try {
    await expect(
      db.storeAnalysis("missing", [makeDraft()], []),
    ).rejects.toThrow("foto original");
    expect(await db.points.count()).toBe(0);
  } finally {
    await db.delete();
  }
});
it("guarda análisis y estado de la foto en la misma transacción", async () => {
  const db = new RallyDb(crypto.randomUUID());
  try {
    await db.photos.put({
      id: "photo",
      name: "test",
      blob: new Blob(["test"]),
      createdAt: new Date().toISOString(),
      state: "pending",
      warnings: [],
    });
    await db.storeAnalysis("photo", [makeDraft({ number: 35 })], ["Revisar"]);
    expect(await db.points.count()).toBe(1);
    expect((await db.photos.get("photo"))?.state).toBe("analyzed");
  } finally {
    await db.delete();
  }
});
it("recupera una copia sin borrar puntos existentes y exige revisar los recuperados", async () => {
  const db = new RallyDb(crypto.randomUUID());
  try {
    const old = makeDraft({
      number: 35,
      latitudeText: "30°42.987'N",
      longitudeText: "4°21.292'W",
      verified: true,
    });
    await db.points.put(old);
    const recovered = makeDraft({
      number: 36,
      latitudeText: "30°42.993'N",
      longitudeText: "4°19.506'W",
      verified: true,
    });
    await restoreBackup(db, {
      version: 2,
      title: "Prueba",
      points: [recovered],
      photos: [],
    });
    expect(await db.points.count()).toBe(2);
    const point = (await db.points.toArray()).find((p) => p.number === 36)!;
    expect(point.verified).toBe(false);
    expect(point.id).not.toBe(recovered.id);
  } finally {
    await db.delete();
  }
});
it("rechaza una copia incompleta sin modificar la base", async () => {
  const db = new RallyDb(crypto.randomUUID());
  try {
    await expect(
      restoreBackup(db, { version: 2, points: [] }),
    ).rejects.toThrow();
    expect(await db.points.count()).toBe(0);
  } finally {
    await db.delete();
  }
});
