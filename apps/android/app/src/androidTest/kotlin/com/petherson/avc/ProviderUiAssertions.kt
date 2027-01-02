package com.petherson.avc

import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.ComposeTestRule
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.test.core.app.ActivityScenario

/** Finish text entry before a physical selection, using the real keyboard and window insets. */
internal fun selectGroqConfiguration(compose:ComposeTestRule,scenario:ActivityScenario<MainActivity>){
    val field=compose.onNodeWithText("Chave de API")
    field.assertIsFocused().performImeAction()
    field.assertIsNotFocused()
    // Compose idleness alone does not guarantee that the system IME animation
    // has finished relocating the scroll viewport. Wait for the actual window.
    compose.waitUntil(timeoutMillis=10000){
        var keyboardClosed=false
        scenario.onActivity{activity->
            val insets=ViewCompat.getRootWindowInsets(activity.window.decorView)
            keyboardClosed=insets!=null&&!insets.isVisible(WindowInsetsCompat.Type.ime())&&
                insets.getInsets(WindowInsetsCompat.Type.ime()).bottom==0
        }
        keyboardClosed
    }
    compose.waitForIdle()
    for(tag in listOf("provider-model-groq-openai/gpt-oss-20b","provider-enabled-groq","provider-free-attested-groq")){
        val row=compose.onNodeWithTag(tag)
        row.performScrollTo().assertIsDisplayed().assertIsEnabled().assertIsOff()
        row.performClick().assertIsOn()
    }
    compose.onNodeWithTag("provider-save-groq").performScrollTo().assertIsDisplayed().assertIsEnabled().performClick()
}
