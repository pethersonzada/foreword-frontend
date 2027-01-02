package com.petherson.avc.platform

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageInstaller
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow

/** The installer delivers status even when the screen is not resumed; never start UI from a receiver. */
class NativeUpdateStatusReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) = NativeUpdateConfirmation.accept(context, intent)
}

object NativeUpdateConfirmation {
    const val ACTION = "com.petherson.avc.UPDATE_STATUS"
    private data class Confirmation(val sessionId: Int, val intent: Intent)
    private var confirmation: Confirmation? = null
    private val _pendingSession = MutableStateFlow<Int?>(null)
    val pendingSession = _pendingSession.asStateFlow()

    @Suppress("DEPRECATION")
    internal fun accept(context: Context, intent: Intent) {
        val prefs = context.getSharedPreferences("avc_updates_v1", Context.MODE_PRIVATE)
        val id = intent.getIntExtra("sessionId", -1)
        if (intent.action != ACTION || id < 0 || id != prefs.getInt("pendingSession", -1)) return
        if (intent.hasExtra(PackageInstaller.EXTRA_SESSION_ID) &&
            intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1) != id) return
        val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            val confirm = intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT) ?: return
            val target = confirm.resolveActivityInfo(context.packageManager, 0) ?: return
            if ((target.applicationInfo.flags and ApplicationInfo.FLAG_SYSTEM) == 0) return
            // Keep the system's extras and URI grants. Bind the already verified target explicitly.
            confirmation = Confirmation(id, Intent(confirm).setClassName(target.packageName, target.name))
            _pendingSession.value = id
        } else {
            val edit = prefs.edit().remove("pendingSession")
            if (status != PackageInstaller.STATUS_SUCCESS) edit.remove("pendingCode").remove("pendingVersion")
            edit.commit()
            discard(id)
        }
    }

    /** Called only by MainActivity while resumed and holding window focus. */
    fun launchIfReady(activity: Activity): Boolean {
        if (!activity.hasWindowFocus() || activity.isFinishing || activity.isDestroyed) return false
        val request = confirmation ?: return false
        val prefs = activity.getSharedPreferences("avc_updates_v1", Context.MODE_PRIVATE)
        if (prefs.getInt("pendingSession", -1) != request.sessionId) {
            discard(request.sessionId)
            return false
        }
        discard(request.sessionId)
        // The verified APK is already in PackageInstaller; FileProvider is not involved.
        // Keep the confirmation in the visible activity's task, not a background task.
        val launch = Intent(request.intent).apply {
            flags = flags and (Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_MULTIPLE_TASK or Intent.FLAG_ACTIVITY_NEW_DOCUMENT).inv()
        }
        return try { activity.startActivity(launch); true }
        catch (_: android.content.ActivityNotFoundException) { false }
        catch (_: SecurityException) { false }
    }

    internal fun discard(sessionId: Int) {
        if (confirmation?.sessionId == sessionId) {
            confirmation = null
            _pendingSession.value = null
        }
    }
}
