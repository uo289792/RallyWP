package com.rallywp.receiver

import android.Manifest
import android.app.Activity
import android.os.Bundle
import android.content.Intent
import android.widget.*
import androidx.core.content.FileProvider
import kotlinx.coroutines.*
import java.io.File
import java.net.NetworkInterface

class MainActivity : Activity() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private lateinit var list: LinearLayout
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (android.os.Build.VERSION.SDK_INT >= 33) requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
        val layout = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(32, 45, 32, 24) }
        val scroll = ScrollView(this).apply { addView(layout) }; setContentView(scroll)
        fun text(value: String, size: Float = 16f) { layout.addView(TextView(this).apply { text = value; textSize = size; setPadding(0, 10, 0, 14); setTextIsSelectable(true) }) }
        fun button(title: String, action: () -> Unit) { layout.addView(Button(this).apply { text = title; setOnClickListener { action() } }) }
        text("RallyWP Receiver", 28f)
        text("1. Conecta iPad y Android a la misma Wi-Fi o hotspot sin aislamiento.\n2. Inicia el receptor y abre una dirección en Safari.\n3. Introduce el token en la web.")
        val ips = runCatching { NetworkInterface.getNetworkInterfaces().toList().flatMap { it.inetAddresses.toList() }.filter { !it.isLoopbackAddress && it is java.net.Inet4Address }.map { "http://${it.hostAddress}:8787" } }.getOrDefault(emptyList())
        text(ips.joinToString("\n").ifBlank { "Conecta Wi-Fi y vuelve a abrir esta pantalla para ver la IP." })
        text("Token: ${sessionToken(this)}")
        button("Iniciar receptor") { startForegroundService(Intent(this, ReceiverService::class.java)); Toast.makeText(this, "Comprueba la notificación de receptor activo", Toast.LENGTH_LONG).show() }
        button("Detener receptor") { stopService(Intent(this, ReceiverService::class.java)) }
        button("Actualizar puntos recibidos") { refresh() }
        text("ACK = guardado en Android. La importación en DMD2 se comprueba manualmente. El servicio dataSync tiene límites en Android 15 (hasta 6 h en segundo plano); revisa su notificación antes de la prueba.", 13f)
        list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }; layout.addView(list)
    }
    override fun onResume() { super.onResume(); if (::list.isInitialized) refresh() }
    private fun refresh() { scope.launch {
        val points = withContext(Dispatchers.IO) { RallyDatabase.get(this@MainActivity).points().all() }
        list.removeAllViews()
        points.groupBy { it.stageId }.forEach { (stage, group) ->
            list.addView(TextView(this@MainActivity).apply { text = "$stage · ${group.size} puntos"; textSize = 20f })
            list.addView(Button(this@MainActivity).apply { text = "Compartir GPX de la etapa"; setOnClickListener { share(group) } })
            group.forEach { p -> list.addView(Button(this@MainActivity).apply { text = "WP${p.number} · r${p.revision} · compartir individual"; setOnClickListener { share(listOf(p)) } }) }
        }
    } }
    private fun share(points: List<StoredWaypoint>) {
        val dir = File(cacheDir, "gpx").apply { mkdirs() }
        val file = File(dir, "rallywp-${System.currentTimeMillis()}.gpx").apply { writeText(gpx(points)) }
        val uri = FileProvider.getUriForFile(this, "$packageName.files", file)
        val send = Intent(Intent.ACTION_SEND).apply { type = "application/gpx+xml"; putExtra(Intent.EXTRA_STREAM, uri); clipData = android.content.ClipData.newRawUri("GPX", uri); addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION) }
        startActivity(Intent.createChooser(send, "Importar GPX con DMD2 u otra aplicación"))
    }
    override fun onDestroy() { scope.cancel(); super.onDestroy() }
}
