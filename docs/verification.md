# Verificación local

17 de diciembre de 2026.

| Comprobación | Resultado |
|---|---|
| TypeScript estricto (`tsc --noEmit`) | Superada |
| Compilación Vite de producción | Superada |
| Dominio y exportación GPX | Superada; ejemplo del brief, límites, XML y revisiones |
| Persistencia de IndexedDB y outbox | Superada con fake-indexeddb, incluyendo reapertura y validación fallida |
| Transporte contra servidor HTTP real en loopback | Superada; 80 puntos incrementales, ACK perdido, reenvío, revisión antigua y reinicio |
| Autenticación / contrato / CORS / conflictos | Superada en simulador |
| Compilación Android / lint | Pendiente de SDK/JDK o ejecución de GitHub Actions |
| Instalación APK en Android | Pendiente; dispositivo no conectado |
| Safari real / DMD2 / TwoNav | Pendiente; requiere hardware y aplicaciones |

Las pruebas Node demuestran el comportamiento del receptor simulado, no el del runtime Android. No se han inventado resultados de campo. No se incluye OCR, cámara, rutas, tracks ni acceso privado a otras aplicaciones.
