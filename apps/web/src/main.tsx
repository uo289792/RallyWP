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
import { ScanQueue, type ScanOutcome } from "./scan-queue";
import { CoordinateFields } from "./coordinate-fields";
import { ensureLocalReady } from "./offline";
import { startAutomaticUpdates } from "./automatic-updates";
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
  type: "project" | "point";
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
  const [lastScan, setLastScan] = useState<ScanOutcome>();
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget>();
  const [engine, setEngine] = useState<"local" | "openai">("local");
  const [remoteAvailable, setRemoteAvailable] = useState(false);
  const [offline, setOffline] = useState(!navigator.onLine);
  const [localState, setLocalState] = useState<
    "preparing" | "ready" | "unavailable"
  >("preparing");
  const [preparationProgress, setPreparationProgress] = useState("");
  const [updatePending, setUpdatePending] = useState(false);
  const [tasks, setTasks] = useState(0);
  const busy = useRef(true);
  const writes = useRef(Promise.resolve());
  const pendingWrites = useRef<Array<() => Promise<unknown>>>([]);
  const queue = useRef<ScanQueue>();
  if (!queue.current)
    queue.current = new ScanQueue(
      undefined,
      (id, text) => setProgress((p) => ({ ...p, [id]: text })),
      setLastScan,
    );

  const failedPhotos = allPhotos.filter(
    (p) => p.projectId === active && p.state === "error",
  );
  const points = allPoints
    .filter((p) => p.projectId === active)
    .sort(pointOrder);
  const included = points.filter((p) => !p.excluded);
  const invalid = included.filter((p) => problems(p, included).length);
  const queued = allPhotos.filter(
    (p) => p.state === "pending" || p.state === "analyzing",
  );
  const currentPhoto = allPhotos.find((p) => p.state === "analyzing");
  busy.current =
    !ready ||
    saving > 0 ||
    pendingWrites.current.length > 0 ||
    uploads > 0 ||
    queued.length > 0 ||
    tasks > 0 ||
    localState === "preparing" ||
    !!deleteTarget;

  function persist(action: () => Promise<unknown>) {
    pendingWrites.current.push(action);
    setSaving((n) => n + 1);
    writes.current = writes.current
      .then(async () => {
        while (pendingWrites.current.length) {
          await pendingWrites.current[0]();
          pendingWrites.current.shift();
        }
      })
      .then(
        () => {},
        (e) => setError(`No se pudo guardar: ${(e as Error).message}`),
      )
      .finally(() => setSaving((n) => n - 1));
    return writes.current;
  }
  async function attempt(action: () => Promise<void>) {
    setError("");
    setTasks((n) => n + 1);
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setTasks((n) => n - 1);
    }
  }
  function selectProject(p: Project) {
    setActive(p.id);
    setTitle(p.name);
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
    return () => {
      disposed = true;
      subscription.unsubscribe();
      window.removeEventListener("online", network);
      window.removeEventListener("offline", network);
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    let disposed = false,
      retry: ReturnType<typeof setTimeout> | undefined;
    const prepare = async () => {
      setLocalState("preparing");
      try {
        await ensureLocalReady((text) => {
          if (!disposed) setPreparationProgress(text);
        });
        if (disposed) return;
        setLocalState("ready");
        await db.photos
          .where("state")
          .equals("error")
          .filter((p) => !!p.retryWhenReady)
          .modify({
            state: "pending",
            retryWhenReady: false,
            error: undefined,
          });
        void queue.current!.kick();
      } catch {
        if (!disposed) {
          setLocalState("unavailable");
          retry = setTimeout(() => void prepare(), 60000);
        }
      }
    };
    const online = () => {
      clearTimeout(retry);
      void prepare();
    };
    window.addEventListener("online", online);
    void prepare();
    return () => {
      disposed = true;
      clearTimeout(retry);
      window.removeEventListener("online", online);
    };
  }, [ready]);
  useEffect(() => {
    if (!import.meta.env.PROD) return;
    return startAutomaticUpdates({
      busy: () => busy.current,
      flush: () => writes.current,
      pending: setUpdatePending,
    });
  }, []);
  async function retryFailed() {
    await db.photos
      .where("projectId")
      .equals(active)
      .filter((p) => p.state === "error")
      .modify({ state: "pending", error: undefined, retryWhenReady: false });
    void queue.current!.kick();
  }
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
    if (pendingWrites.current.length) await persist(async () => {});
    if (pendingWrites.current.length)
      throw new Error(
        "Quedan cambios sin guardar. Comprueba el espacio disponible y vuelve a guardar.",
      );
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
    if (pendingWrites.current.length)
      throw new Error("Guarda los cambios pendientes antes de exportar.");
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
  return (
    <>
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            R
          </span>
          <strong>RallyWP</strong>
        </div>
        <span className="connection">
          <span
            className={
              localState === "ready" ? "status-dot ready" : "status-dot"
            }
          />
          {localState === "ready"
            ? offline
              ? "Sin conexión · OCR listo"
              : "OCR local listo"
            : localState === "preparing"
              ? "Preparando OCR…"
              : "Preparación pendiente"}
        </span>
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
        {updatePending && (
          <div className="update-status" role="status">
            Nueva versión disponible. Se aplicará automáticamente cuando
            termines.
          </div>
        )}
        <section className="workspace" aria-label="Archivo abierto">
          <div className="file-switcher">
            <label className="file-picker">
              <span>Archivo actual</span>
              <select
                aria-label="Abrir archivo"
                value={active}
                disabled={!ready}
                onChange={(e) => {
                  const p = projects.find((p) => p.id === e.target.value);
                  if (p) selectProject(p);
                }}
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <button onClick={() => void attempt(newFile)} disabled={!ready}>
              Nuevo archivo
            </button>
            <button
              className="delete"
              onClick={() =>
                setDeleteTarget({ type: "project", id: active, name: title })
              }
              disabled={!ready}
            >
              Eliminar archivo
            </button>
          </div>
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
              title="Enviar el GPX o guardarlo con el menú del dispositivo"
              onClick={() => void attempt(() => exportFile(true))}
            >
              Compartir GPX
            </button>
          </div>
        </section>
        <section className="capture" aria-label="Añadir puntos">
          <div className="capture-actions">
            <label className="button">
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
            Añade fotos o introduce puntos a mano. El análisis empieza
            automáticamente.
          </p>
          {lastScan?.projectId === active && (
            <div className="scan-result" role="status">
              {lastScan.added} puntos añadidos · {lastScan.matched} ya
              existentes
              {lastScan.conflicts > 0
                ? ` · ${lastScan.conflicts} números en conflicto`
                : ""}
            </div>
          )}
          {localState === "preparing" && (
            <div className="preparation" role="status">
              <span className="spinner" />
              <div>
                <strong>Preparando el reconocimiento sin conexión</strong>
                <small>
                  {preparationProgress ||
                    "Descargando y comprobando el motor local…"}
                </small>
              </div>
            </div>
          )}
          {localState === "unavailable" && (
            <p className="inline-error">
              La preparación necesita conexión. Se reintentará automáticamente;
              puedes seguir introduciendo puntos a mano.
            </p>
          )}
          {failedPhotos.length > 0 && (
            <div className="scan-error" role="alert">
              <div>
                <strong>
                  {failedPhotos.length} análisis pendiente
                  {failedPhotos.length === 1 ? "" : "s"} de reintento
                </strong>
                <small>
                  {failedPhotos[0].error ||
                    "No se pudo completar el reconocimiento."}
                </small>
              </div>
              <button onClick={() => void attempt(retryFailed)}>
                Reintentar análisis
              </button>
            </div>
          )}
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
                    ? progress[currentPhoto.id] || "Analizando…"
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
            <span className="points-summary">
              {invalid.length > 0
                ? `${invalid.length} por corregir`
                : included.length > 0
                  ? "Listos para exportar"
                  : ""}
            </span>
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
            Introduce grados, minutos y decimales; elige el hemisferio en el
            selector. El OCR puede omitir o confundir dígitos; los puntos sin
            número se exportan como «Punto 1», «Punto 2»…
          </p>
        </section>
        <footer>
          <span className="footer-badge">Procesamiento local</span>
          <p>
            Archivos guardados en este navegador. Exporta el GPX para conservar
            una copia. Las actualizaciones se aplican automáticamente.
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
              Eliminar {deleteTarget.type === "project" ? "archivo" : "punto"}
            </h2>
            <p>
              ¿Eliminar «{deleteTarget.name}»?{" "}
              {deleteTarget.type === "project"
                ? "Se eliminarán también sus puntos y fotos."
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
  edit,
  remove,
}: {
  point: Draft;
  index: number;
  points: Draft[];
  edit: (p: Draft, patch: Partial<Draft>) => void;
  remove: () => void;
}) {
  const [values, setValues] = useState({
    number: p.number?.toString() || "",
    name: p.name || "",
    lat: p.latitudeText,
    lon: p.longitudeText,
  });
  useEffect(() => {
    if (
      document.activeElement?.getAttribute("aria-label") !==
      `Número del punto ${index + 1}`
    )
      setValues((v) => ({ ...v, number: p.number?.toString() || "" }));
  }, [p.number, index]);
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
  return (
    <tr className={p.excluded ? "excluded" : errors.length ? "invalid" : ""}>
      <td data-label="Punto">
        <div className="point-identity">
          <span className="row-order">Punto {index + 1}</span>
          <label className="waypoint-number">
            Número WP
            <input
              aria-label={`Número del punto ${index + 1}`}
              type="number"
              min="1"
              max="99999"
              placeholder="Nº WP"
              value={values.number}
              onChange={(e) => change("number", e.target.value)}
            />
          </label>
        </div>
        {values.name && (
          <input
            aria-label={`Nombre del punto ${index + 1}`}
            value={values.name}
            onChange={(e) => change("name", e.target.value)}
          />
        )}
        <div className="point-detail">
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
        </div>
      </td>
      <td data-label="Latitud">
        <CoordinateFields
          label={`Latitud del punto ${index + 1}`}
          axis="lat"
          value={values.lat}
          onChange={(value) => change("lat", value)}
        />
      </td>
      <td data-label="Longitud">
        <CoordinateFields
          label={`Longitud del punto ${index + 1}`}
          axis="lon"
          value={values.lon}
          onChange={(value) => change("lon", value)}
        />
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
