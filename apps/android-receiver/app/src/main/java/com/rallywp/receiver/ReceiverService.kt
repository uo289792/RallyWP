package com.rallywp.receiver

import android.app.*
import android.content.Intent
import android.os.IBinder

class ReceiverService : Service() {
    private var server: LocalServer? = null
    override fun onCreate() {
        super.onCreate()
        val manager = getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel("receiver", "Receptor local RallyWP", NotificationManager.IMPORTANCE_LOW))
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        val notification = Notification.Builder(this, "receiver").setContentTitle("RallyWP escuchando en puerto 8787").setContentText("Red local · abre RallyWP para ver el token").setSmallIcon(android.R.drawable.ic_menu_mylocation).setContentIntent(open).setOngoing(true).build()
        startForeground(1, notification)
        try { server = LocalServer(this, sessionToken(this)).also { it.start(5000, false) } }
        catch (_: Exception) { stopSelf() }
    }
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int) = START_NOT_STICKY
    override fun onBind(intent: Intent?): IBinder? = null
    override fun onDestroy() { server?.stop(); server = null; super.onDestroy() }
    override fun onTimeout(startId: Int, fgsType: Int) { stopSelf() }
}
fun sessionToken(context: android.content.Context): String {
    val preferences = context.getSharedPreferences("session", android.content.Context.MODE_PRIVATE)
    return preferences.getString("token", null) ?: java.util.UUID.randomUUID().toString().also { preferences.edit().putString("token", it).apply() }
}
