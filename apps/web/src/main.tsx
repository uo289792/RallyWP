import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  coordinate,
  exportable,
  makeDraft,
  newId,
  problems,
  warnings,
  waypoint,
  type Box,
  type Draft,
} from "@rallywp/domain";
import { toGpx } from "@rallywp/gpx";
import { db, type Photo } from "./db";
import { dataUrl, decodePhoto, download, preparePhoto } from "./media";
import "./styles.css";

function usePhotoUrl(blob?: Blob) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!blob) {
      setUrl("");
      return;
    }
    const url = URL.createObjectURL(blob);
    setUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return url;
}
function Picture({ photo, box }: { photo: Photo; box?: Box }) {
  const url = usePhotoUrl(photo.blob);
  const [zoom, setZoom] = useState(1);
  useEffect(() => setZoom(1), [photo.id]);
  return (
    <div className="picture">
      <div className="picture-tools">
        <span>{photo.name}</span>
        <button
          type="button"
          onClick={() => setZoom((z) => (z === 1 ? 2 : z === 2 ? 3 : 1))}
        >
          Ampliar ×{zoom}
        </button>
      </div>
      <div className="image-scroll">
        <div className="image-inner" style={{ width: `${zoom * 100}%` }}>
          <img src={url} alt="Foto original del roadbook" />
          {box && (
            <div
              className="highlight"
              style={{
                left: `${box.x / 10}%`,
                top: `${box.y / 10}%`,
                width: `${Math.min(box.width, 1000 - box.x) / 10}%`,
                height: `${Math.min(box.height, 1000 - box.y) / 10}%`,
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
function Cropper({
  photo,
  onSave,
  onClose,
}: {
  photo: Photo;
  onSave: (blob: Blob) => Promise<void>;
  onClose: () => void;
}) {
  const url = usePhotoUrl(photo.blob);
  const [box, setBox] = useState<Box>();
  const start = useRef<{ x: number; y: number }>();
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const pos = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.min(1000, Math.max(0, ((e.clientX - r.left) / r.width) * 1000)),
      y: Math.min(1000, Math.max(0, ((e.clientY - r.top) / r.height) * 1000)),
    };
  };
  async function crop() {
    if (!box) return;
    setWorking(true);
    try {
      const image = await decodePhoto(photo.blob);
      const canvas = document.createElement("canvas");
      canvas.width = Math.round((image.naturalWidth * box.width) / 1000);
      canvas.height = Math.round((image.naturalHeight * box.height) / 1000);
      if (canvas.width < 100 || canvas.height < 100)
        throw new Error("Selecciona una zona más grande.");
      canvas
        .getContext("2d")!
        .drawImage(
          image,
          (image.naturalWidth * box.x) / 1000,
          (image.naturalHeight * box.y) / 1000,
          canvas.width,
          canvas.height,
          0,
          0,
          canvas.width,
          canvas.height,
        );
      const blob = await new Promise<Blob>((r, j) =>
        canvas.toBlob(
          (b) => (b ? r(b) : j(new Error("No se pudo recortar"))),
          "image/png",
        ),
      );
      await onSave(blob);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(false);
    }
  }
  return (
    <div className="modal-backdrop">
      <section
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label="Recortar foto"
      >
        <div className="section-head">
          <h2>Recortar foto</h2>
          <button onClick={onClose}>Cerrar</button>
        </div>
        <p>
          Arrastra sobre la zona que quieres analizar. Conserva los números y
          las coordenadas completos.
        </p>
        <div
          className="crop-surface"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            start.current = pos(e);
            setBox(undefined);
          }}
          onPointerMove={(e) => {
            if (!start.current) return;
            const p = pos(e);
            setBox({
              x: Math.min(p.x, start.current.x),
              y: Math.min(p.y, start.current.y),
              width: Math.abs(p.x - start.current.x),
              height: Math.abs(p.y - start.current.y),
            });
          }}
          onPointerUp={() => {
            start.current = undefined;
          }}
          onPointerCancel={() => {
            start.current = undefined;
          }}
        >
          <img
            src={url}
            alt="Selecciona la zona a recortar"
            draggable={false}
          />
          {box && (
            <div
              className="highlight"
              style={{
                left: `${box.x / 10}%`,
                top: `${box.y / 10}%`,
                width: `${box.width / 10}%`,
                height: `${box.height / 10}%`,
              }}
            />
          )}
        </div>
        {error && <p role="alert">{error}</p>}
        <button
          className="primary"
          disabled={!box || working}
          onClick={() => void crop()}
        >
          {working ? "Guardando…" : "Guardar recorte como otra foto"}
        </button>
      </section>
    </div>
  );
}
interface ApiStatus {
  authenticated: boolean;
  requiresLogin: boolean;
  detectionAvailable: boolean;
}
export function App() {
  const [points, setPoints] = useState<Draft[]>([]);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [title, setTitle] = useState("Waypoints");
  const [selected, setSelected] = useState<string>();
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState<string>();
  const [online, setOnline] = useState(navigator.onLine);
  const [api, setApi] = useState<ApiStatus>();
  const [recognitionMode, setRecognitionMode] = useState<"local" | "openai">(
    "local",
  );
  const [password, setPassword] = useState("");
  const [tab, setTab] = useState<"points" | "photos">("photos");
  const [onlyPending, setOnlyPending] = useState(false);
  const [manual, setManual] = useState(false);
  const [manualNumber, setManualNumber] = useState("1");
  const [manualLat, setManualLat] = useState("");
  const [manualLon, setManualLon] = useState("");
  const [crop, setCrop] = useState<Photo>();
  const [exportOpen, setExportOpen] = useState(false);
  const [exportConfirmed, setExportConfirmed] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);
  const [updateReady, setUpdateReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const registrationRef = useRef<ServiceWorkerRegistration>();
  const pendingWrites = useRef(0);
  const saveQueue = useRef<Promise<unknown>>(Promise.resolve());
  const active = points.find((p) => p.id === selected);
  const included = points.filter((p) => !p.excluded);
  const remaining = included.filter(
    (p) => !p.verified || problems(p, points).length,
  ).length;
  const visible = points.filter(
    (p) => !onlyPending || (!p.excluded && !p.verified),
  );
  async function refresh() {
    const [p, f, t] = await Promise.all([
      db.points.toArray(),
      db.photos.orderBy("createdAt").toArray(),
      db.settings.get("title"),
    ]);
    setPoints(p.sort((a, b) => (a.number ?? 100000) - (b.number ?? 100000)));
    setPhotos(f);
    if (t) setTitle(t.value);
  }
  async function checkApi() {
    try {
      const r = await fetch("/api/status");
      if (r.ok) setApi(await r.json());
    } catch {
      /* offline manual use remains available */
    }
  }
  useEffect(() => {
    void refresh().catch(() =>
      setNotice(
        "No se pudo abrir el almacenamiento. Comprueba el espacio del navegador.",
      ),
    );
    void checkApi();
    const network = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine) void checkApi();
    };
    window.addEventListener("online", network);
    window.addEventListener("offline", network);
    if ("serviceWorker" in navigator && import.meta.env.PROD)
      navigator.serviceWorker
        .register("./sw.js")
        .then((registration) => {
          registrationRef.current = registration;
          if (registration.waiting) setUpdateReady(true);
          registration.addEventListener("updatefound", () => {
            registration.installing?.addEventListener("statechange", () => {
              if (registration.waiting && navigator.serviceWorker.controller)
                setUpdateReady(true);
            });
          });
          return navigator.serviceWorker.ready;
        })
        .then(() => setOfflineReady(true))
        .catch(() => {});
    return () => {
      window.removeEventListener("online", network);
      window.removeEventListener("offline", network);
    };
  }, []);
  async function attempt(action: () => Promise<void>) {
    try {
      await action();
    } catch (e) {
      setNotice((e as Error).message);
    }
  }
  function edit(id: string, patch: Parameters<typeof db.edit>[1]) {
    pendingWrites.current++;
    setSaving(true);
    setPoints((list) =>
      list.map((p) => (p.id === id ? { ...p, ...patch, verified: false } : p)),
    );
    saveQueue.current = saveQueue.current
      .then(() => db.edit(id, patch))
      .catch(() => {
        setNotice("No se pudo guardar el cambio. Vuelve a intentarlo.");
        void refresh();
      })
      .finally(() => {
        pendingWrites.current--;
        if (!pendingWrites.current) setSaving(false);
      });
  }
  async function addPhoto(blob: Blob, name: string) {
    const p: Photo = {
      id: newId(),
      blob,
      name,
      createdAt: new Date().toISOString(),
      state: "pending",
      warnings: [],
    };
    await db.photos.add(p);
    await refresh();
    setTab("photos");
    setNotice(
      "Foto guardada en este dispositivo. Revisa el encuadre antes de analizar.",
    );
  }
  async function importFiles(files: FileList | null) {
    if (!files) return;
    setBusy("photo");
    try {
      for (const file of Array.from(files))
        await addPhoto(await preparePhoto(file), file.name || "Foto");
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setBusy(undefined);
    }
  }
  async function scan(photo: Photo) {
    if (busy) return;
    setBusy(photo.id);
    setNotice(
      recognitionMode === "local"
        ? "Analizando en este dispositivo. La foto no se envía a ningún servidor."
        : "Analizando la foto con dos lecturas de OpenAI. Puede tardar más de un minuto.",
    );
    try {
      let result: { drafts: Draft[]; warnings: string[] };
      if (recognitionMode === "local") {
        const { recognizeLocal } = await import("./local-ocr");
        result = await recognizeLocal(photo.blob, photo.id, setNotice);
      } else {
        const response = await fetch("/api/detect", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            photoId: photo.id,
            image: await dataUrl(photo.blob),
          }),
          signal: AbortSignal.timeout(200000),
        });
        const remoteResult = await response.json();
        if (!response.ok)
          throw new Error(remoteResult.error ?? "No se pudo analizar la foto");
        result = remoteResult;
      }
      const merged = await db.storeAnalysis(
        photo.id,
        result.drafts,
        result.warnings,
      );
      await refresh();
      setSelected(merged.points.find((p) => !p.excluded && !p.verified)?.id);
      setTab("points");
      setNotice(
        `${merged.added} nuevos · ${merged.matched} ya existentes · ${merged.conflicts} conflictos. Compara los bloques de la foto con la lista, por si falta alguno.`,
      );
    } catch (e) {
      setNotice(
        `${(e as Error).message} La foto sigue guardada para volver a intentarlo.`,
      );
    } finally {
      setBusy(undefined);
    }
  }
  async function addManual(e: React.FormEvent) {
    e.preventDefault();
    await attempt(async () => {
      const p = makeDraft({
        number: Number(manualNumber),
        latitudeText: manualLat.trim(),
        longitudeText: manualLon.trim(),
      });
      waypoint(p);
      const result = await db.importPoints([p]);
      await refresh();
      setSelected(
        result.points.find((x) => x.id === p.id)?.id ??
          result.points.find((x) => x.number === p.number)?.id,
      );
      setTab("points");
      setManual(false);
      setManualLat("");
      setManualLon("");
      setNotice(
        result.matched
          ? "El punto ya existe con las mismas coordenadas. No se ha duplicado."
          : result.conflicts
            ? "Hay otra versión con el mismo número. Compara y elige cuál conservar."
            : "Punto guardado. Comprueba las coordenadas y márcalo como revisado.",
      );
    });
  }
  async function verify(p: Draft) {
    await attempt(async () => {
      await saveQueue.current;
      const current = await db.points.get(p.id);
      const all = await db.points.toArray();
      if (!current) throw new Error("Punto no encontrado");
      const errors = problems(current, all);
      if (errors.length) throw new Error(errors.join(". "));
      await db.points.update(p.id, { verified: true });
      await refresh();
      const next = all.find((x) => x.id !== p.id && !x.excluded && !x.verified);
      if (next) setSelected(next.id);
      setNotice(`${p.number === null ? "Punto" : `WP${p.number}`} revisado`);
    });
  }
  async function keep(p: Draft) {
    await attempt(async () => {
      await saveQueue.current;
      await db.transaction("rw", db.points, async () => {
        const all = await db.points.toArray();
        for (const x of all)
          if (x.id !== p.id && !x.excluded && x.number === p.number)
            await db.points.update(x.id, { excluded: true, verified: false });
        await db.points.update(p.id, { verified: false });
      });
      await refresh();
      setNotice(
        "Versión conservada. Comprueba las coordenadas antes de marcarla como revisada.",
      );
    });
  }
  async function exportFile(share = false) {
    await attempt(async () => {
      await saveQueue.current;
      const ready = exportable(await db.points.toArray());
      const file = new File(
        [toGpx(ready, title)],
        `${title.replace(/[^\p{L}\p{N}_-]/gu, "_") || "waypoints"}.gpx`,
        { type: "application/gpx+xml" },
      );
      if (share && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title });
        } catch (e) {
          if ((e as Error).name !== "AbortError") throw e;
        }
      } else download(file, file.name);
    });
  }
  async function backup() {
    await saveQueue.current;
    const result = {
      version: 2,
      title,
      points: await db.points.toArray(),
      photos: await Promise.all(
        (await db.photos.toArray()).map(async (p) => ({
          ...p,
          blob: undefined,
          image: await dataUrl(p.blob),
        })),
      ),
    };
    download(
      new Blob([JSON.stringify(result)], { type: "application/json" }),
      "rallywp-copia.json",
    );
  }
  const evidence = active?.evidence[0];
  const sourcePhoto = photos.find((p) => p.id === evidence?.photoId);
  return (
    <>
      <header>
        <strong>RallyWP</strong>
        <span>
          {online ? "Con conexión" : "Sin conexión"}
          {offlineReady ? " · interfaz offline" : ""}
          {saving ? " · guardando…" : ""}
        </span>
        <button
          onClick={() => {
            setExportConfirmed(false);
            setExportOpen(true);
          }}
          disabled={!included.length || remaining > 0}
        >
          Exportar GPX
        </button>
      </header>
      <main>
        {updateReady && (
          <div className="notice">
            Hay una actualización disponible.
            <button
              disabled={!!busy || saving}
              onClick={() =>
                void attempt(async () => {
                  await saveQueue.current;
                  navigator.serviceWorker.addEventListener(
                    "controllerchange",
                    () => location.reload(),
                    { once: true },
                  );
                  registrationRef.current?.waiting?.postMessage(
                    "ACTIVATE_UPDATE",
                  );
                })
              }
            >
              Guardar y actualizar
            </button>
          </div>
        )}
        <div className="topline">
          <label className="document-title">
            Nombre del archivo
            <input
              aria-label="Nombre del archivo"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                void db.settings.put({ key: "title", value: e.target.value });
              }}
            />
          </label>
          <div className="summary">
            <b>{included.length}</b> puntos · <b>{remaining}</b> pendientes de
            revisión
          </div>
        </div>
        <section className="capture">
          <div className="capture-actions">
            <label className="button primary">
              Hacer foto
              <input
                aria-label="Hacer foto"
                type="file"
                accept="image/*"
                capture="environment"
                disabled={!!busy}
                onChange={(e) => {
                  void importFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
            <label className="button">
              Elegir fotos
              <input
                aria-label="Elegir fotos"
                type="file"
                accept="image/*"
                multiple
                disabled={!!busy}
                onChange={(e) => {
                  void importFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
            <button
              onClick={() => {
                setManualNumber(
                  String(
                    Math.max(
                      0,
                      ...points
                        .filter((p) => !p.excluded)
                        .map((p) => p.number ?? 0),
                    ) + 1,
                  ),
                );
                setManual(true);
              }}
            >
              Añadir manualmente
            </button>
          </div>
          <p>
            Fotografía pocos bloques, de frente y con los dígitos nítidos. El
            OCR local es gratuito y procesa las fotos en este dispositivo.
            Confirma los números de waypoint y revisa todas las coordenadas.
          </p>
          <button
            disabled={!!busy}
            onClick={() =>
              void attempt(async () => {
                setBusy("prepare");
                try {
                  const { prepareOffline } = await import("./local-ocr");
                  await prepareOffline(setNotice);
                } finally {
                  setBusy(undefined);
                }
              })
            }
          >
            Preparar OCR para usar sin conexión
          </button>
          {api?.detectionAvailable && (
            <label className="mode">
              Reconocimiento
              <select
                aria-label="Modo de reconocimiento"
                value={recognitionMode}
                onChange={(e) =>
                  setRecognitionMode(e.target.value as "local" | "openai")
                }
              >
                <option value="local">Local · gratuito</option>
                <option value="openai">
                  OpenAI · de pago, necesita Internet
                </option>
              </select>
            </label>
          )}
          {recognitionMode === "openai" && (
            <p className="warning">
              Se enviará esta foto a OpenAI para dos lecturas. El consumo se
              factura a la cuenta de la clave configurada.
            </p>
          )}
          {recognitionMode === "openai" &&
            api?.requiresLogin &&
            !api.authenticated && (
              <form
                className="login"
                onSubmit={(e) => {
                  e.preventDefault();
                  void attempt(async () => {
                    const r = await fetch("/api/session", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ password }),
                    });
                    if (!r.ok) throw new Error("No se pudo iniciar sesión");
                    setPassword("");
                    await checkApi();
                  });
                }}
              >
                <label>
                  Contraseña de acceso
                  <input
                    aria-label="Contraseña de acceso"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </label>
                <button>Entrar para analizar</button>
              </form>
            )}
        </section>
        {notice && (
          <div className="notice" role="status">
            {notice}
            <button aria-label="Cerrar aviso" onClick={() => setNotice("")}>
              ×
            </button>
          </div>
        )}
        <nav aria-label="Contenido">
          <button
            aria-current={tab === "photos" ? "page" : undefined}
            onClick={() => setTab("photos")}
          >
            Fotos ({photos.length})
          </button>
          <button
            aria-current={tab === "points" ? "page" : undefined}
            onClick={() => setTab("points")}
          >
            Puntos ({points.length})
          </button>
        </nav>
        {tab === "photos" ? (
          <section className="photos">
            {!photos.length && (
              <p className="empty">
                Todavía no hay fotos. Usa la cámara, elige una imagen o añade un
                punto manualmente.
              </p>
            )}
            {photos.map((photo) => (
              <article className="photo-card" key={photo.id}>
                <Picture photo={photo} />
                <div className="photo-actions">
                  <span>
                    {photo.state === "pending"
                      ? "Pendiente de analizar"
                      : "Analizada"}
                  </span>
                  <button disabled={!!busy} onClick={() => setCrop(photo)}>
                    Recortar
                  </button>
                  <button
                    className="primary"
                    disabled={
                      !!busy ||
                      (recognitionMode === "openai" &&
                        (!online ||
                          !api?.authenticated ||
                          !api?.detectionAvailable))
                    }
                    onClick={() => void scan(photo)}
                  >
                    {busy === photo.id
                      ? "Analizando…"
                      : photo.state === "analyzed"
                        ? "Volver a analizar"
                        : "Analizar"}
                  </button>
                </div>
                {photo.warnings.map((w, i) => (
                  <p className="warning" key={i}>
                    {w}
                  </p>
                ))}
              </article>
            ))}
          </section>
        ) : (
          <section>
            <div className="list-toolbar">
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={onlyPending}
                  onChange={(e) => setOnlyPending(e.target.checked)}
                />
                Solo pendientes
              </label>
              <span>{points.filter((p) => p.excluded).length} excluidos</span>
            </div>
            {!points.length ? (
              <p className="empty">Todavía no hay puntos.</p>
            ) : (
              <div className="review-grid">
                <div className="point-list" aria-label="Lista de puntos">
                  {visible.map((p) => (
                    <button
                      className={`point-row ${p.id === selected ? "selected" : ""} ${p.excluded ? "excluded" : ""}`}
                      key={p.id}
                      onClick={() => setSelected(p.id)}
                    >
                      <span className="point-number">
                        {p.number === null ? "Sin nº" : `WP${p.number}`}
                      </span>
                      <span className="point-coordinates">
                        {p.latitudeText || "Sin latitud"}
                        <br />
                        {p.longitudeText || "Sin longitud"}
                      </span>
                      <span
                        className={`state ${p.excluded ? "" : p.verified ? "ok" : "pending"}`}
                      >
                        {p.excluded
                          ? "Excluido"
                          : problems(p, points).length
                            ? "Revisar datos"
                            : p.verified
                              ? "Revisado"
                              : "Sin revisar"}
                      </span>
                    </button>
                  ))}
                </div>
                {active ? (
                  <article className="review-detail">
                    <div className="section-head">
                      <h2>
                        {active.number === null
                          ? "Punto sin número"
                          : `WP${active.number}`}
                      </h2>
                      <span>
                        {active.source === "manual"
                          ? "Entrada manual"
                          : "Detectado en foto"}
                      </span>
                    </div>
                    {sourcePhoto && (
                      <Picture photo={sourcePhoto} box={evidence?.box} />
                    )}{" "}
                    {active.evidence.length > 1 && (
                      <p>
                        {active.evidence.length} fotos coinciden con este punto.{" "}
                        <button
                          onClick={() => {
                            const p = {
                              ...active,
                              evidence: [
                                ...active.evidence.slice(1),
                                active.evidence[0],
                              ],
                            };
                            setPoints((all) =>
                              all.map((x) => (x.id === p.id ? p : x)),
                            );
                          }}
                        >
                          Ver otra foto
                        </button>
                      </p>
                    )}
                    {evidence && (
                      <details>
                        <summary>Texto original leído</summary>
                        <pre>{evidence.rawText}</pre>
                      </details>
                    )}
                    <div className="point-form">
                      <label>
                        Número de waypoint
                        <input
                          aria-label="Número de waypoint"
                          inputMode="numeric"
                          type="number"
                          min="1"
                          max="99999"
                          value={active.number ?? ""}
                          onChange={(e) =>
                            edit(active.id, {
                              number:
                                e.target.value === ""
                                  ? null
                                  : Number(e.target.value),
                            })
                          }
                        />
                      </label>
                      <label>
                        Latitud
                        <input
                          aria-label="Latitud"
                          spellCheck={false}
                          value={active.latitudeText}
                          onChange={(e) =>
                            edit(active.id, { latitudeText: e.target.value })
                          }
                        />
                      </label>
                      <label>
                        Longitud
                        <input
                          aria-label="Longitud"
                          spellCheck={false}
                          value={active.longitudeText}
                          onChange={(e) =>
                            edit(active.id, { longitudeText: e.target.value })
                          }
                        />
                      </label>
                    </div>
                    <p className="format-help">
                      Grados y minutos: 30°42.987'N / 4°21.292'W. También admite
                      decimal con signo.
                    </p>
                    <p className="decimal">
                      {(() => {
                        try {
                          const p = waypoint(active);
                          return `Decimal: ${p.latitude.toFixed(8)}, ${p.longitude.toFixed(8)}`;
                        } catch {
                          return "Coordenadas pendientes de completar";
                        }
                      })()}
                    </p>
                    {problems(active, points).map((w, i) => (
                      <p className="error" key={`e${i}`}>
                        {w}
                      </p>
                    ))}
                    {warnings(active, points).map((w, i) => (
                      <p className="warning" key={`w${i}`}>
                        {w}
                      </p>
                    ))}
                    {points.some(
                      (p) =>
                        p.id !== active.id &&
                        !p.excluded &&
                        p.number === active.number,
                    ) &&
                      active.number !== null && (
                        <button onClick={() => void keep(active)}>
                          Conservar esta versión y excluir las otras del mismo
                          número
                        </button>
                      )}
                    <label className="checkbox">
                      <input
                        type="checkbox"
                        checked={active.excluded}
                        onChange={(e) =>
                          edit(active.id, { excluded: e.target.checked })
                        }
                      />
                      Excluir este punto del GPX
                    </label>
                    {!active.excluded && (
                      <button
                        className="primary verify"
                        disabled={
                          active.verified || problems(active, points).length > 0
                        }
                        onClick={() => void verify(active)}
                      >
                        {active.verified
                          ? "Revisado"
                          : "He comprobado el número, los dígitos y los hemisferios"}
                      </button>
                    )}
                  </article>
                ) : (
                  <p className="empty">Selecciona un punto para revisarlo.</p>
                )}
              </div>
            )}
          </section>
        )}
        <footer>
          <button onClick={() => void attempt(backup)}>
            Descargar copia de seguridad
          </button>
          <label className="button restore">
            Recuperar copia JSON
            <input
              type="file"
              aria-label="Recuperar copia JSON"
              accept="application/json,.json"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                void attempt(async () => {
                  if (file.size > 80 * 1024 * 1024)
                    throw new Error("La copia supera 80 MB.");
                  await saveQueue.current;
                  const { restoreBackup } = await import("./backup");
                  await restoreBackup(db, JSON.parse(await file.text()));
                  await refresh();
                  setTab("points");
                  setNotice(
                    "Copia recuperada y combinada con los puntos actuales. Revisa los puntos recuperados antes de exportar.",
                  );
                });
              }}
            />
          </label>
          <p>
            Los puntos y las fotos se guardan en este navegador. El GPX contiene
            solo waypoints, sin líneas, rutas ni tracks.
          </p>
          <p>
            El reconocimiento puede equivocarse incluso cuando varias lecturas
            coinciden. Compara también el número de bloques de la foto: una
            coordenada omitida puede no aparecer en la lista.
          </p>
        </footer>
      </main>
      {manual && (
        <div className="modal-backdrop">
          <section
            className="modal small"
            role="dialog"
            aria-modal="true"
            aria-label="Añadir punto manual"
          >
            <div className="section-head">
              <h2>Añadir punto</h2>
              <button onClick={() => setManual(false)}>Cerrar</button>
            </div>
            <form onSubmit={(e) => void addManual(e)}>
              <label>
                Número
                <input
                  aria-label="Número manual"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max="99999"
                  required
                  value={manualNumber}
                  onChange={(e) => setManualNumber(e.target.value)}
                />
              </label>
              <label>
                Latitud
                <input
                  aria-label="Latitud manual"
                  placeholder="30°42.987'N"
                  required
                  value={manualLat}
                  onChange={(e) => setManualLat(e.target.value)}
                />
              </label>
              <label>
                Longitud
                <input
                  aria-label="Longitud manual"
                  placeholder="4°21.292'W"
                  required
                  value={manualLon}
                  onChange={(e) => setManualLon(e.target.value)}
                />
              </label>
              <p>
                Decimal: 30.716450 / -4.354866667. No se completan números ni
                hemisferios automáticamente.
              </p>
              <button className="primary">Guardar para revisar</button>
            </form>
          </section>
        </div>
      )}
      {crop && (
        <Cropper
          photo={crop}
          onClose={() => setCrop(undefined)}
          onSave={(blob) => addPhoto(blob, `${crop.name} · recorte`)}
        />
      )}
      {exportOpen && (
        <div className="modal-backdrop">
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label="Revisión de exportación"
          >
            <div className="section-head">
              <h2>Exportar {included.length} puntos</h2>
              <button onClick={() => setExportOpen(false)}>Cerrar</button>
            </div>
            <p>
              {points.filter((p) => p.excluded).length} puntos excluidos. Solo
              se exportan los puntos revisados e incluidos.
            </p>
            <div className="export-list">
              {included.map((p) => (
                <div key={p.id}>
                  <b>WP{p.number}</b>
                  <span>
                    {p.latitudeText}
                    <br />
                    {p.longitudeText}
                  </span>
                </div>
              ))}
            </div>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={exportConfirmed}
                onChange={(e) => setExportConfirmed(e.target.checked)}
              />
              He comprobado que están todos los puntos que quiero exportar.
            </label>
            <div className="capture-actions">
              <button
                className="primary"
                disabled={!exportConfirmed || remaining > 0}
                onClick={() => void exportFile()}
              >
                Descargar GPX
              </button>
              <button
                disabled={!exportConfirmed || remaining > 0}
                onClick={() => void exportFile(true)}
              >
                Compartir GPX
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
const root = document.getElementById("root");
if (root) createRoot(root).render(<App />);
