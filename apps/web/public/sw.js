const CACHE = "rallywp-shell-BUILD_ID";
self.addEventListener('message',event=>{if(event.data==='ACTIVATE_UPDATE')self.skipWaiting();});
self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const response = await fetch("./", { cache: "reload" });
      if (!response.ok) throw new Error("No se pudo guardar la aplicación");
      await cache.put("./", response);
      const manifest=await fetch('./app-assets.json',{cache:'reload'});
      if(!manifest.ok)throw new Error('No se pudo guardar la lista de archivos offline');
      const assets=await manifest.json();
      await cache.addAll([...assets, "./manifest.webmanifest", "./icon.svg"]);
    })(),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith("rallywp-shell-") && key !== CACHE)
          await caches.delete(key);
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
        return (await cache.match('./'))??fetch(event.request);
      }
      const cached = await cache.match(event.request);
      if (event.request.cache === 'reload' || url.pathname.endsWith('/ocr/manifest.json')) {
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
