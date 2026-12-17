import { describe,it,expect } from 'vitest';
import { createWaypoint,decimal } from '@rallywp/domain';
import { toGpx } from '@rallywp/gpx';
import { messageFor,verifyAck } from '@rallywp/protocol';
export const lat={degrees:30,minutes:'42987',hemisphere:'N' as const};export const lon={degrees:4,minutes:'21292',hemisphere:'W' as const};
describe('DDM y GPX',()=>{
 it('convierte el ejemplo del roadbook sin perder precisión',()=>{expect(decimal(lat,'lat')).toBeCloseTo(30.71645,10);expect(decimal(lon,'lon')).toBeCloseTo(-4.3548666667,10);});
 it.each([{degrees:90,minutes:'00001',hemisphere:'N' as const},{degrees:30,minutes:'60000',hemisphere:'N' as const},{degrees:30,minutes:'1234',hemisphere:'N' as const},{degrees:-1,minutes:'00000',hemisphere:'N' as const}])('rechaza límites inválidos %j',c=>{expect(()=>decimal(c,'lat')).toThrow();});
 it('valida polos, antimeridiano y hemisferios',()=>{expect(decimal({degrees:90,minutes:'00000',hemisphere:'S'},'lat')).toBe(-90);expect(decimal({degrees:180,minutes:'00000',hemisphere:'W'},'lon')).toBe(-180);expect(()=>decimal(lat,'lon')).toThrow();});
 it('mantiene identidad y aumenta revisión',()=>{const p=createWaypoint('s',35,lat,lon);const updated=createWaypoint('s',35,{...lat,minutes:'42993'},lon,p);expect(updated.id).toBe(p.id);expect(updated.revision).toBe(2);expect(updated.createdAt).toBe(p.createdAt);});
 it('solo exporta waypoints y escapa XML',()=>{const p=createWaypoint('s',35,lat,lon);p.name='WP<&';const gpx=toGpx([p]);expect(gpx).toContain('<name>WP&lt;&amp;</name>');expect(gpx).toContain('lon="-4.3548666667"');expect(gpx).not.toMatch(/<trk|<rte/);});
 it('rechaza ACK de otro punto o revisión',()=>{const m=messageFor(createWaypoint('s',35,lat,lon));expect(()=>verifyAck({protocolVersion:1,type:'ACK',messageId:m.messageId,id:'other',stageId:'s',revision:1,status:'persisted'},m)).toThrow();});
});
