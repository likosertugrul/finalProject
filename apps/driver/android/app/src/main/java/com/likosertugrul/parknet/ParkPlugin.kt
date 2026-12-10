package com.likosertugrul.parknet

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothManager
import android.os.Build
import androidx.core.content.edit
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import org.json.JSONObject

@CapacitorPlugin(
    name = "Park",
    permissions = [
        Permission(alias = "location", strings = [Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION]),
        Permission(alias = "background", strings = [Manifest.permission.ACCESS_BACKGROUND_LOCATION]),
        Permission(alias = "bluetooth", strings = [Manifest.permission.BLUETOOTH_CONNECT]),
        Permission(alias = "activity", strings = [Manifest.permission.ACTIVITY_RECOGNITION]),
        Permission(alias = "notifications", strings = [Manifest.permission.POST_NOTIFICATIONS]),
    ],
)
class ParkPlugin : Plugin() {
    /** İznin çalışma anında sorulduğu ilk Android sürümü; öncesinde kurulumla verilir */
    private val since = mapOf("location" to 23, "background" to 29, "bluetooth" to 31, "activity" to 29, "notifications" to 33)

    private fun has(alias: String) =
        Build.VERSION.SDK_INT < since.getValue(alias) || getPermissionState(alias) == PermissionState.GRANTED

    @PluginMethod
    fun ensure(call: PluginCall) {
        val alias = call.getString("permission")
        if (alias == null || alias !in since) return call.reject("unknown_permission")
        if (has(alias)) return call.resolve(JSObject().put("granted", true))
        requestPermissionForAlias(alias, call, "ensured")
    }

    @PermissionCallback
    private fun ensured(call: PluginCall) {
        call.resolve(JSObject().put("granted", has(call.getString("permission")!!)))
    }

    @PluginMethod
    fun status(call: PluginCall) {
        val p = ParkStore.prefs(context)
        call.resolve(JSObject()
            .put("carName", p.getString("carName", null) ?: JSONObject.NULL)
            .put("activityOn", p.getBoolean("activityOn", false) && has("activity"))
            .put("background", has("location") && has("background")))
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    fun pairedDevices(call: PluginCall) {
        if (!has("bluetooth")) return call.reject("no_permission")
        val devices = JSArray()
        context.getSystemService(BluetoothManager::class.java)?.adapter?.bondedDevices.orEmpty()
            .forEach { devices.put(JSObject().put("address", it.address).put("name", it.name ?: it.address)) }
        call.resolve(JSObject().put("devices", devices))
    }

    @PluginMethod
    fun setCar(call: PluginCall) {
        val address = call.getString("address")
        ParkStore.prefs(context).edit(commit = true) {
            if (address == null) { remove("carAddress"); remove("carName") }
            else { putString("carAddress", address); putString("carName", call.getString("name") ?: address) }
        }
        call.resolve()
    }

    @PluginMethod
    fun setActivity(call: PluginCall) {
        val on = call.getBoolean("on", false) == true
        fun store(v: Boolean) {
            ParkStore.prefs(context).edit(commit = true) { putBoolean("activityOn", v) }
            call.resolve(JSObject().put("on", v))
        }
        if (on) ActivityReceiver.register(context) { store(it) }
        else { ActivityReceiver.unregister(context); store(false) }
    }

    @PluginMethod
    fun getParked(call: PluginCall) {
        call.resolve(JSObject().put("parked", ParkStore.latest(context) ?: JSONObject.NULL))
    }

    @PluginMethod
    fun setParked(call: PluginCall) {
        ParkStore.put(context, call.getObject("parked"))
        call.resolve()
    }
}
