import "fake-indexeddb/auto";
import { it, expect, afterEach } from "vitest";
import { db, type Photo } from "../apps/web/src/db";
import { ScanQueue, type ScanResult } from "../apps/web/src/scan-queue";
import { makeDraft } from "@rallywp/domain";
import { OcrPreparationError } from "../apps/web/src/offline";
afterEach(async () => {
  await db.points.clear();
  await db.photos.clear();
  await db.projects.clear();
});
it("un fallo de preparación queda marcado para reintento automático y una foto ilegible queda como error recuperable", async () => {
  const project = await db.createProject("Prueba");
  const photo = (id: string): Photo => ({
    id,
    projectId: project.id,
    name: id,
    blob: new Blob(),
    createdAt: id,
    state: "pending",
    warnings: [],
  });
  await db.photos.bulkAdd([photo("1"), photo("2")]);
  const queue = new ScanQueue(async (p) => {
    if (p.id === "1") throw new OcrPreparationError("descarga interrumpida");
    return { drafts: [], warnings: [] };
  });
  await queue.start();
  expect((await db.photos.get("1"))?.retryWhenReady).toBe(true);
  expect((await db.photos.get("2"))?.state).toBe("error");
  expect((await db.photos.get("2"))?.retryWhenReady).toBe(false);
  expect(await db.points.count()).toBe(0);
});
it("acepta otra foto durante el OCR, continúa tras errores y guarda cada resultado en su archivo", async () => {
  const a = await db.createProject("A"),
    b = await db.createProject("B");
  const photo = (id: string, projectId: string): Photo => ({
    id,
    projectId,
    name: id,
    blob: new Blob(),
    createdAt: id,
    state: "pending",
    warnings: [],
  });
  let release!: (r: ScanResult) => void;
  let entered!: () => void;
  const started = new Promise<void>((r) => (entered = r));
  const calls: string[] = [];
  const queue = new ScanQueue(async (p) => {
    calls.push(p.id);
    if (p.id === "1") {
      entered();
      return new Promise<ScanResult>((r) => (release = r));
    }
    if (p.id === "2") throw new Error("Foto borrosa");
    return { drafts: [makeDraft({ number: 37 })], warnings: [] };
  });
  await db.photos.add(photo("1", a.id));
  const running = queue.start();
  await started;
  await db.photos.bulkAdd([photo("2", a.id), photo("3", b.id)]);
  await queue.kick();
  release({ drafts: [makeDraft({ number: 35 })], warnings: [] });
  await running;
  expect(calls).toEqual(["1", "2", "3"]);
  expect((await db.photos.get("2"))?.state).toBe("error");
  const points = await db.points.toArray();
  expect(points.find((p) => p.number === 35)?.projectId).toBe(a.id);
  expect(points.find((p) => p.number === 37)?.projectId).toBe(b.id);
});
