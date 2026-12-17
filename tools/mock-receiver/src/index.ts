import { createReceiver } from './server';
const port=Number(process.env.PORT ?? 8787);
const receiver=await createReceiver({ dataDir:process.env.DATA_DIR??'.data', token:process.env.RALLYWP_TOKEN, webRoot:'apps/web/dist', allowedOrigins:(process.env.ALLOWED_ORIGINS??'http://localhost:5173,http://127.0.0.1:5173').split(','), dropAckOnce:process.env.DROP_ACK_ONCE==='1' });
receiver.server.listen(port,'0.0.0.0',()=>{console.log(`RallyWP MOCK · http://localhost:${port}\nToken de sesión: ${receiver.token}\nSimulador Node; no confirma importación en DMD2.\nPara iPad, abre http://IP_DEL_PC:${port} en la misma red.`);});
