# RallyWP

[Abrir la aplicación](https://uo289792.github.io/RallyWP/)

Aplicación para iPhone, iPad y ordenador: fotografías de coordenadas, entrada manual, archivos guardados e importación/exportación GPX. El GPX contiene solo waypoints: no dibuja líneas ni crea rutas o tracks.

## Uso

1. Crea un archivo o ábrelo con un toque en las pestañas visibles de **Mis archivos**. No hay un menú intermedio. El nombre, los puntos y las fotos se guardan automáticamente en este navegador; también tienes **Guardar**.
2. Usa **Hacer foto** o **Subir fotos**. Cada foto se guarda y entra automáticamente en la cola de OCR. Puedes seguir tomando fotos, editar puntos o cambiar de archivo mientras se analiza.
3. Edita las fichas de puntos: cada coordenada tiene tres campos (**grados, minutos y decimales de minuto**) y un selector **Norte/Sur** o **Este/Oeste**. No son grados/minutos/segundos. La coordenada completa aparece debajo, sin recortes; no hay que teclear símbolos. En móvil vertical las coordenadas aparecen una debajo de otra; en horizontal se colocan en columnas. **Añadir punto** usa los mismos campos. Los nombres de las fotos no aparecen en los puntos y los botones usan un tema neutro.
4. **Exportar GPX** descarga el archivo y **Compartir** abre el selector del sistema si admite archivos. No hay validación manual obligatoria. Solo bloquean la exportación las coordenadas inválidas y los números WP repetidos. Los puntos sin número se llaman «Punto 1», «Punto 2»… sin inventar una numeración WP.
5. **Importar GPX** crea un archivo nuevo con sus waypoints y nombres. No mezcla ni sobrescribe el archivo abierto. Las rutas y tracks no se convierten en puntos.

Los archivos se abren desde sus pestañas y **Eliminar archivo** actúa sobre el archivo abierto. Eliminar un archivo elimina sus fotos y puntos. Desde **Fotos** puedes guardar una imagen en Archivos, reanalizarla o eliminarla. Eliminar una foto conserva los puntos ya detectados. También puedes eliminar puntos individuales. No hay exportación ni recuperación JSON.

Las fotos no se muestran en la interfaz ni hay controles de ampliación. Los detalles del OCR muestran el texto leído. El reconocimiento puede equivocarse u omitir bloques: compara las coordenadas con el roadbook cuando lo necesites. La confianza del motor no es una garantía de corrección.

## OCR gratuito y sin conexión

El modo predeterminado usa Tesseract.js con datos locales. No necesita clave API ni envía fotos a proveedores. Antes del primer análisis prepara y verifica automáticamente los archivos del motor, igual que el botón **Preparar OCR sin conexión**. El botón permite descargarlo antes de salir; no selecciona otro modelo ni mejora por sí mismo la lectura.

El reconocimiento combina una lectura de página completa, enderezado, ampliación, zonas solapadas y varias versiones de contraste. Prioriza recuperar texto legible aunque tarde más. No sustituye caracteres dudosos ni completa dígitos.

Para roadbooks como el ejemplo, busca el círculo del waypoint junto a cada bloque de coordenadas, lee dos recortes de su interior y compara sus lecturas del número. Debe haber lecturas suficientes coincidentes de recortes distintos y ninguna lectura fuerte contradictoria. La posición, el contorno y la asociación deben ser inequívocos. Los números de nota de otra columna, kilómetros y rumbos no se usan como sustitutos. No se completa la secuencia: sin círculo o sin una lectura suficiente, el campo queda vacío. Un número detectado sigue siendo editable. Otros diseños de roadbook pueden necesitar entrada manual.

Al reanalizar una foto, un número detectado puede completar un único punto existente que tuviera ese campo vacío. Un número manual diferente se conserva: no se sobrescribe automáticamente.

Las fotos se procesan una a una para limitar el uso de memoria, mientras la carga de nuevas fotos continúa. Los errores se guardan junto a su foto y no bloquean la siguiente. La cola persiste: si cierras la app durante un análisis, se vuelve a intentar al abrirla. Mantén la aplicación abierta para terminar: iOS puede suspenderla en segundo plano.

Las coordenadas idénticas de un escaneo se asocian a un único punto existente del mismo archivo. Si hay varias coincidencias posibles o un mismo número tiene coordenadas diferentes, se conservan las versiones para editarlas. Un análisis parcial no borra puntos anteriores. Los resultados tardíos de una foto o archivo eliminado se descartan.

Fotos y archivos se guardan en IndexedDB, sin sincronización entre dispositivos. La actualización migra los datos de la versión anterior a un archivo. Borrar datos del navegador elimina este almacenamiento. Exporta el GPX y guarda las fotos que quieras conservar fuera de la aplicación. La app solicita almacenamiento persistente, pero iOS puede limpiar cachés. Evita el modo privado.

## iPhone/iPad y publicación

Abre la URL HTTPS en Safari. Usa **Compartir → Añadir a pantalla de inicio** y prepara el OCR con conexión antes de salir. La primera descarga necesita internet; el reconocimiento posterior es local.

GitHub Pages publica solo `apps/web/dist`. El workflow **Publicar web en GitHub Pages** se ejecuta al subir cambios a main y también admite **Run workflow** manual. En Settings → Pages debe estar seleccionada la fuente **GitHub Actions**. La web y el repositorio son públicos; las fotos guardadas en los dispositivos no forman parte del despliegue. Los archivos OCR se sirven desde la propia web, sin CDN.

## Desarrollo en Windows

Requiere Node.js 22 o superior:

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run build
npm.cmd start
```

Abre `http://localhost:8788`. Se incluye `Start-RallyWP.ps1`. Para desarrollar, ejecuta `npm.cmd run dev`: Vite sirve en 5173 y envía `/api` a 8788. HTTPS o localhost son necesarios para cámara, Service Worker y preparación offline. En el móvil, localhost significa el propio móvil.

## OpenAI opcional

GitHub Pages usa únicamente el modo gratuito. El servidor opcional conserva el adaptador OpenAI de dos lecturas. Para usarlo localmente, copia `.env.example` a `.env`, configura `OPENAI_API_KEY` en el servidor y reinicia. Si la API está disponible y autenticada, aparece **OpenAI · de pago por foto**. El modo inicial siempre es local. No pongas la clave en variables `VITE_`, GitHub ni en el navegador.

El servicio opcional se factura aparte de ChatGPT. Las pruebas usan respuestas simuladas, sin llamadas de pago. Para desplegar el servidor se incluye Dockerfile: requiere `NODE_ENV=production`, `HOST=0.0.0.0`, `PUBLIC_ORIGIN=https://tu-dominio` y `APP_PASSWORD`. Las restricciones de autenticación de la API siguen vigentes; el alojamiento estático no incluye ese servicio.

## Verificación

`npm.cmd test` comprueba importación/exportación GPX, coordenadas, deduplicación, aislamiento entre archivos, migración, eliminación y cola de OCR, además del adaptador remoto. Consulta [verificación](docs/verification.md) para resultados y límites. La imagen de prueba aportada por el usuario permanece local y no se sube a GitHub.

La primera versión de intercambio con Android se conserva en `v0.1-local-receiver`.
