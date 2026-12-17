import Dexie, { type Table } from "dexie";
import { reconcile, type Draft } from "@rallywp/domain";
export interface Photo {
  id: string;
  name: string;
  blob: Blob;
  createdAt: string;
  state: "pending" | "analyzed";
  warnings: string[];
}
export class RallyDb extends Dexie {
  points!: Table<Draft, string>;
  photos!: Table<Photo, string>;
  settings!: Table<{ key: string; value: string }, string>;
  constructor(name = "rallywp-scanner-v2") {
    super(name);
    this.version(1).stores({
      points: "id",
      photos: "id,createdAt,state",
      settings: "key",
    });
  }
  async importPoints(incoming: Draft[]) {
    return this.transaction("rw", this.points, async () => {
      const result = reconcile(await this.points.toArray(), incoming);
      await this.points.bulkPut(result.points);
      return result;
    });
  }
  async storeAnalysis(photoId: string, incoming: Draft[], warnings: string[]) {
    return this.transaction("rw", this.points, this.photos, async () => {
      if (!(await this.photos.get(photoId)))
        throw new Error("No se encuentra la foto original.");
      const result = reconcile(await this.points.toArray(), incoming);
      await this.points.bulkPut(result.points);
      await this.photos.update(photoId, { state: "analyzed", warnings });
      return result;
    });
  }
  async edit(
    id: string,
    patch: Partial<
      Pick<Draft, "number" | "latitudeText" | "longitudeText" | "excluded">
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
