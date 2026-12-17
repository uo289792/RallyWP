# Verificación · versión web 0.2

17 de diciembre de 2026. La versión anterior con intercambio entre dispositivos se conserva en `v0.1-local-receiver`.

39 pruebas superadas: coordenadas y límites, GPX solo con wpt, revisión obligatoria, cambios que anulan la revisión, duplicados, conflictos sin sobrescritura, mezcla manual/OCR, persistencia, recuperación JSON, transacciones atómicas, comparación de lecturas, OCR que no inventa dígitos, API protegida y errores del proveedor opcional. Compilación TypeScript estricta y Vite superadas.

## Foto real aportada

La referencia humana contiene cinco pares de coordenadas: tres asociados a WP35/36/37 y dos sin número de WP visible. Los números de nota 136–140 no son waypoints.

El ensayo real de Tesseract.js 6 en Node, con recorte, enderezado, ampliación y varias zonas de lectura, recuperó **5 de 5 pares exactos**, con cero pares adicionales en esta imagen. Se compararon grados, minutos y hemisferios contra `fixtures/roadbook-28.expected.json`. Los números de WP no se asignaron automáticamente.

Es un ensayo sobre una sola foto utilizada para ajustar el procesamiento, no una evaluación independiente ni una garantía de precisión. El navegador usa Canvas y puede producir resultados diferentes de Node/Sharp. El detalle se guarda localmente en `.local/ocr-evaluation.json`. La imagen del usuario no se publica.

## Navegador y desconexión

En el navegador de escritorio, sobre la misma foto, Canvas/Tesseract recuperó **4 de 5 pares exactos**, sin pares adicionales incorrectos: faltó el bloque sin número de WP de la nota 139. Se mantiene la revisión de todos los bloques; el resultado de Node no representa la precisión del navegador.

Se preparó el motor con validación de tamaño y SHA-256. Después se apagó el servidor local, se recargó la aplicación y se analizaron fotos usando el motor almacenado. Las fotos y los puntos persistieron; el análisis funcionó y se completó el flujo de revisión de WP35/36/37 y descarga GPX. No se desconectó la red del sistema: se hizo inaccesible el origen local. En anchos emulados de 390 y 820 px no hubo desbordamiento horizontal.

## Pendiente

- Prueba con cámara y Safari en iPhone/iPad físicos.
- Más fotos no usadas para ajustar el procesamiento: sombras, recortes, distintas tipografías, blur y anotaciones.
- Comparación con el modo OpenAI, si se configura y autoriza su uso. No se hicieron llamadas de pago: las pruebas de ese adaptador usan respuestas simuladas.
- Medición de memoria y tiempo del OCR en los dispositivos de campo.

Todos los borradores, también los que coinciden entre lecturas, requieren revisión explícita. El exportador bloquea los puntos sin revisar, inválidos o con número repetido. Una omisión completa puede no detectarse: el operador debe comparar todos los bloques de la foto con la lista.
