import { db, type Photo } from "./db";
import { dataUrl } from "./media";
import type { Draft } from "@rallywp/domain";
import { ensureLocalReady, OcrPreparationError } from "./offline";
export interface ScanResult {
  drafts: Draft[];
  warnings: string[];
}
export interface ScanOutcome {
  projectId?: string;
  added: number;
  matched: number;
  conflicts: number;
}
type Recognizer = (
  photo: Photo,
  report: (s: string) => void,
) => Promise<ScanResult>;
const recognize: Recognizer = async (photo, report) => {
  if (photo.engine === "openai") {
    const response = await fetch("/api/detect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        photoId: photo.id,
        image: await dataUrl(photo.blob),
      }),
      signal: AbortSignal.timeout(200000),
    });
    const result = await response.json();
    if (!response.ok)
      throw new Error(result.error || "No se pudo analizar la foto.");
    return result;
  }
  const local = await import("./local-ocr");
  await ensureLocalReady(report);
  return local.recognizeLocal(photo.blob, photo.id, report);
};
export class ScanQueue {
  private running = false;
  private wake = false;
  constructor(
    private read: Recognizer = recognize,
    private report: (photoId: string, text: string) => void = () => {},
    private completed: (outcome: ScanOutcome) => void = () => {},
  ) {}
  async start() {
    return this.kick(true);
  }
  async kick(recover = false) {
    if (this.running) {
      this.wake = true;
      return;
    }
    this.running = true;
    try {
      const run = async () => {
        if (recover)
          await db.photos
            .where("state")
            .equals("analyzing")
            .modify({ state: "pending" });
        while (true) {
          const photo = await db.transaction("rw", db.photos, async () => {
            const next = await db.photos
              .where("state")
              .equals("pending")
              .sortBy("createdAt")
              .then((p) => p[0]);
            if (next)
              await db.photos.update(next.id, {
                state: "analyzing",
                error: undefined,
              });
            return next;
          });
          if (!photo) break;
          try {
            const result = await this.read(photo, (text) =>
              this.report(photo.id, text),
            );
            if (!result.drafts.length)
              throw new Error(
                "No se han leído coordenadas completas. Prueba con una foto más nítida o añade los puntos a mano.",
              );
            // La foto puede haberse eliminado mientras el worker terminaba.
            if (await db.photos.get(photo.id)) {
              const merged = await db.storeAnalysis(
                photo.id,
                result.drafts,
                result.warnings,
              );
              this.completed({
                projectId: photo.projectId,
                added: merged.added,
                matched: merged.matched,
                conflicts: merged.conflicts,
              });
            }
          } catch (error) {
            await db.photos.update(photo.id, {
              state: "error",
              error: (error as Error).message,
              retryWhenReady: error instanceof OcrPreparationError,
            });
          } finally {
            this.report(photo.id, "");
          }
        }
      };
      if (typeof navigator !== "undefined" && navigator.locks) {
        await navigator.locks.request(
          "rallywp-ocr-queue",
          { ifAvailable: true },
          async (lock) => {
            if (lock) await run();
          },
        );
      } else await run();
    } finally {
      this.running = false;
      // Si se añadió una foto justo al terminar, no queda esperando otro clic.
      if (this.wake) {
        this.wake = false;
        void this.kick();
      }
    }
  }
}
