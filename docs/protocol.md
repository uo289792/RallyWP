# Protocolo local v1

Base: `http://IP:8787`. Token en `Authorization: Bearer TOKEN`. No se transmite por URL. HTTP polling con POST es el transporte inicial; WebSocket no es necesario para la entrega incremental.

`POST /api/v1/waypoints`, `Content-Type: application/json`, límite 64 KiB:

```json
{
  "protocolVersion": 1,
  "type": "WAYPOINT_UPSERT",
  "messageId": "etapa-1:WP35:r1",
  "waypoint": {
    "id": "etapa-1:WP35",
    "stageId": "etapa-1",
    "number": 35,
    "name": "WP35",
    "latitude": 30.71645,
    "longitude": -4.354866666666666,
    "originalCoordinates": {
      "lat": { "degrees": 30, "minutes": "42987", "hemisphere": "N" },
      "lon": { "degrees": 4, "minutes": "21292", "hemisphere": "W" }
    },
    "revision": 1,
    "createdAt": "2026-12-17T12:00:00.000Z",
    "updatedAt": "2026-12-17T12:00:00.000Z"
  }
}
```

El receptor responde solo después de persistir:

```json
{"protocolVersion":1,"type":"ACK","messageId":"etapa-1:WP35:r1","id":"etapa-1:WP35","stageId":"etapa-1","revision":1,"status":"persisted"}
```

- Identidad: `(stageId, id)`; número único por etapa. Una revisión igual representa el mismo contenido; contenido diferente con igual revisión es conflicto 409. Una revisión inferior no sobrescribe la actual y obtiene un ACK con la revisión almacenada.
- El cliente verifica versión, tipo, messageId, id, etapa y revisión antes de retirar un mensaje de la cola.
- Waypoint y outbox se guardan en la misma transacción IndexedDB. El token permanece en memoria y debe volver a introducirse tras recargar.
- Solo se guarda recibo local después de un ACK válido. Los reintentos usan espera de 1, 2, 4, 8, 16 y máximo 30 segundos, timeout de 5 segundos por petición y una sola pasada de envío simultánea.
- Al fallar el primer envío se detiene esa pasada, conservando el resto de mensajes. No afecta al formulario. Los errores 400/401/409 siguen pendientes para permitir corregir configuración; revisa el estado antes de continuar pruebas.
- No se comunica el estado «importado en DMD2»: requiere evidencia externa que el protocolo no proporciona.
- `GET /api/v1/status`: estado autenticado, número de puntos, `integration: unverified`.
- `GET /api/v1/gpx?stageId=...`: GPX autenticado de una sola etapa. No mezcla etapas con números iguales.
- Errores: 400 contrato inválido; 401 token; 403 origen; 409 conflicto; 413 exceso de tamaño (Node; Android devuelve 400); 500 fallo de persistencia. Sin ACK al fallar la persistencia.

El mock usa escritura a temporal y rename antes del ACK: cubre reinicios del proceso, pero no promete durabilidad ante pérdida eléctrica del disco (no se hace fsync). Android usa una transacción Room. No hay borrado remoto ni cálculo de rutas.
