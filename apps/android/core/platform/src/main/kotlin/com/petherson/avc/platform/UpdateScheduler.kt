package com.petherson.avc.platform

import android.content.Context
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.BackoffPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import java.util.concurrent.TimeUnit

/** One periodic request for the installed application; no APK is installed in background. */
object UpdateScheduler {
    internal const val WORK = "foreword-signed-update-check"
    internal fun intervalDays(frequency: String): Long = when (frequency) {
        "daily" -> 1L
        "weekly" -> 7L
        else -> throw IllegalArgumentException("Frequência inválida")
    }
    fun sync(context: Context, enabled: Boolean, frequency: String, wifiOnly: Boolean, replace: Boolean = true) {
        val manager = WorkManager.getInstance(context)
        if (!enabled || context.packageName != NativeUpdateProtocol.PACKAGE) {
            manager.cancelUniqueWork(WORK)
            return
        }
        val interval = intervalDays(frequency)
        val constraints = Constraints.Builder().setRequiredNetworkType(
            if (wifiOnly) NetworkType.UNMETERED else NetworkType.CONNECTED
        ).build()
        val request = PeriodicWorkRequestBuilder<SignedUpdateCheckWorker>(interval, TimeUnit.DAYS)
            .setConstraints(constraints)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL,30,TimeUnit.SECONDS).build()
        manager.enqueueUniquePeriodicWork(WORK, if (replace) ExistingPeriodicWorkPolicy.UPDATE else ExistingPeriodicWorkPolicy.KEEP, request)
    }
}
