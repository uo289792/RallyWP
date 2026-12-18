import { it, expect, vi } from "vitest";
import {
  createOcrPreparation,
  OcrPreparationError,
} from "../apps/web/src/offline";
it("la apertura y la cola comparten una sola preparación y los usos posteriores no repiten la descarga", async () => {
  let release!: () => void;
  const prepare = vi.fn(() => new Promise<void>((r) => (release = r)));
  const load = vi.fn(async () => ({ prepareOffline: prepare }));
  const ensure = createOcrPreparation(load);
  const opening = ensure(),
    scan = ensure();
  await Promise.resolve();
  release();
  await Promise.all([opening, scan]);
  await ensure();
  expect(load).toHaveBeenCalledTimes(1);
  expect(prepare).toHaveBeenCalledTimes(1);
});
it("una primera descarga interrumpida permite reintentar al recuperar conexión", async () => {
  const prepare = vi
    .fn()
    .mockRejectedValueOnce(new Error("sin conexión"))
    .mockResolvedValueOnce(undefined);
  const ensure = createOcrPreparation(async () => ({
    prepareOffline: prepare,
  }));
  await expect(ensure()).rejects.toBeInstanceOf(OcrPreparationError);
  await expect(ensure()).resolves.toBeUndefined();
  expect(prepare).toHaveBeenCalledTimes(2);
});
