package com.petherson.avc
import android.content.Context
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.petherson.avc.platform.NativeUpdateClient
import com.petherson.avc.platform.NativeUpdateProtocol
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.ByteArrayInputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.Signature

@RunWith(AndroidJUnit4::class)
class NativeUpdateTest {
    private val context get() = InstrumentationRegistry.getInstrumentation().targetContext
    private fun expectRejected(block: () -> Unit) {
        var rejected = false
        try { block() } catch (_: SecurityException) { rejected = true }
        assertTrue("Invalid signed envelope was accepted",rejected)
    }
    @Test fun manifestRejectsTamperingDowngradeAndWrongChannel() {
        assertEquals("com.petherson.avc.nativepreview",context.packageName)
        val alias = "avc.update.test.fixture"
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        val generator = KeyPairGenerator.getInstance("RSA","AndroidKeyStore")
        generator.initialize(KeyGenParameterSpec.Builder(alias,KeyProperties.PURPOSE_SIGN or KeyProperties.PURPOSE_VERIFY)
            .setKeySize(2048).setDigests(KeyProperties.DIGEST_SHA256)
            .setSignaturePaddings(KeyProperties.SIGNATURE_PADDING_RSA_PKCS1).build())
        val pair = generator.generateKeyPair()
        try {
            val cert = ks.getCertificate(alias).encoded
            val hash = "a".repeat(64)
            val payload = JSONObject().put("packageName","com.petherson.avc").put("channel","experimental")
                .put("certificateSha256",NativeUpdateProtocol.digest(cert)).put("versionCode",32)
                .put("size",1024).put("sha256",hash).put("url",NativeUpdateProtocol.ORIGIN+"/android-updates/apk/"+hash+".apk")
                .put("versionName","0.1.0-native-dev").put("changelog","Fixture only").put("publishedAt","2026-12-13T00:00:00Z")
                .put("minBackend","cinema-production-v1").put("minAndroid",26).put("critical",false)
                .toString().toByteArray(Charsets.UTF_8)
            val signer = Signature.getInstance("SHA256withRSA")
            signer.initSign(pair.private); signer.update(payload)
            val sig = signer.sign()
            fun envelope(bytes:ByteArray) = JSONObject().put("payload",Base64.encodeToString(bytes,Base64.NO_WRAP))
                .put("signature",Base64.encodeToString(sig,Base64.NO_WRAP)).toString()
            assertEquals(32L,NativeUpdateProtocol.validateEnvelope(envelope(payload),cert,31,Build.VERSION.SDK_INT,"experimental").getLong("versionCode"))
            expectRejected { NativeUpdateProtocol.validateEnvelope(envelope(payload),cert,33,Build.VERSION.SDK_INT,"experimental") }
            expectRejected { NativeUpdateProtocol.validateEnvelope(envelope(payload),cert,31,Build.VERSION.SDK_INT,"stable") }
            val tampered = payload.clone().also { it[it.lastIndex] = ' '.code.toByte() }
            expectRejected { NativeUpdateProtocol.validateEnvelope(envelope(tampered),cert,31,Build.VERSION.SDK_INT,"experimental") }
        } finally { ks.deleteEntry(alias) }
    }
    private class FixtureConnection(private val status:Int,private val bytes:ByteArray,private val range:String?):
        HttpURLConnection(URL("https://example.invalid/fixture")) {
        var requestedRange:String?=null
        override fun setRequestProperty(key:String,value:String) { if(key=="Range") requestedRange=value }
        override fun getResponseCode()=status
        override fun getHeaderField(name:String):String?=if(name=="Content-Range")range else null
        override fun getInputStream()=ByteArrayInputStream(bytes)
        override fun disconnect(){}
        override fun usingProxy()=false
        override fun connect(){}
    }
    @Test fun resumesLegacyPartialDownloadAndRejectsWrongRange() {
        val file=java.io.File.createTempFile("update-fixture-",".part",context.cacheDir)
        try {
            file.writeBytes(byteArrayOf(1,2))
            val good=FixtureConnection(206,byteArrayOf(3,4),"bytes 2-3/4")
            NativeUpdateProtocol.transfer(good,file,2,4,{true},{_,_->})
            assertEquals("bytes=2-",good.requestedRange)
            assertArrayEquals(byteArrayOf(1,2,3,4),file.readBytes())
            file.writeBytes(byteArrayOf(1,2))
            val bad=FixtureConnection(206,byteArrayOf(3,4),"bytes 1-3/4")
            var rejected=false
            try { NativeUpdateProtocol.transfer(bad,file,2,4,{true},{_,_->}) }
            catch (_: java.io.IOException) { rejected=true }
            assertTrue(rejected)
            assertArrayEquals(byteArrayOf(1,2),file.readBytes())
        } finally { file.delete() }
    }
    @Test fun automaticCheckRemainsDisabledByDefault() = runBlocking {
        val prefs=context.getSharedPreferences("avc_updates_v1",Context.MODE_PRIVATE)
        prefs.edit().clear().commit()
        try {
            val settings=NativeUpdateClient(context).settings()
            assertFalse(settings.auto)
            assertEquals("daily",settings.frequency)
        } finally { prefs.edit().clear().commit() }
    }
    @Test fun rejectsUnsupportedUpdateFrequency() = runBlocking {
        val client=NativeUpdateClient(context)
        var rejected=false
        try { client.setFrequency("hourly") } catch (_: IllegalArgumentException) { rejected=true }
        assertTrue(rejected)
    }
    @Test fun interruptedTransferPreservesPartialBytes() {
        val file=java.io.File.createTempFile("update-paused-",".part",context.cacheDir)
        try {
            file.writeBytes(byteArrayOf(1,2))
            val connection=FixtureConnection(206,byteArrayOf(3,4),"bytes 2-3/4")
            var rejected=false
            try { NativeUpdateProtocol.transfer(connection,file,2,4,{false},{_,_->}) }
            catch (_: java.io.IOException) { rejected=true }
            assertTrue(rejected)
            assertArrayEquals(byteArrayOf(1,2),file.readBytes())
        } finally { file.delete() }
    }
    @Test fun legacySettingsArePreservedAndPreviewCannotContactProduction() = runBlocking {
        assertEquals("com.petherson.avc.nativepreview",context.packageName)
        val prefs=context.getSharedPreferences("avc_updates_v1",Context.MODE_PRIVATE)
        prefs.edit().putString("channel","stable").putBoolean("auto",true).putBoolean("wifi",false)
            .putLong("highest_stable",31).putString("history","fixture").commit()
        prefs.edit().putLong("lastSuccessfulCheck_stable",1234L).commit()
        try {
            val client=NativeUpdateClient(context)
            val settings=client.settings()
            assertEquals("stable",settings.channel)
            assertEquals(1234L,settings.lastSuccessfulCheck)
            assertEquals("daily",settings.frequency)
            client.setFrequency("weekly")
            assertEquals("weekly",client.settings().frequency)
            assertEquals("weekly",NativeUpdateClient(context).settings().frequency)
            assertTrue(settings.auto); assertFalse(settings.wifi); assertEquals("fixture",settings.history)
            client.configure("experimental",false,true)
            assertEquals(31L,prefs.getLong("highest_stable",0))
            assertEquals(0L,client.settings().lastSuccessfulCheck)
            assertNull(client.settings().availableVersion)
            var rejected=false
            try { client.check() } catch (_: IllegalStateException) { rejected=true }
            assertTrue("Preview must never contact production update service",rejected)
        } finally { prefs.edit().clear().commit() }
    }

    @Test fun installerCallbackWaitsForVisibleActivityAndRejectsForeignTarget() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val prefs = context.getSharedPreferences("avc_updates_v1", Context.MODE_PRIVATE)
        val id = 8438
        fun callback(session: Int, target: android.content.Intent) = android.content.Intent(
            com.petherson.avc.platform.NativeUpdateConfirmation.ACTION
        ).putExtra("sessionId", session)
            .putExtra(android.content.pm.PackageInstaller.EXTRA_SESSION_ID, session)
            .putExtra(android.content.pm.PackageInstaller.EXTRA_STATUS, android.content.pm.PackageInstaller.STATUS_PENDING_USER_ACTION)
            .putExtra(android.content.Intent.EXTRA_INTENT, target)
        val receiver = com.petherson.avc.platform.NativeUpdateStatusReceiver()
        val confirmation = com.petherson.avc.platform.NativeUpdateConfirmation
        val target = android.content.Intent(android.provider.Settings.ACTION_SETTINGS)
        val resolved = target.resolveActivityInfo(context.packageManager, 0)
        assertNotNull("System Settings must be available in the emulator", resolved)
        fun clearFixtureSession() {
            instrumentation.runOnMainSync {
                receiver.onReceive(context, android.content.Intent(confirmation.ACTION).putExtra("sessionId", id)
                    .putExtra(android.content.pm.PackageInstaller.EXTRA_STATUS, android.content.pm.PackageInstaller.STATUS_FAILURE_ABORTED))
            }
            assertTrue(prefs.edit().remove("pendingSession").commit())
            assertNull("No installer confirmation may remain pending", confirmation.pendingSession.value)
            assertFalse("No simulated installer session may remain", prefs.contains("pendingSession"))
        }
        prefs.edit().putInt("pendingSession", id).commit()
        try {
            instrumentation.runOnMainSync {
                receiver.onReceive(context, callback(id + 1, target))
                assertNull(confirmation.pendingSession.value)
                receiver.onReceive(context, callback(id, android.content.Intent(context, MainActivity::class.java)))
                assertNull(confirmation.pendingSession.value)
                receiver.onReceive(context, callback(id, target))
                assertEquals(id, confirmation.pendingSession.value)
                receiver.onReceive(context, android.content.Intent(confirmation.ACTION).putExtra("sessionId", id)
                    .putExtra(android.content.pm.PackageInstaller.EXTRA_STATUS, android.content.pm.PackageInstaller.STATUS_FAILURE_ABORTED))
                assertNull(confirmation.pendingSession.value)
            }
            // In the foreground, the real MainActivity consumes the confirmation without a
            // background activity launch or minimizing Foreword.
            prefs.edit().putInt("pendingSession", id).commit()
            ActivityScenario.launch(MainActivity::class.java).use { scenario ->
                try {
                    instrumentation.runOnMainSync { receiver.onReceive(context, callback(id, target)) }
                    val deadline = android.os.SystemClock.uptimeMillis() + 10000
                    var topPackage: String? = null
                    while (android.os.SystemClock.uptimeMillis() < deadline) {
                        topPackage = instrumentation.uiAutomation.rootInActiveWindow?.packageName?.toString()
                        if (topPackage == resolved!!.packageName) break
                        android.os.SystemClock.sleep(100)
                    }
                    assertEquals(resolved!!.packageName, topPackage)
                    assertNull("Confirmation must be consumed once", confirmation.pendingSession.value)
                } finally {
                    // Cancel the fixture even if an assertion failed, before restoring the app.
                    try {
                        clearFixtureSession()
                    } finally {
                        instrumentation.waitForIdleSync()
                        val returnDeadline = android.os.SystemClock.uptimeMillis() + 10000
                        var backRequested = false
                        var restored = false
                        while (android.os.SystemClock.uptimeMillis() < returnDeadline) {
                            val foreground = instrumentation.uiAutomation.rootInActiveWindow?.packageName?.toString()
                            if (!backRequested && foreground == resolved!!.packageName) {
                                assertTrue("System Settings must accept Back",
                                    instrumentation.uiAutomation.performGlobalAction(android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_BACK))
                                backRequested = true
                            }
                            if (scenario.state == Lifecycle.State.RESUMED) {
                                scenario.onActivity { activity ->
                                    restored = activity.lifecycle.currentState == Lifecycle.State.RESUMED &&
                                        activity.hasWindowFocus()
                                }
                                if (restored) break
                            }
                            android.os.SystemClock.sleep(100)
                        }
                        assertTrue("MainActivity must regain RESUMED and window focus before closing the scenario", restored)
                        instrumentation.waitForIdleSync()
                    }
                }
            }
        } finally {
            clearFixtureSession()
        }
    }
}
