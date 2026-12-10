package com.likosertugrul.parknet

import android.Manifest
import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.location.Location
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.core.content.edit
import com.google.android.gms.location.CurrentLocationRequest
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import org.json.JSONObject
import java.util.UUID

/** Park kaydı. WebView kapalıyken de çalışır; hiçbir adımı JavaScript'e bağlı değildir. */
object ParkStore {
    private const val CHANNEL = "parked"
    private const val SAME_PARK_MS = 10 * 60_000L

    fun prefs(c: Context) = c.getSharedPreferences("park", Context.MODE_PRIVATE)
    fun latest(c: Context) = prefs(c).getString("latest", null)?.let { JSONObject(it) }
    fun put(c: Context, o: JSONObject?) = prefs(c).edit(commit = true) {
        if (o == null) remove("latest") else putString("latest", o.toString())
    }

    private fun granted(c: Context, p: String) =
        ContextCompat.checkSelfPermission(c, p) == PackageManager.PERMISSION_GRANTED

    /** @param detectedAt tetikleyicinin çalıştığı an; done her durumda bir kez çağrılır */
    @SuppressLint("MissingPermission")
    fun capture(c: Context, trigger: String, detectedAt: Long, done: () -> Unit) {
        if (!granted(c, Manifest.permission.ACCESS_FINE_LOCATION)) return done()
        val client = LocationServices.getFusedLocationProviderClient(c)
        val request = CurrentLocationRequest.Builder()
            .setPriority(Priority.PRIORITY_HIGH_ACCURACY)
            .setDurationMillis(7_000) // BroadcastReceiver'a tanınan süre yaklaşık 10 sn
            .setMaxUpdateAgeMillis(5_000)
            .build()
        client.getCurrentLocation(request, null).addOnCompleteListener { fresh ->
            val now = if (fresh.isSuccessful) fresh.result else null
            if (now != null) {
                save(c, trigger, detectedAt, now)
                done()
            } else {
                // Kapalı otoparkta yeni konum gelmeyebilir: girişteki son konum, yaşıyla birlikte saklanır
                client.lastLocation.addOnCompleteListener { last ->
                    val old = if (last.isSuccessful) last.result else null
                    if (old != null && System.currentTimeMillis() - old.time < SAME_PARK_MS) save(c, trigger, detectedAt, old)
                    done()
                }
            }
        }
    }

    @Synchronized
    private fun save(c: Context, trigger: String, detectedAt: Long, l: Location) {
        val prev = latest(c)
        // Aynı parkı iki tetikleyici görürse ilk kayıt (çoğunlukla Bluetooth) kalır
        if (prev != null && detectedAt - prev.getLong("parkedAt") in 0 until SAME_PARK_MS) {
            val d = FloatArray(1)
            Location.distanceBetween(prev.getDouble("lat"), prev.getDouble("lng"), l.latitude, l.longitude, d)
            if (d[0] < 300) return
        }
        put(c, JSONObject()
            .put("id", UUID.randomUUID().toString())
            .put("lat", l.latitude).put("lng", l.longitude)
            .put("accuracyM", if (l.hasAccuracy()) l.accuracy.toDouble() else JSONObject.NULL)
            .put("trigger", trigger)
            .put("parkedAt", detectedAt)
            .put("locationAt", l.time)
            .put("floor", "").put("space", ""))
        notifySaved(c)
    }

    @SuppressLint("MissingPermission")
    private fun notifySaved(c: Context) {
        val nm = c.getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel(CHANNEL, "Park yeri kaydı", NotificationManager.IMPORTANCE_DEFAULT))
        val open = PendingIntent.getActivity(c, 0, Intent(c, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        nm.notify(1, NotificationCompat.Builder(c, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_park)
            .setContentTitle("Park yerin kaydedildi")
            .setContentText("Kat ve yer numarasını eklemek için dokun.")
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setContentIntent(open).setAutoCancel(true).build())
    }
}
