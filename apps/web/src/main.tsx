import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { decimal, displayDdm, type Ddm, type Waypoint } from '@rallywp/domain';
import { toGpx } from '@rallywp/gpx';
import { db, type Stage } from './db';
import { flush, type Connection } from './transport';
import './styles.css';

const defaultStage = { id: 'etapa-1', name: 'Etapa 1' };
function download(content: string, name: string, type = 'application/gpx+xml') {
 const url = URL.createObjectURL(new Blob([content], { type })); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function App() {
 const [stages, setStages] = useState<Stage[]>([defaultStage]); const [stageId, setStageId] = useState(defaultStage.id);
 const [stageName, setStageName] = useState(''); const [number, setNumber] = useState(1);
 const [lat, setLat] = useState<Ddm>({ degrees: 30, minutes: '', hemisphere: 'N' });
 const [lon, setLon] = useState<Ddm>({ degrees: 4, minutes: '', hemisphere: 'W' });
 const [points, setPoints] = useState<Waypoint[]>([]); const [receipts, setReceipts] = useState(new Set<string>()); const [pending, setPending] = useState(0);
 const [notice, setNotice] = useState('Listo para introducir puntos'); const [saving, setSaving] = useState(false); const [editId, setEditId] = useState<string>();
 const [connection, setConnection] = useState<Connection>({ url: location.port === '5173' ? 'http://localhost:8787' : location.origin, token: '' });
 const [online, setOnline] = useState(navigator.onLine); const latitudeInput = useRef<HTMLInputElement>(null); const longitudeInput = useRef<HTMLInputElement>(null);
 const connectionRef = useRef(connection); connectionRef.current = connection; const busy = useRef(false);
 const stageRef = useRef(stageId); stageRef.current = stageId;
 async function refresh() { const all = await db.points.where('stageId').equals(stageRef.current).sortBy('number'); setPoints(all); setPending(await db.outbox.count()); setReceipts(new Set((await db.receipts.toArray()).map(r => r.messageId))); }
 useEffect(() => {
   let live = true;
   const run = async () => { if (busy.current) return; busy.current = true; try { await flush(db, connectionRef.current, s => { if (live) setNotice(s); }); if (live) await refresh(); } catch(e) { if(live) setNotice(String(e)); } finally { busy.current = false; } };
   db.stages.put(defaultStage).then(() => db.stages.toArray()).then(s => { if(live) setStages(s); }).catch(e => setNotice(`Almacenamiento no disponible: ${e}`));
   const timer = setInterval(run, 1000); const onOnline = () => { setOnline(navigator.onLine); void run(); };
   window.addEventListener('online', onOnline); window.addEventListener('offline', onOnline); void refresh();
   return () => { live = false; clearInterval(timer); window.removeEventListener('online', onOnline); window.removeEventListener('offline', onOnline); };
 }, []);
 useEffect(() => { setEditId(undefined); setLat(v => ({...v,minutes:''})); setLon(v => ({...v,minutes:''})); db.points.where('stageId').equals(stageId).sortBy('number').then(p => { if(stageRef.current === stageId) { setPoints(p); setNumber((p.at(-1)?.number ?? 0)+1); } }); }, [stageId]);
 let preview = ''; try { decimal(lat, 'lat'); decimal(lon, 'lon'); preview = `${displayDdm(lat)}  /  ${displayDdm(lon)}`; } catch { /* incomplete entry */ }
 async function save(e: React.FormEvent) {
   e.preventDefault(); if(saving) return; setSaving(true);
   try {
     decimal(lat, 'lat'); decimal(lon, 'lon');
     const existing = points.find(p => p.number === number);
     if(existing && !window.confirm(`WP${number} ya existe. ¿Guardar una nueva revisión?`)) return;
     const expected = (points.at(-1)?.number ?? 0)+1;
     if(!existing && points.length && number !== expected && !window.confirm(`Se esperaba WP${expected}. ¿Continuar con WP${number}?`)) return;
     await db.save(stageId, number, lat, lon); await refresh(); setNumber(number+1); setLat({...lat,minutes:''}); setLon({...lon,minutes:''}); setEditId(undefined); setNotice(`WP${number} guardado · pendiente de envío`); latitudeInput.current?.focus();
   } catch(e) { setNotice(e instanceof Error ? e.message : 'No se pudo guardar'); } finally { setSaving(false); }
 }
 function edit(p: Waypoint) { setNumber(p.number); setLat(p.originalCoordinates.lat); setLon(p.originalCoordinates.lon); setEditId(p.id); latitudeInput.current?.focus(); }
 async function share(p?: Waypoint) {
   const selected = p ? [p] : points; const content = toGpx(selected); const name = p ? `${p.name}.gpx` : `${stageId}.gpx`;
   const file = new File([content],name,{type:'application/gpx+xml'});
   try { if(navigator.canShare?.({files:[file]})) await navigator.share({files:[file],title:'RallyWP'}); else download(content,name); } catch(e) { if((e as Error).name !== 'AbortError') setNotice('No se pudo compartir; usa Exportar GPX'); }
 }
 function coordinate(axis: 'lat'|'lon', value: Ddm, setter: (v:Ddm)=>void) {
  return <fieldset><legend>{axis === 'lat' ? 'Latitud' : 'Longitud'} <span>{axis === 'lat' ? '01' : '02'}</span></legend><div className="coordinate">
   <label className="degrees"><span>Grados</span><input aria-label={`Grados ${axis === 'lat' ? 'latitud' : 'longitud'}`} type="number" min="0" max={axis==='lat'?90:180} value={value.degrees} onChange={e=>setter({...value,degrees:Number(e.target.value)})}/><b>°</b></label>
   <label className="minutes"><span>Minutos · 5 dígitos</span><input ref={axis==='lat'?latitudeInput:longitudeInput} aria-label={`Minutos ${axis === 'lat' ? 'latitud' : 'longitud'}`} inputMode="numeric" pattern="[0-9]{5}" maxLength={5} placeholder="00000" value={value.minutes} onChange={e=>{ const minutes=e.target.value.replace(/\D/g,'').slice(0,5); setter({...value,minutes}); if(axis==='lat'&&minutes.length===5) longitudeInput.current?.focus(); }}/></label>
   <label className="hemisphere"><span>Hemisferio</span><select aria-label={`Hemisferio ${axis === 'lat' ? 'latitud' : 'longitud'}`} value={value.hemisphere} onChange={e=>setter({...value,hemisphere:e.target.value as Ddm['hemisphere']})}>{(axis==='lat'?['N','S']:['W','E']).map(h=><option key={h}>{h}</option>)}</select></label>
  </div></fieldset>;
 }
 return <><header><a className="brand" href="#">R<span>↗</span> <b>RallyWP</b></a><div className="header-right"><span className="pill"><i/> LOCAL FIRST</span><span className="desktop">Roadbook → Waypoints</span></div></header>
 <main><div className="intro"><div><div className="eyebrow">TU ROADBOOK. PUNTO A PUNTO.</div><h1>Introduce una vez.<br/><em>Continúa al instante.</em></h1><p>Del papel al piloto, sin esperar al último waypoint.</p></div><div className="stage"><label htmlFor="stage">ETAPA ACTIVA</label><select id="stage" value={stageId} onChange={e=>setStageId(e.target.value)}>{stages.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select><small>{points.length} puntos guardados en esta etapa</small></div></div>
 <div className="workspace"><section className="entry card"><div className="card-top"><span className="eyebrow">{editId?'EDITAR WAYPOINT':'SIGUIENTE WAYPOINT'}</span><span className="tag">DDM · WGS84</span></div><form onSubmit={save}><label className="wp-title">WP<input aria-label="Número de waypoint" type="number" min="1" max="99999" required value={number} onChange={e=>setNumber(Number(e.target.value))}/></label>
 {coordinate('lat',lat,setLat)}{coordinate('lon',lon,setLon)}<div className="preview"><span>VISTA PREVIA</span><strong>{preview || 'Introduce los cinco dígitos de cada coordenada'}</strong></div><button className="primary save" disabled={!preview || saving}>{saving?'Guardando…':editId?'Guardar revisión y enviar':'Guardar y enviar'} <span>↗</span></button><p className="hint">Guardado local inmediato. El envío continúa en segundo plano.</p></form></section>
 <aside><section className="card receiver"><div className="card-top"><h2>Enlace al piloto</h2><span className="tag">HTTP LOCAL</span></div><div className="connection-state"><i className={pending?'amber':''}/><div><strong>{pending ? `${pending} envíos pendientes` : 'Cola al día'}</strong><small>{online?'Red disponible en el dispositivo':'Dispositivo sin red'} · confirma el receptor</small></div></div><label>Dirección del receptor<input aria-label="Dirección del receptor" placeholder="http://192.168.1.50:8787" value={connection.url} onChange={e=>setConnection({...connection,url:e.target.value})}/></label><label>Token de sesión<input aria-label="Token de sesión" type="password" autoComplete="off" placeholder="El que muestra el receptor" value={connection.token} onChange={e=>setConnection({...connection,token:e.target.value})}/></label><p className="status" role="status">{notice}</p><div className="receiver-note">Recibido en Android ≠ importado en DMD2.<br/>La importación se comprueba en el navegador.</div></section><section className="tip"><span>↳</span><div><strong>Diez dígitos. Una confirmación.</strong><p>Conservamos grados y hemisferios. Escribe <b>42987</b> para obtener <b>42.987′</b>.</p></div></section></aside></div>
 <section className="card history"><div className="card-top"><div><div className="eyebrow">REGISTRO DE ETAPA</div><h2>Tus waypoints <span className="count">{points.length.toString().padStart(2,'0')}</span></h2></div><div className="actions"><button disabled={!points.length} onClick={()=>download(toGpx(points),`${stageId}.gpx`)}>↓ Exportar GPX</button><button disabled={!points.length} onClick={()=>void share()}>Compartir</button></div></div>{points.length?<div className="table-wrap"><table><thead><tr><th>Punto</th><th>Coordenadas originales</th><th>Revisión</th><th>Estado de envío</th><th>Acciones</th></tr></thead><tbody>{points.map(p=><tr key={p.id}><td><b>{p.name}</b></td><td className="mono">{displayDdm(p.originalCoordinates.lat)}<br/>{displayDdm(p.originalCoordinates.lon)}</td><td>r{p.revision}</td><td><span className={`badge ${receipts.has(`${p.id}:r${p.revision}`)?'received':''}`}>{receipts.has(`${p.id}:r${p.revision}`)?'Recibido en receptor':'Guardado · pendiente'}</span></td><td><button onClick={()=>edit(p)}>Editar</button> <button onClick={()=>void share(p)}>GPX</button></td></tr>)}</tbody></table></div>:<div className="empty"><span>＋</span><strong>El primer punto marca el comienzo.</strong><p>Introduce las coordenadas del roadbook. Los puntos aparecerán aquí.</p></div>}</section>
 <details className="manage"><summary>Gestionar etapas y copia de seguridad</summary><div className="actions"><input aria-label="Nombre nueva etapa" value={stageName} onChange={e=>setStageName(e.target.value)} placeholder="Nombre de la nueva etapa"/><button onClick={async()=>{if(!stageName.trim())return;const s={id:`etapa-${Date.now()}`,name:stageName.trim()};await db.stages.add(s);setStages(await db.stages.toArray());setStageId(s.id);setStageName('');}}>Crear etapa</button><button onClick={async()=>download(JSON.stringify({version:1,stages:await db.stages.toArray(),points:await db.points.toArray(),outbox:await db.outbox.toArray(),receipts:await db.receipts.toArray()},null,2),'rallywp-backup.json','application/json')}>Descargar copia JSON</button></div><p>El navegador conserva los datos en IndexedDB. Exporta una copia antes de borrar sus datos. El token solo permanece en memoria.</p></details>
 <footer><span>RallyWP <b>/</b> Prototipo de campo 0.1</span><span>Sin rutas. Sin tracks. Solo tus puntos.</span></footer></main></>;
}
const rootElement = document.getElementById('root');
if (rootElement) createRoot(rootElement).render(<App/>);
