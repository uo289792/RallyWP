const CACHE = "rallywp-shell-BUILD_ID";
self.addEventListener("message", (event) => {
  if (event.data === "ACTIVATE_UPDATE") self.skipWaiting();
});
self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const response = await fetch("./", { cache: "reload" });
      if (!response.ok) throw new Error("No se pudo guardar la aplicación");
      await cache.put("./", response);
      const manifest = await fetch("./app-assets.json", { cache: "reload" });
      if (!manifest.ok)
        throw new Error("No se pudo guardar la lista de archivos offline");
      const assets = await manifest.json();
      await cache.addAll([...assets, "./manifest.webmanifest", "./icon.svg"]);
    })().catch(async (error) => {
      await caches.delete(CACHE);
      throw error;
    }),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      // Conserva también la versión anterior para pestañas que aún están editando.
      const previous = (await caches.keys()).filter(
        (key) => key.startsWith("rallywp-shell-") && key !== CACHE,
      );
      let keep;
      for (const key of previous) {
        const old = await caches.open(key);
        if (
          (await old.match("./manifest.webmanifest")) &&
          (await old.match("./icon.svg"))
        )
          keep = key;
      }
      for (const key of previous) if (key !== keep) await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/")
  )
    return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(
        url.pathname.includes("/ocr/") ? "rallywp-ocr-v1" : CACHE,
      );
      if (event.request.mode === "navigate") {
        return (await cache.match("./")) ?? fetch(event.request);
      }
      const cached =
        (await cache.match(event.request)) ??
        (url.pathname.includes("/assets/")
          ? await caches.match(event.request)
          : undefined);
      if (
        event.request.cache === "reload" ||
        url.pathname.endsWith("/ocr/manifest.json")
      ) {
        try {
          const fresh = await fetch(event.request);
          if (fresh.ok) await cache.put(event.request, fresh.clone());
          return fresh;
        } catch (error) {
          if (cached) return cached;
          throw error;
        }
      }
      if (cached) return cached;
      const response = await fetch(event.request);
      if (response.ok) await cache.put(event.request, response.clone());
      return response;
    })(),
  );
});
