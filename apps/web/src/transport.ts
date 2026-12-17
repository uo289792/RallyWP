import { retryDelay, verifyAck } from '@rallywp/protocol';
import type { RallyDb } from './db';
export interface Connection { url: string; token: string; }
export async function flush(db: RallyDb, connection: Connection, report: (s: string) => void) {
  if (!connection.url || !connection.token) return;
  const url = new URL(connection.url);
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Usa HTTP o HTTPS');
  const queue = await db.outbox.orderBy('nextAttempt').toArray();
  for (const item of queue) {
    if (item.nextAttempt > Date.now()) continue;
    try {
      const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 5000);
      let response: Response;
      try { response = await fetch(new URL('/api/v1/waypoints', url), { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${connection.token}` }, body: JSON.stringify(item.message), signal: controller.signal }); }
      finally { clearTimeout(timer); }
      if (!response.ok) throw new Error(`Receptor: HTTP ${response.status}`);
      verifyAck(await response.json(), item.message);
      await db.transaction('rw', db.outbox, db.receipts, async () => { await db.receipts.put({ messageId: item.messageId, receivedAt: new Date().toISOString() }); await db.outbox.delete(item.messageId); });
      report('Recibido y guardado en el receptor');
    } catch (e) {
      await db.outbox.update(item.messageId, { attempts: item.attempts + 1, nextAttempt: Date.now() + retryDelay(item.attempts) });
      report(`Pendiente · ${e instanceof Error ? e.message : 'Sin conexión'}`);
      break;
    }
  }
}
