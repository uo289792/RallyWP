# Verificación de la interfaz con archivos

18 de diciembre de 2026. La versión actual elimina JSON, ampliación de fotos y validación obligatoria. Añade archivos persistentes, importación GPX, tabla editable y cola automática de OCR.

57 pruebas: coordenadas y límites, exportación sin revisión manual, GPX solo con wpt, nombres y namespaces GPX, XML inválido y entidades rechazadas, deduplicación, conflictos, archivos independientes, migración de datos anteriores, eliminación de archivos/fotos y descarte de resultados tardíos. La prueba de cola incorpora una foto mientras otra está procesándose, continúa tras un error y comprueba el archivo de destino de cada resultado. La prueba de interfaz crea y edita puntos sin validarlos y cambia de archivo sin perderlos. Las nuevas pruebas del número comprueban anillos frente a rectángulos y discos rellenos, asociación espacial, rechazo de números de nota de otra columna, lecturas débiles/contradictorias, ambigüedad y reescaneo sin sobrescribir números manuales. Los campos divididos comprueban hemisferios y conservación de precisión al convertir un GPX decimal.

## OCR y límites

Se mantiene Tesseract.js 6 con preparación automática del mismo motor offline. Ahora se incluyen una pasada de página completa y versiones adicionales de normalización de contraste. No se asignan números de waypoint a partir de números de nota. Ninguna confianza indicada por el motor equivale a garantía de precisión.

Para el número se buscan contornos circulares cerca y por encima de las coordenadas, con contraste interior y exterior para rechazar discos y fondos oscuros. Se leen dos recortes del interior con dos segmentaciones cada uno. Deben coincidir lecturas suficientes de recortes distintos y no haber una lectura fuerte contradictoria. La asociación con el bloque debe ser única; no se completan números ausentes por secuencia. Esto está orientado al formato de roadbook aportado, no a cualquier diseño posible.

La referencia humana en `fixtures/roadbook-28.expected.json` contiene cinco pares: WP35/36/37 y dos bloques sin número de WP visible. La imagen se conserva solo localmente. El ensayo Node/Sharp de la versión anterior recuperó 5/5 pares exactos; el navegador anterior recuperó 4/5. Es una sola foto usada para ajustar el procesamiento, no un conjunto independiente. El ensayo Node no mide la precisión del nuevo procesamiento Canvas.

En la prueba del nuevo navegador se subió la misma foto dos veces mientras el primer análisis continuaba y se cambió de archivo. Ambas lecturas recuperaron los **5/5 pares exactos**, sin pares adicionales incorrectos, y los resultados quedaron en el archivo de origen. Se exportó un GPX sin validación manual y se importó como archivo nuevo. En anchos emulados de 390 y 844 px no hubo desbordamiento horizontal. Es una comprobación sobre la misma foto de ajuste, no una garantía de precisión.

Con el nuevo detector de números, el navegador ha recuperado **WP35, WP36 y WP37**, asociados a sus coordenadas correctas. Los dos bloques sin círculo siguen sin número; las notas 136–140 no se asignaron como WP. El reanálisis completó el número antes vacío conservando cinco puntos en total. La interfaz con fichas, pestañas visibles y coordenadas en tres bloques se comprobó a 390, 844 y 1200 px, sin desbordamiento horizontal. Sigue pendiente Safari en dispositivos físicos y fotos independientes.

La cola conserva fotos y estados, vuelve a intentar los análisis interrumpidos al abrir la app y permite reintentar los fallidos. Los Web Locks, cuando están disponibles, evitan ejecutar dos colas a la vez en pestañas del mismo origen. No se garantiza ejecución con la aplicación cerrada o suspendida por iOS.

Pendiente: cámara real, memoria y tiempo en iPhone/iPad físicos; más fotos independientes con distintas tipografías, perspectiva, anotaciones, sombras y desenfoque. No se hicieron llamadas de pago al proveedor opcional.
