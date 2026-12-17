package com.rallywp.receiver

import android.content.Context
import fi.iki.elonen.NanoHTTPD
import org.json.JSONObject
import java.time.Instant
import kotlin.math.abs

class LocalServer(private val context: Context, private val token: String) : NanoHTTPD(8787) {
    private val db = RallyDatabase.get(context)
    private fun json(status: Response.Status, value: JSONObject) = newFixedLengthResponse(status, "application/json", value.toString())
    private fun error(status: Response.Status, message: String) = json(status, JSONObject().put("error", message))
    override fun serve(session: IHTTPSession): Response {
        val origin = session.headers["origin"]
        val host = session.headers["host"]
        // Serving the web and API together avoids mixed content and CORS on iPad.
        if (origin != null && origin != "http://$host") return error(Response.Status.FORBIDDEN, "Origen no autorizado")
        if (session.method == Method.OPTIONS) return newFixedLengthResponse(Response.Status.NO_CONTENT, "text/plain", "").apply {
            addHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            addHeader("Access-Control-Allow-Headers", "Authorization, Content-Type")
        }
        if (!session.uri.startsWith("/api/")) return web(session)
        if (session.headers["authorization"] != "Bearer $token") return error(Response.Status.UNAUTHORIZED, "Token incorrecto")
        return try {
            when {
                session.method == Method.GET && session.uri == "/api/v1/status" -> json(Response.Status.OK, JSONObject().put("protocolVersion", 1).put("receiver", "android").put("count", db.points().all().size).put("integration", "unverified"))
                session.method == Method.GET && session.uri == "/api/v1/gpx" -> {
                    val stage = session.parameters["stageId"]?.firstOrNull() ?: return error(Response.Status.BAD_REQUEST, "stageId obligatorio")
                    newFixedLengthResponse(Response.Status.OK, "application/gpx+xml", gpx(db.points().stage(stage)))
                }
                session.method == Method.POST && session.uri == "/api/v1/waypoints" -> {
                    val length = session.headers["content-length"]?.toLongOrNull() ?: return error(Response.Status.BAD_REQUEST, "Content-Length obligatorio")
                    if (length !in 1..65536) return error(Response.Status.BAD_REQUEST, "Tamaño no válido")
                    val files = mutableMapOf<String, String>(); session.parseBody(files)
                    val message = JSONObject(files["postData"] ?: "")
                    require(message.get("protocolVersion") is Number && message.getDouble("protocolVersion") == 1.0 && message.get("type") == "WAYPOINT_UPSERT")
                    require(message.get("messageId") is String)
                    val messageId = message.getString("messageId"); require(messageId.length in 1..128)
                    val p = message.getJSONObject("waypoint"); validate(p)
                    val revision = db.persist(p) // ACK only after Room transaction completes.
                    json(Response.Status.OK, JSONObject().put("protocolVersion", 1).put("type", "ACK").put("messageId", messageId).put("id", p.getString("id")).put("stageId", p.getString("stageId")).put("revision", revision).put("status", "persisted"))
                }
                else -> error(Response.Status.NOT_FOUND, "No encontrado")
            }
        } catch (_: IllegalStateException) { error(Response.Status.CONFLICT, "Revisión en conflicto")
        } catch (_: android.database.sqlite.SQLiteConstraintException) { error(Response.Status.CONFLICT, "Número duplicado")
        } catch (_: org.json.JSONException) { error(Response.Status.BAD_REQUEST, "JSON no válido")
        } catch (_: IllegalArgumentException) { error(Response.Status.BAD_REQUEST, "Mensaje o coordenadas no válidos")
        } catch (_: Exception) { error(Response.Status.INTERNAL_ERROR, "No se pudo persistir") }
    }
    private fun web(session: IHTTPSession): Response {
        if (session.method != Method.GET) return error(Response.Status.NOT_FOUND, "No encontrado")
        val path = if (session.uri == "/") "index.html" else session.uri.removePrefix("/")
        if (path.contains("..") || path.contains('\\')) return error(Response.Status.FORBIDDEN, "Ruta no válida")
        return try {
            val bytes = context.assets.open("web/$path").use { it.readBytes() }
            val mime = when (path.substringAfterLast('.')) { "html" -> "text/html; charset=utf-8"; "js" -> "text/javascript"; "css" -> "text/css"; "svg" -> "image/svg+xml"; else -> "application/octet-stream" }
            newFixedLengthResponse(Response.Status.OK, mime, bytes.inputStream(), bytes.size.toLong())
        } catch (_: Exception) { error(Response.Status.NOT_FOUND, "Web no incluida: ejecuta npm run android:assets") }
    }
}
private fun positiveInt(p: JSONObject, field: String, max: Int): Int {
    require(p.get(field) is Number)
    val value = p.getDouble(field); require(value.isFinite() && value % 1.0 == 0.0 && value >= 1 && value <= max)
    return value.toInt()
}
private fun validate(p: JSONObject) {
    for (field in listOf("id", "stageId", "name")) require(p.get(field) is String && p.getString(field).length in 1..128)
    positiveInt(p, "number", 99999); positiveInt(p, "revision", Int.MAX_VALUE)
    for (field in listOf("createdAt", "updatedAt")) require(p.get(field) is String && runCatching { Instant.parse(p.getString(field)) }.isSuccess)
    val original = p.getJSONObject("originalCoordinates")
    for ((axis, field, limit) in listOf(Triple("lat", "latitude", 90), Triple("lon", "longitude", 180))) {
        val c = original.getJSONObject(axis); val d = c.getDouble("degrees"); val digits = c.getString("minutes"); val h = c.getString("hemisphere")
        require(c.get("degrees") is Number && c.get("minutes") is String && c.get("hemisphere") is String && p.get(field) is Number)
        require(d.isFinite() && d % 1.0 == 0.0 && d >= 0 && d <= limit && digits.matches(Regex("[0-9]{5}")))
        val minutes = digits.toInt() / 1000.0
        require(minutes < 60 && (d < limit || minutes == 0.0))
        require(h in if (axis == "lat") listOf("N", "S") else listOf("E", "W"))
        val decimal = (d + minutes / 60) * if (h == "S" || h == "W") -1 else 1
        val value = p.getDouble(field); require(value.isFinite() && abs(value - decimal) <= 1e-9)
    }
}
