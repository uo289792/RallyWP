# RallyWP

Aplicación web para fotografiar coordenadas de un roadbook, introducir puntos manualmente, revisarlos y exportar GPX. Interfaz sencilla para iPhone, iPad y ordenador. Solo waypoints: no genera líneas, rutas ni tracks y no envía puntos a dispositivos.

## Reconocimiento gratuito

El modo predeterminado es **OCR local con Tesseract.js**, sin clave API ni coste por foto. Las imágenes se procesan en el dispositivo y no se envían a ningún proveedor. El motor y los datos de reconocimiento se sirven desde la propia aplicación, sin CDN.

1. Pulsa **Hacer foto** o **Elegir fotos**.
2. Recorta si hay demasiado texto o los dígitos son pequeños.
3. Pulsa **Analizar**. La aplicación intenta enderezar, ampliar y leer varias zonas.
4. Asigna los números de waypoint que no se hayan leído. El OCR local no adivina números rodeados ni utiliza números de nota como sustitutos.
5. Compara los dígitos y hemisferios con la foto ampliada. Corrige o excluye lo que sea necesario.
6. Marca cada punto como revisado. El GPX se habilita cuando todos los puntos incluidos son válidos y están revisados.
7. Descarga o comparte el GPX con el selector del sistema. Si compartir archivos no está disponible, utiliza la descarga y Archivos.

El OCR puede equivocarse y omitir bloques, incluso si varias lecturas coinciden. No es una certificación de coordenadas. Las fotos inclinadas, borrosas, con letra pequeña, tachaduras o sombras necesitan recorte, revisión o entrada manual. La confianza del motor es una señal de revisión, no una probabilidad de corrección.

## Mezclar puntos manuales y escaneados

- Mismo número y coordenadas: conserva un solo punto y añade evidencia de la foto.
- Mismo número con otras coordenadas: conserva ambas versiones, señala el conflicto y bloquea la exportación hasta resolverlo. No sobrescribe el punto manual.
- OCR sin número pero coordenadas idénticas a un único punto existente: mantiene ese punto y solicita confirmar la asociación.
- Coordenadas iguales con varios números: no decide automáticamente a cuál corresponde.
- Un escaneo parcial no borra los puntos anteriores. Corregir un punto anula su estado revisado.

## Uso sin Internet

Abre la aplicación con conexión y pulsa **Preparar OCR para usar sin conexión**. Se descargan el motor y sus datos al navegador y se comprueban tamaño y SHA-256 antes de confirmar la preparación. Mantén la aplicación instalada o su caché. El Service Worker requiere HTTPS o localhost. Sin haber preparado el OCR, el primer reconocimiento necesita conexión para descargar sus archivos, aunque no utiliza una API de pago.

Las fotos, los puntos y las revisiones se conservan en IndexedDB de ese navegador. Los resultados y el estado de su foto se guardan en una única transacción. No se sincronizan entre dispositivos. Usa **Descargar copia de seguridad** y **Recuperar copia JSON** para conservar fotos y puntos; la recuperación añade los datos y solicita revisarlos de nuevo. Descarga una copia antes de borrar los datos del navegador. Se solicita almacenamiento persistente, pero la gestión de almacenamiento de iOS puede eliminar cachés; el modo privado no es apropiado para conservar una etapa. Las actualizaciones esperan a que pulses **Guardar y actualizar**.

## Arrancar en Windows

Requiere **Node.js 22 o superior**. Desde PowerShell en esta carpeta:

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run build
npm.cmd start
```

Abre **http://localhost:8788**. También se incluye `Start-RallyWP.ps1` para comprobar requisitos, compilar y arrancar. La versión anterior con receptor Android está conservada en la etiqueta Git `v0.1-local-receiver`; no forma parte del flujo actual.

Para desarrollo: `npm.cmd run dev` en otra consola; Vite sirve en 5173 y envía `/api` al servidor 8788. No hace falta configurar OpenAI para usar el OCR local.

## OpenAI opcional, de pago

El servidor conserva un adaptador opcional con dos lecturas independientes y comparación. No está activado por defecto. El modo local sigue siendo la selección inicial incluso al configurar una clave.

1. Crea una clave en [OpenAI API keys](https://platform.openai.com/api-keys).
2. Copia `.env.example` a `.env` y completa `OPENAI_API_KEY` **solo en el servidor**.
3. Reinicia `npm.cmd start`.
4. Aparecerá la opción **OpenAI · de pago**. Solo se llama al proveedor al seleccionarla y pulsar Analizar.

Nunca uses variables `VITE_` para la clave. `.env` no se versiona ni se incluye en Docker. El modelo puede cambiarse con `OPENAI_MODEL` y, opcionalmente, `OPENAI_VERIFY_MODEL`. El ejemplo utiliza un modelo con visión y salidas estructuradas documentadas; hay que verificar su disponibilidad y coste en la cuenta. Las dos lecturas son independientes como solicitudes, pero pueden cometer el mismo error. No eliminan la revisión humana.

La API se factura aparte de ChatGPT. No se han ejecutado llamadas de pago durante el desarrollo. Referencias: [visión](https://developers.openai.com/api/docs/guides/images-vision), [salidas estructuradas](https://developers.openai.com/api/docs/guides/structured-outputs), [facturación y primeros pasos](https://developers.openai.com/api/docs/quickstart).

## Usar en iPhone/iPad y desplegar

### GitHub Pages

Está preparado el workflow manual **Publicar web en GitHub Pages**. GitHub Free requiere un repositorio público; mantener el repositorio privado requiere un plan compatible. No se cambia la visibilidad automáticamente.

Cuando Pages esté disponible, selecciona **Settings → Pages → Source: GitHub Actions**, y ejecuta **Actions → Publicar web en GitHub Pages → Run workflow**. El workflow valida y publica solo `apps/web/dist`, con OCR local; no publica el servidor opcional ni configura OpenAI. La dirección prevista para este repositorio es `https://uo289792.github.io/RallyWP/`, pero no está operativa hasta completar la publicación. Las rutas relativas del motor, manifiesto y Service Worker admiten la subcarpeta `/RallyWP/`.

La web de Pages es pública aunque el repositorio de origen sea privado. Las fotos y los puntos introducidos en la aplicación se quedan en el navegador; no se incluyen en el despliegue. En Safari, abre la URL publicada, usa **Compartir → Añadir a pantalla de inicio** y pulsa **Preparar OCR para usar sin conexión** antes de salir.

Publica la web en un origen **HTTPS** para cámara, compartir archivos, instalación y caché offline. El modo gratuito puede alojarse como sitio estático: el resultado de `apps/web/dist` contiene los archivos web y el motor OCR; no necesita servidor de IA. `localhost` en el teléfono se refiere al propio teléfono, no al ordenador.

Para el servidor opcional, se incluye Dockerfile. Configura secretos en el alojamiento, no en GitHub ni en el navegador:

```text
NODE_ENV=production
HOST=0.0.0.0
PORT=8788
PUBLIC_ORIGIN=https://tu-dominio
APP_PASSWORD=una-contraseña-larga
OPENAI_API_KEY=solo-si-quieres-el-modo-de-pago
```

El servidor rechaza producción sin HTTPS y contraseña. Usa cookies HttpOnly, SameSite, límite de análisis, dos peticiones simultáneas como máximo, validación de imagen y `store:false` al llamar a OpenAI. La cuota local evita uso accidental, no sustituye los controles de gasto de la cuenta del proveedor.

## Pruebas y precisión

`npm.cmd test` prueba coordenadas, GPX, OCR estructurado, comparación de lecturas, duplicados, conflictos, persistencia, revisión y protección de la API. Las pruebas del adaptador OpenAI usan respuestas simuladas: no miden precisión de visión.

La foto aportada contiene tres WP numerados (35, 36, 37) y dos bloques sin número de WP visible. Las notas 136–140 no deben usarse como números de waypoint. La transcripción humana de referencia está en `fixtures/roadbook-28.expected.json`; la foto permanece local y no se sube a GitHub.

Evaluación real del motor gratuito con la foto local:

```powershell
node --import tsx scripts/evaluate-local.mjs RUTA_DE_LA_FOTO.jpg
```

El informe se guarda en `.local/ocr-evaluation.json`. Ese ensayo usa Node/Sharp para preparar la imagen; el navegador usa Canvas y puede dar otro resultado. Consulta [verificación](docs/verification.md). Las pruebas en iPhone/iPad físicos y la precisión del modo OpenAI siguen pendientes.
