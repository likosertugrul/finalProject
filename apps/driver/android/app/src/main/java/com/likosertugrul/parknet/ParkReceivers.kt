package com.likosertugrul.parknet

import android.Manifest
import android.annotation.SuppressLint
import android.app.PendingIntent
import android.bluetooth.BluetoothDevice
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.SystemClock
import androidx.core.content.ContextCompat
import androidx.core.content.IntentCompat
import androidx.core.content.edit
import com.google.android.gms.location.ActivityRecognition
import com.google.android.gms.location.ActivityTransition
import com.google.android.gms.location.ActivityTransitionRequest
import com.google.android.gms.location.ActivityTransitionResult
import com.google.android.gms.location.DetectedActivity

/** Seçilen aracın Bluetooth bağlantısı kopunca park yerini kaydeder. */
class CarDisconnectReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        if (i.action != BluetoothDevice.ACTION_ACL_DISCONNECTED) return
        val device = IntentCompat.getParcelableExtra(i, BluetoothDevice.EXTRA_DEVICE, BluetoothDevice::class.java) ?: return
        val car = ParkStore.prefs(c).getString("carAddress", null) ?: return
        if (!device.address.equals(car, ignoreCase = true)) return
        val pending = goAsync()
        ParkStore.capture(c.applicationContext, "bluetooth", System.currentTimeMillis()) { pending.finish() }
    }
}

/** Araçtan indikten sonra yürümeye başlanınca park yerini kaydeder. */
class ActivityReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        val events = ActivityTransitionResult.extractResult(i)?.transitionEvents ?: return
        val prefs = ParkStore.prefs(c)
        for (e in events) {
            val at = System.currentTimeMillis() - (SystemClock.elapsedRealtime() - e.elapsedRealTimeNanos / 1_000_000)
            if (e.activityType == DetectedActivity.IN_VEHICLE) {
                prefs.edit(commit = true) { putLong("vehicleAt", at) }
            } else if (e.activityType == DetectedActivity.WALKING && at - prefs.getLong("vehicleAt", 0) in 0..15 * 60_000L) {
                prefs.edit(commit = true) { remove("vehicleAt") }
                val pending = goAsync()
                ParkStore.capture(c.applicationContext, "activity", at) { pending.finish() }
                return
            }
        }
    }

    companion object {
        private fun intent(c: Context) = PendingIntent.getBroadcast(
            c, 7, Intent(c, ActivityReceiver::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0),
        )

        @SuppressLint("MissingPermission")
        fun register(c: Context, done: (Boolean) -> Unit = {}) {
            if (Build.VERSION.SDK_INT >= 29 && ContextCompat.checkSelfPermission(c, Manifest.permission.ACTIVITY_RECOGNITION)
                != PackageManager.PERMISSION_GRANTED) return done(false)
            fun t(activity: Int, transition: Int) =
                ActivityTransition.Builder().setActivityType(activity).setActivityTransition(transition).build()
            val request = ActivityTransitionRequest(listOf(
                t(DetectedActivity.IN_VEHICLE, ActivityTransition.ACTIVITY_TRANSITION_EXIT),
                t(DetectedActivity.WALKING, ActivityTransition.ACTIVITY_TRANSITION_ENTER),
            ))
            ActivityRecognition.getClient(c).requestActivityTransitionUpdates(request, intent(c))
                .addOnCompleteListener { done(it.isSuccessful) }
        }

        @SuppressLint("MissingPermission")
        fun unregister(c: Context) {
            ActivityRecognition.getClient(c).removeActivityTransitionUpdates(intent(c))
        }
    }
}

/** Telefon yeniden başlayınca aktivite kaydı silinir; açıksa yeniden kurulur. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        if (i.action != Intent.ACTION_BOOT_COMPLETED && i.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
        if (!ParkStore.prefs(c).getBoolean("activityOn", false)) return
        val pending = goAsync()
        ActivityReceiver.register(c.applicationContext) { pending.finish() }
    }
}
