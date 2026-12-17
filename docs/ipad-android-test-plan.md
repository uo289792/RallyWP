# Prueba de campo · sábado 19 de diciembre de 2026

Preparación: iPad con Safari y TwoNav; Android con DMD2, mapas offline y APK debug de RallyWP; hotspot sin aislamiento; baterías cargadas; GPX de `fixtures/`. Los ejemplos del brief no son coordenadas elegidas para el lugar de prueba: prepara puntos cercanos y comprueba su ubicación antes de usarlos.

Anota modelos, versiones de Android/iPadOS, Safari, DMD2, TwoNav, commit, versión de APK, modo de red y restricciones de batería. Si no puedes ejecutar una prueba, marca **pendiente** o **bloqueada**, nunca superada.

| Caso | Esperado | Observado / evidencia | Estado |
|---|---|---|---|
| PC → Android: WP35, WP36, WP37 | Tres puntos persistidos y tres ACK; reiniciar conserva los tres | — | Pendiente |
| Safari → Android sin Internet | Cada punto llega al guardarlo, sin esperar al lote completo | — | Pendiente |
| Android con DMD2 en primer plano | Receptor sigue activo y persiste nuevos puntos | — | Pendiente |
| Compartir GPX individual con DMD2 | WP35 visible en mapa, coordenadas correctas | — | Pendiente |
| GPX acumulado en DMD2 | WP35-37 visibles; documentar duplicados y revisiones | — | Pendiente |
| TwoNav individual y acumulado | Apertura desde Compartir o Archivos; documentar duplicados | — | Pendiente |
| Cortar Wi-Fi durante diez entradas | Formulario responde y pendientes conservados | — | Pendiente |
| Reconectar tras pérdida de ACK | Reenvío automático, sin duplicados en receptor | — | Pendiente |
| Recargar Safari y reiniciar Android | Datos conservados; introducir token otra vez; pendientes recuperados | — | Pendiente |
| Corregir WP35 | Mismo ID, revisión +1; receptor no vuelve a revisión anterior | — | Pendiente |
| 80 waypoints | 80 identidades únicas, exportación completa | — | Pendiente |
| Diez entradas táctiles | Medir tiempo de cada entrada, errores y latencia de recepción | — | Pendiente |
| Vertical y horizontal | Sin controles tapados, texto legible, foco y teclado correctos | — | Pendiente |
| Cambiar entre Safari y TwoNav | Datos conservados y reanudación del envío al volver | — | Pendiente |
| Android en reposo / ahorro / timeout | Registrar cuándo continúa o se detiene; notificación veraz | — | Pendiente |

## Registro por prueba

```text
Caso:
Fecha y hora:
Commit / APK:
Dispositivos y versiones:
Esperado:
Observado:
Estado: pendiente / superada / fallida / bloqueada
Capturas y mediciones:
Limitaciones / siguiente paso:
```

El éxito de la integración exige ver los puntos correctos en el navegador final. La recepción HTTP por sí sola no demuestra integración en DMD2 o TwoNav.
