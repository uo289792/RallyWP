import 'fake-indexeddb/auto';
import { it,expect } from 'vitest';
import { mkdtemp,rm } from 'node:fs/promises';import { tmpdir } from 'node:os';import { join } from 'node:path';
import { RallyDb } from '../apps/web/src/db';
import { flush } from '../apps/web/src/transport';
import { createReceiver } from '../tools/mock-receiver/src/server';
import { createWaypoint } from '@rallywp/domain';import { messageFor } from '@rallywp/protocol';
const lat={degrees:30,minutes:'42987',hemisphere:'N' as const};const lon={degrees:4,minutes:'21292',hemisphere:'W' as const};
it('persiste waypoint y outbox juntos y recupera tras cerrar',async()=>{const name=`db-${Date.now()}`;let db=new RallyDb(name);try{await db.save('s',35,lat,lon);db.close();db=new RallyDb(name);expect(await db.points.count()).toBe(1);expect(await db.outbox.count()).toBe(1);await expect(db.save('s',36,{...lat,minutes:'60000'},lon)).rejects.toThrow();expect(await db.points.count()).toBe(1);expect(await db.outbox.count()).toBe(1);}finally{await db.delete();}});
it('no pierde datos con ACK perdido, reenvío, revisión antigua y reinicio del receptor',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'rallywp-'));const token='test-token-long-enough';const db=new RallyDb(`sync-${Date.now()}`);
 let receiver=await createReceiver({dataDir:dir,token,dropAckOnce:true});
 async function listen(){await new Promise<void>(r=>receiver.server.listen(0,'127.0.0.1',r));const address=receiver.server.address() as {port:number};return `http://127.0.0.1:${address.port}`;}
 async function close(){await new Promise<void>((r,j)=>receiver.server.close(e=>e?j(e):r()));}
 try{
  let url=await listen();const p=await db.save('s',35,lat,lon);await flush(db,{url,token},()=>{});expect(await db.outbox.count()).toBe(1);expect(receiver.points).toHaveLength(1);
  await db.outbox.toCollection().modify({nextAttempt:0});await flush(db,{url,token},()=>{});expect(await db.outbox.count()).toBe(0);expect(await db.receipts.count()).toBe(1);expect(receiver.points).toHaveLength(1);
  await db.save('s',35,{...lat,minutes:'42993'},lon);await flush(db,{url,token},()=>{});expect(receiver.points[0].revision).toBe(2);
  const res=await fetch(`${url}/api/v1/waypoints`,{method:'POST',headers:{Authorization:`Bearer ${token}`},body:JSON.stringify(messageFor(p))});expect(res.status).toBe(200);expect(receiver.points[0].revision).toBe(2);
  await close();receiver=await createReceiver({dataDir:dir,token});url=await listen();expect(receiver.points).toHaveLength(1);expect(receiver.points[0].revision).toBe(2);
  const unauthorized=await fetch(`${url}/api/v1/status`);expect(unauthorized.status).toBe(401);
  const gpx=await fetch(`${url}/api/v1/gpx?stageId=s`,{headers:{Authorization:`Bearer ${token}`}});expect(await gpx.text()).toContain('<name>WP35</name>');
 }finally{await close();await db.delete();await rm(dir,{recursive:true,force:true});}
});
it('recibe 80 puntos incrementales y rechaza versiones, duplicados y orígenes ajenos',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'rallywp-'));const token='test-token-long-enough';const r=await createReceiver({dataDir:dir,token});await new Promise<void>(resolve=>r.server.listen(0,'127.0.0.1',resolve));const url=`http://127.0.0.1:${(r.server.address() as {port:number}).port}`;
 const send=(m:unknown,origin?:string)=>fetch(`${url}/api/v1/waypoints`,{method:'POST',headers:{Authorization:`Bearer ${token}`,...(origin?{Origin:origin}:{})},body:JSON.stringify(m)});
 try{for(let n=1;n<=80;n++){expect((await send(messageFor(createWaypoint('s',n,lat,lon)))).status).toBe(200);expect(r.points.length).toBe(n);}
  const m=messageFor(createWaypoint('s',1,lat,lon));expect((await send({...m,protocolVersion:2})).status).toBe(400);expect((await send(m,'http://evil.test')).status).toBe(403);
  m.waypoint.id='different-id';expect((await send(m)).status).toBe(409);
 }finally{await new Promise<void>(resolve=>r.server.close(()=>resolve()));await rm(dir,{recursive:true,force:true});}
});
