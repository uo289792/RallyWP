import { mkdir, writeFile } from 'node:fs/promises';
import { createWaypoint } from '@rallywp/domain';
import { toGpx } from '@rallywp/gpx';
import { messageFor } from '@rallywp/protocol';
const points = [['42987','21292'],['42993','19506'],['43535','17836']].map(([a,b],i)=>createWaypoint('etapa-1',35+i,{degrees:30,minutes:a,hemisphere:'N'},{degrees:4,minutes:b,hemisphere:'W'}));
for(const p of points){p.createdAt=p.updatedAt='2026-12-17T12:00:00.000Z';}
await mkdir('fixtures',{recursive:true});
await writeFile('fixtures/wp35-37.json',JSON.stringify(points.map(messageFor),null,2)+'\n');
await writeFile('fixtures/wp35-37.gpx',toGpx(points));
await writeFile('fixtures/wp35.gpx',toGpx([points[0]]));
