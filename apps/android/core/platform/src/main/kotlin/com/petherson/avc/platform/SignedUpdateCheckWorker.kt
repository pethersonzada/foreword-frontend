package com.petherson.avc.platform

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import kotlinx.coroutines.CancellationException

/** Checks signed metadata only; download and installation remain user-initiated. */
class SignedUpdateCheckWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        if (applicationContext.packageName != NativeUpdateProtocol.PACKAGE) return Result.success()
        val client = NativeUpdateClient(applicationContext)
        val settings = try { client.settings() } catch (e: CancellationException) { throw e } catch (_: Exception) { return Result.retry() }
        if (!settings.auto || settings.pendingInstall) return Result.success()
        val interval = UpdateScheduler.intervalDays(settings.frequency)
        val elapsed = System.currentTimeMillis() - settings.lastSuccessfulCheck
        if (settings.lastSuccessfulCheck > 0 && elapsed >= 0L && elapsed < interval * 86_400_000L) return Result.success()
        return try {
            client.check()
            Result.success()
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            Result.retry()
        }
    }
}
