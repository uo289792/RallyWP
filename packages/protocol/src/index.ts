import { z } from 'zod';
import { waypointSchema, type Waypoint } from '@rallywp/domain';
export const messageSchema = z.object({ protocolVersion: z.literal(1), type: z.literal('WAYPOINT_UPSERT'), messageId: z.string().min(1).max(128), waypoint: waypointSchema });
export type Message = z.infer<typeof messageSchema>;
export const ackSchema = z.object({ protocolVersion: z.literal(1), type: z.literal('ACK'), messageId: z.string(), id: z.string(), stageId: z.string(), revision: z.number().int().min(1), status: z.literal('persisted') });
export function messageFor(waypoint: Waypoint): Message { return { protocolVersion: 1, type: 'WAYPOINT_UPSERT', messageId: `${waypoint.id}:r${waypoint.revision}`, waypoint }; }
export const retryDelay = (attempt: number) => Math.min(30000, 1000 * 2 ** Math.min(attempt, 5));
export function verifyAck(raw: unknown, message: Message) {
  const ack = ackSchema.parse(raw);
  if (ack.messageId !== message.messageId || ack.id !== message.waypoint.id || ack.stageId !== message.waypoint.stageId || ack.revision < message.waypoint.revision) throw new Error('ACK no corresponde al waypoint');
  return ack;
}
