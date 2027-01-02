package com.petherson.avc

import android.os.SystemClock
import androidx.compose.ui.unit.dp
import androidx.activity.ComponentActivity
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.test.platform.app.InstrumentationRegistry
import androidx.compose.ui.semantics.SemanticsProperties
import java.io.File
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test

class AccessibilitySmokeTest{
    @get:Rule val compose=createAndroidComposeRule<ComponentActivity>()
    @Test fun largerTextSelectionAndNavigation(){
        val fontScale=compose.activity.resources.configuration.fontScale
        assertTrue("O teste exige fonte ampliada (1,3 ou maior): $fontScale",fontScale>=1.3f)
        compose.setContent{AtelierTheme{NativeUi()}}
        val suspense=compose.onNodeWithText("Suspense")
        suspense.performScrollTo()
        suspense.assertIsNotSelected()
        suspense.assertHeightIsAtLeast(48.dp)
        val start=SystemClock.elapsedRealtime()
        suspense.performClick()
        suspense.assertIsSelected()
        val measured=SystemClock.elapsedRealtime()-start
        compose.onNodeWithContentDescription("Ideia do vídeo").assertIsDisplayed()
        compose.onNodeWithText("Partes").assertDoesNotExist()
        // Validate the actual visible and accessible control, not the old label.
        val advanced=compose.onNodeWithText("Mais opções")
        advanced.performScrollTo().assertIsDisplayed().assertHeightIsAtLeast(48.dp)
        advanced.assertHasClickAction()
        advanced.assert(SemanticsMatcher.expectValue(SemanticsProperties.StateDescription,"Recolhido"))
        advanced.performClick()
        compose.onNodeWithText("Ocultar opções avançadas")
            .assert(SemanticsMatcher.expectValue(SemanticsProperties.StateDescription,"Expandido"))
        compose.onNodeWithText("Partes").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("Serviço de IA").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("Ocultar opções avançadas").performScrollTo().performClick()
        compose.onNodeWithText("Partes").assertDoesNotExist()
        // Leave the expanded controls visible in the screenshot evidence.
        compose.onNodeWithText("Mais opções").performScrollTo().performClick()
        compose.onNodeWithText("Partes").performScrollTo().assertIsDisplayed()
        val inst=InstrumentationRegistry.getInstrumentation()
        val root=inst.targetContext.filesDir
        val theme=if((inst.targetContext.resources.configuration.uiMode and 0x30)==0x20)"dark" else "light"
        File(root,"accessibility-$theme.txt").writeText("font_scale=$fontScale\nselected_semantics=PASS\ntouch_target_48dp=PASS\nadvanced_disclosure=PASS\nselection_action_to_assertion_ms=$measured\n")
        inst.uiAutomation.takeScreenshot().let{bitmap->
            File(root,"accessibility-$theme.png").outputStream().use{bitmap.compress(android.graphics.Bitmap.CompressFormat.PNG,100,it)}
            bitmap.recycle()
        }
    }
}
