package com.petherson.avc.platform

import android.app.Activity
import android.os.Bundle
import android.view.WindowManager

/** Legacy explicit callback retained for sessions submitted before the receiver migration. */
class NativeUpdateStatusActivity : Activity() {
    override fun onCreate(state: Bundle?) {
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        super.onCreate(state)
        try { NativeUpdateConfirmation.accept(this, intent) }
        finally { finish() }
    }
}
