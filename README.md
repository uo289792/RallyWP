# RallyWP

Introduce los waypoints del roadbook una sola vez y envíalos incrementalmente por Wi-Fi local. Prototipo para pruebas con iPad y Android: solo puntos independientes, sin rutas ni tracks.

## Qué está implementado

- Emisor React + TypeScript + Vite, entrada DDM de cinco dígitos por eje, revisión de coordenadas, etapas, edición y aviso de saltos/duplicados.
- IndexedDB con Dexie: waypoint y outbox en una transacción. La captura continúa aunque el receptor no responda.
- HTTP local versionado, token, ACK correlacionado, reintentos con backoff e idempotencia por etapa, ID y revisión.
- GPX 1.1 individual/acumulado y descarga de copia JSON. Compartir archivos cuando el navegador lo permite; descarga como alternativa.
- Receptor de pruebas Node/TS con persistencia en disco y simulación de pérdida de ACK.
- Proyecto Android Kotlin con Room, servidor HTTP, servicio en primer plano, web integrada y FileProvider para compartir GPX con aplicaciones externas.
- GitHub Actions para probar la web y compilar un APK debug descargable como artefacto privado.

**Estado real:** web y transporte simulado probados; compilación del APK y lint Android superados en GitHub Actions. La instalación en hardware y la importación real en DMD2/TwoNav siguen pendientes; consulta [el registro](docs/verification.md). No se afirma importación silenciosa ni actualización automática del mapa. Un ACK solo significa recepción persistida.

## Inicio rápido en Windows

Instala **Node.js 22 o superior** y Git. Este proyecto no funciona con Node 16. Desde PowerShell, en la carpeta del proyecto:

```powershell
node --version
npm.cmd ci
npm.cmd test
npm.cmd run build
npm.cmd run receiver
```

Abre **http://localhost:8787**. El receptor muestra un token en la consola; cópialo en «Token de sesión». Guarda WP35 con latitud `30 / 42987 / N` y longitud `4 / 21292 / W`. Debe aparecer «Recibido en receptor».

El token se genera al arrancar; no se guarda en el navegador. Los waypoints del simulador se conservan en `.data/waypoints.json`. No subas ese directorio al repositorio.

Para desarrollo con recarga automática, abre otra consola y ejecuta:

```powershell
npm.cmd run dev
```

Abre http://localhost:5173 y configura http://localhost:8787 como receptor. El simulador permite por defecto esos orígenes locales. Para iPad, usa la web servida en 8787; no combines una web HTTPS con una API HTTP.

## iPad sin ordenador durante la prueba

1. Compila e instala el APK en Android siguiendo el apartado siguiente.
2. Conecta iPad y Android a una Wi-Fi o hotspot común sin Internet. Desactiva el aislamiento entre clientes en el punto de acceso si estuviera activado.
3. En Android, abre RallyWP Receiver e inicia el receptor. Comprueba su notificación activa.
4. Abre en Safari la dirección `http://IP_DEL_ANDROID:8787` mostrada en la aplicación. La web y API usan el mismo origen.
5. Introduce el token mostrado en Android. Guarda un punto y comprueba su recepción actualizando la lista en Android.
6. Desde Android, comparte un GPX individual o de la etapa con DMD2. Comprueba los puntos en su mapa. Para TwoNav, exporta/ comparte el GPX desde Safari o Archivos.

El primer acceso necesita conexión local con el servidor. No hay Service Worker/PWA instalable en este prototipo: no se garantiza que Safari pueda recargar la web si el servidor está inaccesible. Una página ya cargada sigue guardando puntos en IndexedDB si se pierde Wi-Fi. Safari privado, el borrado de datos y la gestión de almacenamiento del sistema pueden afectar a la persistencia; exporta copias. HTTP local transporta el token sin cifrar: utiliza una red de pruebas de confianza, sin abrir puertos a Internet.

## Compilar e instalar Android

Requisitos: **JDK 17** y Android SDK 35 (también puedes abrir `apps/android-receiver` en Android Studio). Se incluye el wrapper para **Gradle 8.9**, con verificación SHA-256 de la distribución oficial; la primera compilación descarga Gradle y las dependencias.

```powershell
npm.cmd run build
npm.cmd run android:assets
# ANDROID_HOME debe apuntar al SDK instalado, o usa local.properties (no versionado).
.\apps\android-receiver\gradlew.bat -p apps/android-receiver assembleDebug lintDebug
adb devices
adb install -r apps/android-receiver/app/build/outputs/apk/debug/app-debug.apk
```

Si solo usas GitHub: abre **Actions → Comprobaciones y APK debug → ejecución → Artifacts → rallywp-receiver-debug**. El ZIP contiene `app-debug.apk` si el trabajo Android ha terminado correctamente. Una ejecución fallida no proporciona un APK válido.

El servicio `dataSync` mantiene el servidor activo al pasar a DMD2. Android 15 limita ese tipo de servicio a seis horas de actividad en segundo plano en 24 horas; el receptor se detiene al recibir el timeout. Verifica notificaciones, consumo y restricciones de batería en tu dispositivo. No se reinicia automáticamente al encender el teléfono.

Para probar Android desde el PC por USB:

```powershell
adb forward tcp:8787 tcp:8787
# Abre http://localhost:8787 (con el simulador Node detenido).
```

## Recuperación y pruebas de red

```powershell
# Arranca el simulador perdiendo el primer ACK después de guardar.
$env:DROP_ACK_ONCE = '1'
npm.cmd run receiver
```

El punto queda pendiente en el emisor y se reenvía sin duplicarse. Borra la variable con `Remove-Item Env:DROP_ACK_ONCE` para siguientes arranques. Para conservar un token entre reinicios del simulador, configura `RALLYWP_TOKEN` con al menos 16 caracteres antes de arrancar; no lo escribas en archivos versionados.

Puertos: 8787 receptor/web compilada, 5173 desarrollo. No se modifica automáticamente el firewall. Si el iPad no conecta al PC, revisa la red privada, la IP, el puerto y las reglas de Windows. La alternativa Android no depende del firewall del PC.

## Estructura

```text
apps/web                 Emisor táctil
apps/android-receiver    Aplicación Kotlin/Room y servidor local
packages/domain          Modelo y validación DDM
packages/protocol        Mensaje y ACK v1
packages/gpx             Exportador de waypoints GPX 1.1
tools/mock-receiver      Simulador HTTP persistente
fixtures                 WP35, WP36, WP37 y GPX de ejemplo
tests                    Pruebas de dominio, persistencia, transporte e interfaz
docs                     Contrato, integraciones y plan de campo
```

## GitHub privado

El repositorio debe crearse **privado**, según la preferencia del propietario. No se incluye licencia pública: decide una licencia antes de distribuirlo. No subas tokens, APK firmados con claves privadas, `.data`, `.env`, `local.properties`, cachés ni `node_modules`.

Si aún no se ha publicado:

```powershell
git remote add origin https://github.com/TU_USUARIO/RallyWP.git
git push -u origin main
```

Crea el repositorio vacío en GitHub sin README adicional para evitar conflictos. La ejecución inicial de Actions debería probar la web y producir el APK debug. [Plan de campo](docs/ipad-android-test-plan.md) · [Protocolo](docs/protocol.md) · [Integraciones](docs/integrations.md)
