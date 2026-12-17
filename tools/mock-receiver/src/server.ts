import http from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile, mkdir, rename, writeFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { messageSchema } from '@rallywp/protocol';
import { waypointSchema, type Waypoint } from '@rallywp/domain';
import { toGpx } from '@rallywp/gpx';
export interface ReceiverOptions { dataDir: string; token?: string; webRoot?: string; allowedOrigins?: string[]; dropAckOnce?: boolean; }
export async function createReceiver(options: ReceiverOptions) {
 const token = options.token ?? randomBytes(24).toString('hex');
 if(token.length < 16) throw new Error('El token debe tener al menos 16 caracteres');
 await mkdir(options.dataDir,{recursive:true}); const file = resolve(options.dataDir,'waypoints.json');
 let points: Waypoint[] = [];
 try { const data:unknown = JSON.parse(await readFile(file,'utf8')); if(!Array.isArray(data))throw new Error('Datos inválidos'); points=data.map(p=>waypointSchema.parse(p)); } catch(e) { if((e as NodeJS.ErrnoException).code !== 'ENOENT')throw e; }
 let serial = Promise.resolve(); let dropped = false;
 const server = http.createServer(async(req,res)=>{
  const origin=req.headers.origin;
  const sameOrigin = origin === `http://${req.headers.host}`;
  if(origin && !sameOrigin && !options.allowedOrigins?.includes(origin)) {res.writeHead(403).end();return;}
  if(origin){res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');}
  res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');res.setHeader('Access-Control-Allow-Headers','Content-Type,Authorization');
  if(req.method==='OPTIONS'){res.writeHead(204).end();return;}
  const url = new URL(req.url ?? '/', 'http://localhost');
  const json=(status:number,value:unknown)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value));};
  try {
   if(url.pathname.startsWith('/api/')) {
    const supplied=Buffer.from(req.headers.authorization ?? '');const expected=Buffer.from(`Bearer ${token}`);
    if(supplied.length!==expected.length || !timingSafeEqual(supplied,expected)){json(401,{error:'Token incorrecto'});return;}
    if(req.method==='GET' && url.pathname==='/api/v1/status'){json(200,{protocolVersion:1,receiver:'mock',count:points.length,integration:'unverified'});return;}
    if(req.method==='GET' && url.pathname==='/api/v1/gpx') {
     const stageId=url.searchParams.get('stageId');if(!stageId){json(400,{error:'stageId obligatorio'});return;}
     res.writeHead(200,{'Content-Type':'application/gpx+xml'});res.end(toGpx(points.filter(p=>p.stageId===stageId)));return;
    }
    if(req.method!=='POST' || url.pathname!=='/api/v1/waypoints'){json(404,{error:'No encontrado'});return;}
    let body=''; for await(const chunk of req){body+=chunk.toString();if(Buffer.byteLength(body)>65536){json(413,{error:'Mensaje demasiado grande'});return;}}
    const parsed=messageSchema.safeParse(JSON.parse(body));if(!parsed.success){json(400,{error:'Mensaje inválido'});return;}const message=parsed.data; const p=message.waypoint;
    let stored: Waypoint=p;
    let conflict=false;
    const work=serial.then(async()=>{
     const old=points.find(w=>w.stageId===p.stageId && w.id===p.id);
     if(points.some(w=>w.stageId===p.stageId && w.number===p.number && w.id!==p.id)){conflict=true;return;}
     if(old && old.revision===p.revision && JSON.stringify(old)!==JSON.stringify(p)){conflict=true;return;}
     if(old && old.revision>=p.revision){stored=old;return;}
     const next=[...points.filter(w=>!(w.stageId===p.stageId && w.id===p.id)),p];
     await writeFile(`${file}.tmp`,JSON.stringify(next,null,2));await rename(`${file}.tmp`,file);points=next;
    }); serial=work.catch(()=>{}); await work;
    if(conflict){json(409,{error:'Revisión o número en conflicto'});return;}
    if(options.dropAckOnce && !dropped){dropped=true;req.socket.destroy();return;}
    json(200,{protocolVersion:1,type:'ACK',messageId:message.messageId,id:p.id,stageId:p.stageId,revision:stored.revision,status:'persisted'});return;
   }
   if(req.method!=='GET' || !options.webRoot){json(404,{error:'Compila la web con npm run build'});return;}
   const root=resolve(options.webRoot);const path=resolve(root,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));
   if(!path.startsWith(root+sep)){json(403,{error:'Ruta no válida'});return;}
   let data:Buffer;try{data=await readFile(path);}catch{json(404,{error:'Archivo no encontrado'});return;}
   const mime:Record<string,string>={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json'};
   res.writeHead(200,{'Content-Type':mime[extname(path)]??'application/octet-stream','Cache-Control':'no-cache'});res.end(data);
  } catch(e) { json(e instanceof SyntaxError?400:500,{error:e instanceof SyntaxError?'JSON inválido':'No se pudo persistir el punto'}); }
 });
 server.requestTimeout=10000;
 return {server,token,get points(){return points;}};
}
