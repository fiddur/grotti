package io.github.fiddur.grotti

import androidx.activity.compose.setContent
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import io.github.fiddur.grotti.ui.Faces
import io.github.fiddur.grotti.ui.LocalFaces
import io.github.fiddur.grotti.ui.faceIn
import kotlinx.coroutines.CompletableDeferred
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class FacesTest {
    @get:Rule
    val rule = createAndroidComposeRule<MainActivity>()

    @Test
    fun neverShowsTheFaceOfWhoWasThereBefore() {
        val majas = ImageBitmap(1, 1)
        val nils = ImageBitmap(1, 1)
        val coming = CompletableDeferred<ImageBitmap?>()
        val faces = Faces(emptyMap(), { null }, { if (it == "maja") majas else coming.await() }, true)
        var picture by mutableStateOf("maja")
        var shown: ImageBitmap? = null
        rule.runOnUiThread {
            rule.activity.setContent { CompositionLocalProvider(LocalFaces provides faces) { shown = faceIn(picture) } }
        }
        rule.waitForIdle()
        assertEquals(majas, shown)

        picture = "nils"
        rule.waitForIdle()
        assertNull(shown)

        coming.complete(nils)
        rule.waitForIdle()
        assertEquals(nils, shown)
    }
}
