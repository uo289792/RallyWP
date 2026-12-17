package com.rallywp.receiver

import android.content.Context
import androidx.room.*
import org.json.JSONObject

@Entity(tableName = "waypoints", primaryKeys = ["stageId", "id"], indices = [Index(value = ["stageId", "number"], unique = true)])
data class StoredWaypoint(val stageId: String, val id: String, val number: Int, val revision: Int, val json: String)
@Dao
interface WaypointDao {
    @Query("SELECT * FROM waypoints WHERE stageId=:stage AND id=:id") fun find(stage: String, id: String): StoredWaypoint?
    @Insert(onConflict = OnConflictStrategy.ABORT) fun insert(p: StoredWaypoint)
    @Update fun update(p: StoredWaypoint)
    @Query("SELECT * FROM waypoints ORDER BY stageId, number") fun all(): List<StoredWaypoint>
    @Query("SELECT * FROM waypoints WHERE stageId=:stage ORDER BY number") fun stage(stage: String): List<StoredWaypoint>
}
@Database(entities = [StoredWaypoint::class], version = 1, exportSchema = false)
abstract class RallyDatabase : RoomDatabase() {
    abstract fun points(): WaypointDao
    companion object {
        @Volatile private var instance: RallyDatabase? = null
        fun get(context: Context): RallyDatabase = instance ?: synchronized(this) {
            instance ?: Room.databaseBuilder(context.applicationContext, RallyDatabase::class.java, "rallywp.db").build().also { instance = it }
        }
    }
    fun persist(p: JSONObject): Int {
        val stage = p.getString("stageId"); val id = p.getString("id"); val revision = p.getInt("revision")
        var storedRevision = revision
        runInTransaction {
            val old = points().find(stage, id)
            val next = StoredWaypoint(stage, id, p.getInt("number"), revision, p.toString())
            if (old == null) points().insert(next)
            else if (old.revision < revision) points().update(next)
            else {
                if (old.revision == revision && !jsonEqual(JSONObject(old.json), p)) throw IllegalStateException("Revisión en conflicto")
                storedRevision = old.revision
            }
        }
        return storedRevision
    }
}
private fun jsonEqual(a: Any?, b: Any?): Boolean {
    if (a is JSONObject && b is JSONObject) {
        val keys = a.keys().asSequence().toSet()
        return keys == b.keys().asSequence().toSet() && keys.all { jsonEqual(a.get(it), b.get(it)) }
    }
    if (a is Number && b is Number) return a.toDouble() == b.toDouble()
    return a == b
}
fun xml(s: String) = s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;").replace("'", "&apos;")
fun gpx(points: List<StoredWaypoint>): String = buildString {
    append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<gpx version=\"1.1\" creator=\"RallyWP\" xmlns=\"http://www.topografix.com/GPX/1/1\">\n")
    points.forEach { row -> val p = JSONObject(row.json)
        append("<wpt lat=\"${p.getDouble("latitude")}\" lon=\"${p.getDouble("longitude")}\"><name>${xml(p.getString("name"))}</name><desc>${xml(row.stageId)}; revision ${row.revision}</desc></wpt>\n")
    }
    append("</gpx>\n")
}
