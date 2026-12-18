import { it, expect, vi } from "vitest";
import { UpdateCoordinator } from "../apps/web/src/automatic-updates";
it("espera a terminar la edición y el guardado antes de activar la nueva versión", async () => {
  let busy = true;
  const flush = vi.fn(async () => {}),
    reload = vi.fn(),
    postMessage = vi.fn();
  const updater = new UpdateCoordinator(() => !busy, flush, reload);
  updater.offer({ postMessage });
  await updater.tick();
  expect(postMessage).not.toHaveBeenCalled();
  busy = false;
  await updater.tick();
  expect(flush).toHaveBeenCalledTimes(1);
  expect(postMessage).toHaveBeenCalledWith("ACTIVATE_UPDATE");
  await updater.tick();
  expect(postMessage).toHaveBeenCalledTimes(1);
  expect(reload).not.toHaveBeenCalled();
  updater.controllerChanged();
  await updater.tick();
  await updater.tick();
  expect(reload).toHaveBeenCalledTimes(1);
});
it("no recarga una pestaña ocupada aunque otra pestaña haya activado la actualización", async () => {
  let busy = true;
  const reload = vi.fn();
  const updater = new UpdateCoordinator(
    () => !busy,
    async () => {},
    reload,
  );
  updater.controllerChanged();
  await updater.tick();
  expect(reload).not.toHaveBeenCalled();
  busy = false;
  await updater.tick();
  expect(reload).toHaveBeenCalledOnce();
});
it("recomprueba la edición si el usuario empieza a escribir mientras acaba el guardado", async () => {
  let busy = false,
    finish!: () => void;
  const postMessage = vi.fn();
  const updater = new UpdateCoordinator(
    () => !busy,
    () => new Promise<void>((r) => (finish = r)),
    vi.fn(),
  );
  updater.offer({ postMessage });
  const ticking = updater.tick();
  busy = true;
  finish();
  await ticking;
  expect(postMessage).not.toHaveBeenCalled();
});
