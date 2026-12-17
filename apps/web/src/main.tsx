import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { liveQuery } from "dexie";
import {
  exportable,
  makeDraft,
  newId,
  problems,
  type Draft,
} from "@rallywp/domain";
import { toGpx } from "@rallywp/gpx";
import { db, type Photo, type Project } from "./db";
import { download, preparePhoto } from "./media";
import { parseGpx } from "./gpx-import";
import { ScanQueue } from "./scan-queue";
import "./styles.css";

const safeName = (s: string) =>
  s.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").trim() || "Waypoints";
const pointOrder = (a: Draft, b: Draft) => {
  if (a.number !== null && b.number !== null) return a.number - b.number;
  if (a.number !== null) return -1;
  if (b.number !== null) return 1;
  return (a.order ?? 0) - (b.order ?? 0);
};
type DeleteTarget = {
  type: "project" | "photo" | "point";
  id: string;
  name: string;
};
export function App() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [allPhotos, setAllPhotos] = useState<Photo[]>([]);
  const [allPoints, setAllPoints] = useState<Draft[]>([]);
  const [active, setActive] = useState("");
  const [title, setTitle] = useState("");
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(0);
  const [progress, setProgress] = useState<Record<string, string>>({});
  const [uploads, setUploads] = useState(0);
  const [showFiles, setShowFiles] = useState(false);
  const [showPhotos, setShowPhotos] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget>();
  const [engine, setEngine] = useState<"local" | "openai">("local");
  const [remoteAvailable, setRemoteAvailable] = useState(false);
  const [offline, setOffline] = useState(!navigator.onLine);
  const [offlineBusy, setOfflineBusy] = useState(false);
  const [updateReady, setUpdateReady] = useState<ServiceWorkerRegistration>();
  const writes = useRef(Promise.resolve());
  const queue = useRef<ScanQueue>();
  if (!queue.current)
    queue.current = new ScanQueue(undefined, (id, text) =>
      setProgress((p) => ({ ...p, [id]: text })),
    );

  const photos = allPhotos.filter((p) => p.projectId === active);
  const points = allPoints
    .filter((p) => p.projectId === active)
    .sort(pointOrder);
  const included = points.filter((p) => !p.excluded);
  const invalid = included.filter((p) => problems(p, included).length);
  const queued = allPhotos.filter(
    (p) => p.state === "pending" || p.state === "analyzing",
  );
  const currentPhoto = allPhotos.find((p) => p.state === "analyzing");

  function persist(action: () => Promise<unknown>) {
    setSaving((n) => n + 1);
    writes.current = writes.current
      .then(action)
      .then(
        () => {},
        (e) => setError(`No se pudo guardar: ${(e as Error).message}`),
      )
      .finally(() => setSaving((n) => n - 1));
    return writes.current;
  }
  async function attempt(action: () => Promise<void>) {
    setError("");
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function selectProject(p: Project) {
    setActive(p.id);
    setTitle(p.name);
    setShowFiles(false);
    setNotice("");
    setError("");
    persist(() => db.settings.put({ key: "activeProject", value: p.id }));
  }
  useEffect(() => {
    let disposed = false;
    const subscription = liveQuery(async () => ({
      projects: await db.projects.orderBy("updatedAt").reverse().toArray(),
      photos: await db.photos.orderBy("createdAt").toArray(),
      points: await db.points.toArray(),
    })).subscribe({
      next: (s) => {
        setProjects(s.projects);
        setAllPhotos(s.photos);
        setAllPoints(s.points);
      },
      error: (e) =>
        setError(`No se puede abrir el almacenamiento: ${e.message}`),
    });
    void attempt(async () => {
      let items = await db.projects.toArray();
      if (!items.length) items = [await db.createProject("Mis waypoints")];
      const saved = await db.settings.get("activeProject");
      const p = items.find((p) => p.id === saved?.value) || items[0];
      if (disposed) return;
      setActive(p.id);
      setTitle(p.name);
      setReady(true);
      void queue.current!.start();
    });
    void fetch("/api/status")
      .then((r) => (r.ok ? r.json() : undefined))
      .then((s) =>
        setRemoteAvailable(!!s?.authenticated && !!s?.detectionAvailable),
      )
      .catch(() => {});
    const network = () => setOffline(!navigator.onLine);
    window.addEventListener("online", network);
    window.addEventListener("offline", network);
    if ("serviceWorker" in navigator && import.meta.env.PROD)
      void navigator.serviceWorker
        .register("./sw.js")
        .then((reg) => {
          if (reg.waiting) setUpdateReady(reg);
          reg.addEventListener("updatefound", () =>
            reg.installing?.addEventListener("statechange", () => {
              if (reg.waiting && navigator.serviceWorker.controller)
                setUpdateReady(reg);
            }),
          );
        })
        .catch(() => {});
    return () => {
      disposed = true;
      subscription.unsubscribe();
      window.removeEventListener("online", network);
      window.removeEventListener("offline", network);
    };
  }, []);

  function edit(
    p: Draft,
    patch: Partial<
      Pick<
        Draft,
        "number" | "name" | "latitudeText" | "longitudeText" | "excluded"
      >
    >,
  ) {
    // Los campos mantienen su texto mientras el guardado queda en cola.
    setAllPoints((list) =>
      list.map((x) => (x.id === p.id ? { ...x, ...patch } : x)),
    );
    void persist(() => db.edit(p.id, patch));
  }
  function rename(value: string) {
    setTitle(value);
    const id = active;
    void persist(() =>
      db.projects.update(id, {
        name: value.trim() || "Sin título",
        updatedAt: new Date().toISOString(),
      }),
    );
  }
  async function save() {
    await writes.current;
    setNotice("Archivo guardado en este dispositivo.");
  }
  async function newFile() {
    await writes.current;
    selectProject(await db.createProject(`Archivo ${projects.length + 1}`));
  }
  async function upload(files: FileList | null) {
    if (!files || !active) return;
    const projectId = active,
      mode = engine;
    setUploads((n) => n + files.length);
    // Cada carga tiene su propio bucle: no bloquea la cámara ni el OCR.
    for (const file of Array.from(files)) {
      try {
        const blob = await preparePhoto(file);
        if (!(await db.projects.get(projectId))) continue;
        await db.photos.add({
          id: newId(),
          projectId,
          blob,
          name: file.name || "Foto",
          createdAt: new Date().toISOString(),
          state: "pending",
          warnings: [],
          engine: mode,
        });
        void queue.current!.kick();
      } catch (e) {
        setError(`${file.name}: ${(e as Error).message}`);
      } finally {
        setUploads((n) => Math.max(0, n - 1));
      }
    }
  }
  async function importGpx(file?: File) {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) throw new Error("El GPX supera 10 MB.");
    const result = parseGpx(await file.text());
    await writes.current;
    // Importar siempre crea un archivo: no mezcla ni pisa el que está abierto.
    const p = await db.transaction("rw", db.projects, db.points, async () => {
      const p = await db.createProject(
        result.name || file.name.replace(/\.gpx$/i, ""),
      );
      await db.points.bulkAdd(
        result.points.map((point, index) => ({
          ...point,
          order: index,
          projectId: p.id,
        })),
      );
      return p;
    });
    selectProject(p);
    setNotice(`${result.points.length} puntos importados.`);
  }
  async function exportFile(share = false) {
    await writes.current;
    const current = (
      await db.points.where("projectId").equals(active).toArray()
    ).sort(pointOrder);
    const project = await db.projects.get(active);
    if (!project) throw new Error("No se encuentra el archivo.");
    const blob = new Blob([toGpx(exportable(current), project.name)], {
      type: "application/gpx+xml",
    });
    const name = `${safeName(project.name)}.gpx`;
    const file = new File([blob], name, { type: "application/gpx+xml" });
    if (share && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: project.name });
      } catch (e) {
        if ((e as Error).name !== "AbortError") throw e;
      }
    } else download(blob, name);
  }
  async function remove() {
    if (!deleteTarget) return;
    await writes.current;
    const target = deleteTarget;
    if (target.type === "point") await db.points.delete(target.id);
    if (target.type === "photo") await db.deletePhoto(target.id);
    if (target.type === "project") {
      await db.deleteProject(target.id);
      if (active === target.id) {
        const next =
          (await db.projects.toCollection().first()) ||
          (await db.createProject("Mis waypoints"));
        selectProject(next);
      }
    }
    setDeleteTarget(undefined);
  }
  async function prepareOffline() {
    setOfflineBusy(true);
    try {
      await (await import("./local-ocr")).prepareOffline(setNotice);
    } finally {
      setOfflineBusy(false);
    }
  }
  return (
    <>
      <header className="topbar">
        <strong>RallyWP</strong>
        <span className="connection">
          {offline ? "Sin conexión" : "Guardado local"}
        </span>
        <button
          onClick={() => setShowFiles((v) => !v)}
          aria-expanded={showFiles}
        >
          Mis archivos <span>{projects.length}</span>
        </button>
      </header>
      <main>
        {error && (
          <div role="alert" className="message error">
            {error}
            <button aria-label="Cerrar error" onClick={() => setError("")}>
              ×
            </button>
          </div>
        )}
        {notice && (
          <div role="status" className="message">
            {notice}
            <button aria-label="Cerrar aviso" onClick={() => setNotice("")}>
              ×
            </button>
          </div>
        )}
        {updateReady && (
          <div className="message">
            Hay una nueva versión.
            <button
              onClick={() =>
                void attempt(async () => {
                  await writes.current;
                  navigator.serviceWorker.addEventListener(
                    "controllerchange",
                    () => location.reload(),
                    { once: true },
                  );
                  updateReady.waiting?.postMessage("ACTIVATE_UPDATE");
                })
              }
            >
              Guardar y actualizar
            </button>
          </div>
        )}
        {showFiles && (
          <section className="library" aria-label="Mis archivos">
            <div className="section-title">
              <h2>Mis archivos</h2>
              <button onClick={() => void attempt(newFile)}>
                Nuevo archivo
              </button>
            </div>
            <div className="file-list">
              {projects.map((p) => (
                <article
                  key={p.id}
                  className={p.id === active ? "active-file" : ""}
                >
                  <button
                    className="file-open"
                    onClick={() => selectProject(p)}
                  >
                    <strong>{p.name}</strong>
                    <small>
                      {
                        allPoints.filter(
                          (x) => x.projectId === p.id && !x.excluded,
                        ).length
                      }{" "}
                      puntos ·{" "}
                      {allPhotos.filter((x) => x.projectId === p.id).length}{" "}
                      fotos
                    </small>
                  </button>
                  <button
                    className="delete"
                    aria-label={`Eliminar archivo ${p.name}`}
                    onClick={() =>
                      setDeleteTarget({
                        type: "project",
                        id: p.id,
                        name: p.name,
                      })
                    }
                  >
                    Eliminar
                  </button>
                </article>
              ))}
            </div>
          </section>
        )}
        <section className="workspace" aria-label="Archivo abierto">
          <div className="file-title">
            <label className="file-name">
              Nombre del archivo
              <input
                aria-label="Nombre del archivo"
                value={title}
                onChange={(e) => rename(e.target.value)}
                disabled={!ready}
              />
            </label>
            <div className="save-state" aria-live="polite">
              {saving ? "Guardando…" : "Guardado automáticamente"}
            </div>
            <button
              onClick={() => void attempt(save)}
              disabled={!ready || !!saving}
            >
              Guardar
            </button>
          </div>
          <div className="file-actions">
            <button onClick={() => void attempt(newFile)} disabled={!ready}>
              Nuevo archivo
            </button>
            <label className="button">
              Importar GPX
              <input
                type="file"
                accept=".gpx,application/gpx+xml,application/xml,text/xml"
                aria-label="Importar GPX"
                onChange={(e) => {
                  const f = e.currentTarget.files?.[0];
                  e.currentTarget.value = "";
                  void attempt(() => importGpx(f));
                }}
              />
            </label>
            <button
              className="primary"
              disabled={!included.length || !!invalid.length || !!saving}
              onClick={() => void attempt(() => exportFile())}
            >
              Exportar GPX
            </button>
            <button
              disabled={!included.length || !!invalid.length || !!saving}
              onClick={() => void attempt(() => exportFile(true))}
            >
              Compartir
            </button>
          </div>
        </section>
        <section className="capture" aria-label="Añadir puntos">
          <div className="capture-actions">
            <label className="button primary">
              Hacer foto
              <input
                type="file"
                accept="image/*"
                capture="environment"
                disabled={!ready}
                aria-label="Hacer foto"
                onChange={(e) => {
                  void upload(e.currentTarget.files);
                  e.currentTarget.value = "";
                }}
              />
            </label>
            <label className="button">
              Subir fotos
              <input
                type="file"
                accept="image/*"
                multiple
                disabled={!ready}
                aria-label="Subir fotos"
                onChange={(e) => {
                  void upload(e.currentTarget.files);
                  e.currentTarget.value = "";
                }}
              />
            </label>
            <button
              disabled={!ready}
              onClick={() =>
                void attempt(async () => {
                  await db.importPoints([makeDraft()], active);
                })
              }
            >
              Añadir punto
            </button>
          </div>
          <p>
            Las fotos se guardan y se analizan automáticamente. Puedes subir más
            mientras continúa el análisis.
          </p>
          {remoteAvailable && (
            <label className="engine">
              Reconocimiento
              <select
                value={engine}
                onChange={(e) => setEngine(e.target.value as typeof engine)}
              >
                <option value="local">Local · gratuito</option>
                <option value="openai">OpenAI · de pago por foto</option>
              </select>
            </label>
          )}
          {(queued.length > 0 || uploads > 0) && (
            <div className="queue" role="status">
              <span className="spinner" />
              <div>
                <strong>
                  {uploads > 0
                    ? `Guardando ${uploads} foto${uploads === 1 ? "" : "s"}…`
                    : `${queued.length} foto${queued.length === 1 ? "" : "s"} en proceso`}
                </strong>
                <small>
                  {currentPhoto
                    ? `${currentPhoto.name} · ${progress[currentPhoto.id] || "Analizando…"}`
                    : "Esperando el siguiente análisis…"}
                </small>
                <small>
                  Puedes seguir trabajando. Mantén la app abierta para terminar
                  el OCR.
                </small>
              </div>
            </div>
          )}
        </section>
        <section className="points-section" aria-label="Puntos">
          <div className="section-title">
            <h2>
              Puntos <span>{included.length}</span>
            </h2>
            <button
              onClick={() => setShowPhotos((v) => !v)}
              aria-expanded={showPhotos}
            >
              Fotos ({photos.length})
            </button>
          </div>
          {invalid.length > 0 && (
            <p className="inline-error">
              {invalid.length} punto
              {invalid.length === 1 ? " necesita" : "s necesitan"} corregir
              coordenadas o un número repetido para exportar.
            </p>
          )}
          {!points.length ? (
            <div className="empty">
              <strong>Este archivo todavía no tiene puntos</strong>
              <p>Haz una foto, importa un GPX o añade un punto manualmente.</p>
            </div>
          ) : (
            <table className="points-table">
              <caption className="sr-only">
                Puntos del archivo. Toca cualquier campo para editarlo.
              </caption>
              <thead>
                <tr>
                  <th>Punto</th>
                  <th>Latitud</th>
                  <th>Longitud</th>
                  <th>Detalle</th>
                  <th>
                    <span className="sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {points.map((p, i) => (
                  <PointRow
                    key={p.id}
                    point={p}
                    index={i}
                    points={included}
                    photos={photos}
                    edit={edit}
                    remove={() =>
                      setDeleteTarget({
                        type: "point",
                        id: p.id,
                        name: p.number
                          ? `WP${p.number}`
                          : p.name || `Punto ${i + 1}`,
                      })
                    }
                  />
                ))}
              </tbody>
            </table>
          )}
          <p className="help">
            Edita directamente en la tabla. No hace falta validar los puntos. El
            OCR puede omitir o confundir dígitos; los puntos sin número se
            exportan como «Punto 1», «Punto 2»…
          </p>
        </section>
        {showPhotos && (
          <section className="photos" aria-label="Fotos guardadas">
            <div className="section-title">
              <h2>Fotos guardadas</h2>
              <small>{photos.length}</small>
            </div>
            {!photos.length ? (
              <p>No hay fotos en este archivo.</p>
            ) : (
              photos.map((photo) => (
                <article className="photo-row" key={photo.id}>
                  <div>
                    <strong>{photo.name}</strong>
                    <small
                      className={photo.state === "error" ? "inline-error" : ""}
                    >
                      {photo.state === "analyzing"
                        ? progress[photo.id] || "Analizando…"
                        : photo.state === "pending"
                          ? "En cola"
                          : photo.state === "error"
                            ? photo.error || "No se pudo analizar"
                            : `Analizada · ${points.filter((p) => p.evidence.some((e) => e.photoId === photo.id)).length} puntos asociados`}
                    </small>
                    {photo.state === "analyzed" &&
                      photo.warnings.length > 0 && (
                        <details>
                          <summary>Detalles del OCR</summary>
                          {photo.warnings.map((w, i) => (
                            <p key={i}>{w}</p>
                          ))}
                        </details>
                      )}
                  </div>
                  <div className="photo-actions">
                    <button
                      onClick={() =>
                        download(
                          photo.blob,
                          `${safeName(photo.name.replace(/\.[^.]+$/, ""))}.${photo.blob.type === "image/png" ? "png" : "jpg"}`,
                        )
                      }
                    >
                      Guardar foto
                    </button>
                    <button
                      disabled={
                        photo.state === "pending" || photo.state === "analyzing"
                      }
                      onClick={() =>
                        void attempt(async () => {
                          await db.photos.update(photo.id, {
                            state: "pending",
                            error: undefined,
                          });
                          void queue.current!.kick();
                        })
                      }
                    >
                      {photo.state === "error"
                        ? "Reintentar"
                        : "Analizar otra vez"}
                    </button>
                    <button
                      className="delete"
                      onClick={() =>
                        setDeleteTarget({
                          type: "photo",
                          id: photo.id,
                          name: photo.name,
                        })
                      }
                    >
                      Eliminar foto
                    </button>
                  </div>
                </article>
              ))
            )}
          </section>
        )}
        <footer>
          <button
            disabled={offlineBusy || queued.length > 0}
            onClick={() => void attempt(prepareOffline)}
          >
            {offlineBusy ? "Preparando OCR…" : "Preparar OCR sin conexión"}
          </button>
          <p>
            El OCR local es gratuito. Fotos y archivos se guardan en este
            navegador. Exporta el GPX para conservar una copia fuera de la app.
          </p>
        </footer>
      </main>
      {deleteTarget && (
        <div className="modal-backdrop">
          <section
            role="dialog"
            aria-modal="true"
            aria-label="Confirmar eliminación"
            className="modal"
          >
            <h2>
              Eliminar{" "}
              {deleteTarget.type === "project"
                ? "archivo"
                : deleteTarget.type === "photo"
                  ? "foto"
                  : "punto"}
            </h2>
            <p>
              ¿Eliminar «{deleteTarget.name}»?{" "}
              {deleteTarget.type === "project"
                ? "Se eliminarán también sus puntos y fotos."
                : deleteTarget.type === "photo"
                  ? "Los puntos ya detectados se conservarán."
                  : ""}
            </p>
            <div className="dialog-actions">
              <button autoFocus onClick={() => setDeleteTarget(undefined)}>
                Cancelar
              </button>
              <button className="danger" onClick={() => void attempt(remove)}>
                Eliminar
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
function PointRow({
  point: p,
  index,
  points,
  photos,
  edit,
  remove,
}: {
  point: Draft;
  index: number;
  points: Draft[];
  photos: Photo[];
  edit: (p: Draft, patch: Partial<Draft>) => void;
  remove: () => void;
}) {
  const [values, setValues] = useState({
    number: p.number?.toString() || "",
    name: p.name || "",
    lat: p.latitudeText,
    lon: p.longitudeText,
  });
  // El estado de la fila evita que las notificaciones de IndexedDB muevan el cursor.
  function change(field: keyof typeof values, value: string) {
    if (field === "number") {
      const name = /^(?:WP\s*)?[1-9]\d{0,4}$/i.test(values.name)
        ? ""
        : values.name;
      setValues((v) => ({ ...v, number: value, name }));
      edit(p, { number: value === "" ? null : Number(value), name });
    } else {
      setValues((v) => ({ ...v, [field]: value }));
      edit(
        p,
        field === "lat"
          ? { latitudeText: value }
          : field === "lon"
            ? { longitudeText: value }
            : { name: value },
      );
    }
  }
  const errors = problems(p, points);
  const photo = photos.find((x) => p.evidence.some((e) => e.photoId === x.id));
  return (
    <tr className={p.excluded ? "excluded" : errors.length ? "invalid" : ""}>
      <td data-label="Punto">
        <div className="point-identity">
          <span className="row-index">{index + 1}</span>
          <input
            aria-label={`Número del punto ${index + 1}`}
            type="number"
            min="1"
            max="99999"
            placeholder="Nº WP"
            value={values.number}
            onChange={(e) => change("number", e.target.value)}
          />
        </div>
        {values.name && (
          <input
            aria-label={`Nombre del punto ${index + 1}`}
            value={values.name}
            onChange={(e) => change("name", e.target.value)}
          />
        )}
      </td>
      <td data-label="Latitud">
        <input
          aria-label={`Latitud del punto ${index + 1}`}
          className="coordinate"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="30°42.987'N"
          value={values.lat}
          onChange={(e) => change("lat", e.target.value)}
        />
      </td>
      <td data-label="Longitud">
        <input
          aria-label={`Longitud del punto ${index + 1}`}
          className="coordinate"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="4°21.292'W"
          value={values.lon}
          onChange={(e) => change("lon", e.target.value)}
        />
      </td>
      <td data-label="Detalle" className="point-detail">
        <small>
          {photo?.name || (p.source === "camera" ? "OCR" : "Manual / GPX")}
        </small>
        {errors.length > 0 && (
          <small className="inline-error">{errors.join(". ")}</small>
        )}
        {p.issues.length > 0 && (
          <details>
            <summary>Lectura OCR</summary>
            <p>{p.evidence.map((e) => e.rawText).join(" · ")}</p>
            <p>
              {p.issues
                .filter((s) => !s.startsWith("OCR local: asigna"))
                .join(" ")}
            </p>
          </details>
        )}
        {p.excluded && (
          <button onClick={() => edit(p, { excluded: false })}>
            Incluir en GPX
          </button>
        )}
      </td>
      <td className="row-actions">
        <button
          className="delete"
          aria-label={`Eliminar punto ${index + 1}`}
          onClick={remove}
        >
          Eliminar
        </button>
      </td>
    </tr>
  );
}
if (document.getElementById("root"))
  createRoot(document.getElementById("root")!).render(<App />);
