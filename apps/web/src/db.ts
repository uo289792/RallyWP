import Dexie, { type Table } from 'dexie';
import { createWaypoint, type Ddm, type Waypoint } from '@rallywp/domain';
import { messageFor, type Message } from '@rallywp/protocol';
export interface Outbox { messageId: string; message: Message; attempts: number; nextAttempt: number; }
export interface Stage { id: string; name: string; }
export class RallyDb extends Dexie {
  points!: Table<Waypoint, string>; outbox!: Table<Outbox, string>; stages!: Table<Stage, string>; receipts!: Table<{ messageId: string; receivedAt: string }, string>;
  constructor(name = 'rallywp-v1') { super(name); this.version(1).stores({ points: 'id, stageId, [stageId+number]', outbox: 'messageId, nextAttempt', stages: 'id', receipts: 'messageId' }); }
  async save(stageId: string, number: number, lat: Ddm, lon: Ddm) {
    return this.transaction('rw', this.points, this.outbox, async () => {
      const previous = await this.points.where('[stageId+number]').equals([stageId, number]).first();
      const p = createWaypoint(stageId, number, lat, lon, previous);
      await this.points.put(p); const message = messageFor(p);
      await this.outbox.put({ messageId: message.messageId, message, attempts: 0, nextAttempt: 0 });
      return p;
    });
  }
}
export const db = new RallyDb();
