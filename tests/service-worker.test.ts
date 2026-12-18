import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { it, expect, vi } from "vitest";
const source = readFileSync("apps/web/public/sw.js", "utf8");
it("retiene la versión anterior completa y elimina una descarga parcial más reciente", async () => {
  const listeners: Record<
    string,
    (event: { waitUntil: (promise: Promise<unknown>) => void }) => void
  > = {};
  const remove = vi.fn(async () => true),
    claim = vi.fn(async () => {});
  runInNewContext(source, {
    self: {
      addEventListener: (name: string, handler: (typeof listeners)[string]) =>
        (listeners[name] = handler),
      clients: { claim },
    },
    caches: {
      keys: async () => [
        "rallywp-shell-good",
        "rallywp-shell-partial",
        "rallywp-shell-BUILD_ID",
      ],
      open: async (key: string) => ({
        match: async () => (key === "rallywp-shell-good" ? {} : undefined),
      }),
      delete: remove,
    },
  });
  let done!: Promise<unknown>;
  listeners.activate({ waitUntil: (p) => (done = p) });
  await done;
  expect(remove).toHaveBeenCalledWith("rallywp-shell-partial");
  expect(remove).not.toHaveBeenCalledWith("rallywp-shell-good");
  expect(claim).toHaveBeenCalledOnce();
});
it("una instalación fallida limpia su caché parcial y no se activa", async () => {
  const listeners: Record<
    string,
    (event: { waitUntil: (promise: Promise<unknown>) => void }) => void
  > = {};
  const remove = vi.fn(async () => true);
  let done!: Promise<unknown>;
  runInNewContext(source, {
    self: {
      addEventListener: (name: string, handler: (typeof listeners)[string]) =>
        (listeners[name] = handler),
    },
    caches: { open: async () => ({}), delete: remove },
    fetch: async () => ({ ok: false }),
  });
  listeners.install({ waitUntil: (p) => (done = p) });
  await expect(done).rejects.toThrow();
  expect(remove).toHaveBeenCalledWith("rallywp-shell-BUILD_ID");
});
