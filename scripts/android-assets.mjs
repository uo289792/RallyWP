import { cp, mkdir } from 'node:fs/promises';
await mkdir('apps/android-receiver/app/src/main/assets/web',{recursive:true});
await cp('apps/web/dist','apps/android-receiver/app/src/main/assets/web',{recursive:true});
console.log('Web compilada copiada al receptor Android');
