import Dexie, { type Table } from "dexie";
import { newId, reconcile, type Draft } from "@rallywp/domain";
export interface Project {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}
export interface Photo {
  id: string;
  projectId?: string;
  name: string;
  blob: Blob;
  createdAt: string;
  state: "pending" | "analyzing" | "analyzed" | "error";
  warnings: string[];
  engine?: "local" | "openai";
  error?: string;
  retryWhenReady?: boolean;
}
export class RallyDb extends Dexie {
  points!: Table<Draft, string>;
  photos!: Table<Photo, string>;
  settings!: Table<{ key: string; value: string }, string>;
  projects!: Table<Project, string>;
  constructor(name = "rallywp-scanner-v2") {
    super(name);
    this.version(1).stores({
      points: "id",
      photos: "id,createdAt,state",
      settings: "key",
    });
    this.version(2)
      .stores({
        points: "id,projectId",
        photos: "id,projectId,createdAt,state",
        settings: "key",
        projects: "id,updatedAt",
      })
      .upgrade(async (tx) => {
        const id = newId(),
          now = new Date().toISOString();
        const title = await tx.table("settings").get("title");
        await tx.table("projects").add({
          id,
          name: title?.value || "Mis waypoints",
          createdAt: now,
          updatedAt: now,
        });
        await tx.table("points").toCollection().modify({ projectId: id });
        await tx.table("photos").toCollection().modify({ projectId: id });
        await tx.table("settings").put({ key: "activeProject", value: id });
      });
  }
  async createProject(name = "Sin título") {
    const now = new Date().toISOString();
    const p = {
      id: newId(),
      name: name.trim() || "Sin título",
      createdAt: now,
      updatedAt: now,
    };
    await this.projects.add(p);
    return p;
  }
  async deleteProject(id: string) {
    await this.transaction(
      "rw",
      this.projects,
      this.photos,
      this.points,
      async () => {
        await this.projects.delete(id);
        await this.photos.where("projectId").equals(id).delete();
        await this.points.where("projectId").equals(id).delete();
      },
    );
  }
  async deletePhoto(id: string) {
    await this.transaction("rw", this.photos, this.points, async () => {
      await this.photos.delete(id);
      await this.points.toCollection().modify((p) => {
        p.evidence = p.evidence.filter((e) => e.photoId !== id);
      });
    });
  }
  async importPoints(incoming: Draft[], projectId?: string) {
    return this.transaction("rw", this.points, this.projects, async () => {
      if (projectId && !(await this.projects.get(projectId)))
        throw new Error("El archivo ya no existe.");
      const existing = projectId
        ? await this.points.where("projectId").equals(projectId).toArray()
        : await this.points.toArray();
      const start = Math.max(-1, ...existing.map((p, i) => p.order ?? i)) + 1;
      const result = reconcile(
        existing,
        incoming.map((p, index) => ({
          ...p,
          order: start + index,
          ...(projectId ? { projectId } : {}),
        })),
      );
      await this.points.bulkPut(result.points);
      return result;
    });
  }
  async storeAnalysis(photoId: string, incoming: Draft[], warnings: string[]) {
    return this.transaction(
      "rw",
      this.points,
      this.photos,
      this.projects,
      async () => {
        const photo = await this.photos.get(photoId);
        if (!photo) throw new Error("No se encuentra la foto original.");
        if (photo.projectId && !(await this.projects.get(photo.projectId)))
          throw new Error("El archivo ya no existe.");
        const existing = photo.projectId
          ? await this.points
              .where("projectId")
              .equals(photo.projectId)
              .toArray()
          : await this.points.toArray();
        const start = Math.max(-1, ...existing.map((p, i) => p.order ?? i)) + 1;
        const result = reconcile(
          existing,
          incoming.map((p, index) => ({
            ...p,
            order: start + index,
            projectId: photo.projectId,
          })),
        );
        await this.points.bulkPut(result.points);
        await this.photos.update(photoId, {
          state: "analyzed",
          warnings,
          error: undefined,
        });
        return result;
      },
    );
  }
  async edit(
    id: string,
    patch: Partial<
      Pick<
        Draft,
        "number" | "name" | "latitudeText" | "longitudeText" | "excluded"
      >
    >,
  ) {
    await this.points.update(id, {
      ...patch,
      verified: false,
      updatedAt: new Date().toISOString(),
    });
  }
}
export const db = new RallyDb();
