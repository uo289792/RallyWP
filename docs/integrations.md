# Integraciones: evidencia y límites

Consulta de documentación oficial: 17 de diciembre de 2026. La documentación describe posibilidades; no sustituye una prueba con las versiones instaladas en los dispositivos.

## DMD2

[Opening Files & Locations from Other Apps](https://docs.dmdnavigation.com/dmdnext/open-with/null) documenta compartir o «Abrir con» y escoger DMD. [GPX Tracks, Routes & Waypoints](https://docs.dmdnavigation.com/dmdnext/map-gpx/) describe la importación desde almacenamiento del dispositivo.

Implementación: Android genera GPX 1.1 exclusivamente con `wpt`, crea URI de FileProvider con permiso temporal y ofrece el selector del sistema mediante ACTION_SEND. No fija nombres de paquete, URI privadas ni una API de importación silenciosa. El operador selecciona DMD2. Quedan por probar MIME, apertura individual y acumulada, duplicados, revisiones y visibilidad del mapa con DMD2 en primer plano.

No se ha encontrado ni validado en esta revisión una API para aplicar cada upsert de forma silenciosa sobre un mapa activo. La sincronización del HUB documentada por DMD requiere su infraestructura y no es el transporte local sin Internet de RallyWP.

## TwoNav en iPad

[Primeros pasos](https://support.twonav.com/hc/en-us/articles/360021450940-First-steps-with-TwoNav-App) y el [manual oficial de la app 5.1](https://manual.twonav.com/manual/twonav_51_en/pdf_app_twonav/manual_app_twonav_51_en.pdf) son referencias para las funciones de archivos. El manual 5.1 no garantiza el comportamiento de la versión actual instalada.

Implementación: adaptador web mediante Web Share API para GPX si el navegador puede compartir archivos; en otro caso descarga para apertura desde Archivos. En HTTP local Safari puede no ofrecer Web Share por requisitos de contexto seguro. No se promete recarga automática, importación incremental ni conservación de identidad al importar GPX consecutivos. Probar primero un punto y después el acumulado, registrar duplicados y comportamiento multitarea.

## Red e iPad

La web empaquetada se sirve desde el mismo Android y puerto que la API. Evita CORS y contenido mixto en ese recorrido. No requiere Internet una vez instaladas las herramientas y aplicaciones. No se distribuye una PWA: el acceso inicial y la recarga necesitan el servidor local disponible. Persistencia IndexedDB y ejecución en segundo plano dependen de Safari y del sistema operativo.

El límite de seis horas del servicio dataSync y su callback de parada están descritos por [Android Developers](https://developer.android.com/about/versions/15/behavior-changes-15). Se aplica a este prototipo al ejecutar en Android 15 o posterior con target 35; debe medirse durante la prueba larga.
