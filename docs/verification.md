# Verificación local

17 de diciembre de 2026.

| Comprobación | Resultado |
|---|---|
| TypeScript estricto (`tsc --noEmit`) | Superada |
| Compilación Vite de producción | Superada |
| Formulario React | Superada; guarda sin receptor, incrementa WP, conserva grados y enfoca la siguiente entrada |
| Recorrido manual en Opera contra receptor Node | Superado; WP35 guardado, avance a WP36 y estado «Recibido en receptor» |
| Dominio y exportación GPX | Superada; ejemplo del brief, límites, XML y revisiones |
| Persistencia de IndexedDB y outbox | Superada con fake-indexeddb, incluyendo reapertura y validación fallida |
| Transporte contra servidor HTTP real en loopback | Superada; 80 puntos incrementales, ACK perdido, reenvío, revisión antigua y reinicio |
| Autenticación / contrato / CORS / conflictos | Superada en simulador |
| Compilación Android / lint | Superada en GitHub Actions: assembleDebug y lintDebug; APK generado y descargado |
| Instalación APK en Android | Pendiente; dispositivo no conectado |
| Safari real / DMD2 / TwoNav | Pendiente; requiere hardware y aplicaciones |

Las pruebas Node demuestran el comportamiento del receptor simulado, no el del runtime Android. No se han inventado resultados de campo. No se incluye OCR, cámara, rutas, tracks ni acceso privado a otras aplicaciones.

13 pruebas automatizadas superadas localmente. La primera ejecución de Actions detectó un lockfile anterior a la creación del workspace del mock; se regeneró antes de repetir CI.

## Evidencia de entrega

[Ejecución de GitHub Actions](https://github.com/uo289792/RallyWP/actions/runs/50101496288) sobre el commit `0c12520`: trabajo web superado (13 pruebas y build), y Android con `BUILD SUCCESSFUL`, incluyendo `assembleDebug` y `lintDebug`. [Artefacto APK debug](https://github.com/uo289792/RallyWP/actions/runs/50101496288/artifacts/17140290691), accesible con la sesión del propietario del repositorio privado.

El APK incluye la web compilada y se ha comprobado la integridad del ZIP de descarga y del APK. Compilar no demuestra instalación, servicio en segundo plano ni importación en DMD2/TwoNav: esas filas permanecen pendientes.

SHA-256 del APK entregado: `9293a30ea028c9f4b9de74bdc14f7fb2b00443181e981258ce02da05d38d79e1`.
