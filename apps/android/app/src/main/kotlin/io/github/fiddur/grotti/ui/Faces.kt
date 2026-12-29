package io.github.fiddur.grotti.ui

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.LruCache
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.PICTURE_ACROSS
import io.github.fiddur.grotti.core.Contact
import io.github.fiddur.grotti.core.Pictures
import io.github.fiddur.grotti.core.faces
import io.github.fiddur.grotti.sampleOf
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

private const val MOST_BYTES = 8 * 1024 * 1024

private class DrawnFaces(private val pictures: Pictures) {
    private val drawn = object : LruCache<String, Bitmap>(MOST_BYTES) {
        override fun sizeOf(key: String, value: Bitmap) = value.byteCount
    }

    fun at(id: String): ImageBitmap? = drawn[id]?.asImageBitmap()

    suspend fun read(id: String): ImageBitmap? {
        val content = pictures.read(id) ?: return null
        val picture = withContext(Dispatchers.Default) { bitmapIn(content) } ?: return null
        drawn.put(id, picture)

        return picture.asImageBitmap()
    }

    private fun bitmapIn(content: ByteArray): Bitmap? {
        val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(content, 0, content.size, size)
        val smaller = BitmapFactory.Options().apply { inSampleSize = sampleOf(size.outWidth, size.outHeight, PICTURE_ACROSS) }

        return BitmapFactory.decodeByteArray(content, 0, content.size, smaller)
    }
}

/** [known] has the id of the picture of everyone that is known here, since what someone does only tells who it was. */
class Faces internal constructor(
    val known: Map<String, String?>,
    internal val at: (String) -> ImageBitmap?,
    internal val read: suspend (String) -> ImageBitmap?,
    internal val hasContact: Boolean,
)

val LocalFaces = staticCompositionLocalOf { Faces(emptyMap(), { null }, { null }, false) }

@Composable
fun WithFaces(account: Account, content: @Composable () -> Unit) {
    val known by account.here { copy.faces() }
    val contact by account.live.contact.collectAsStateWithLifecycle()
    val drawn = remember(account) { DrawnFaces(account.pictures) }
    val hasContact = contact == Contact.GOOD
    val faces = remember(drawn, known, hasContact) { Faces(known.orEmpty(), drawn::at, drawn::read, hasContact) }

    LaunchedEffect(account, known) { known?.let { account.pictures.keepOnly(it.values.filterNotNull().toSet()) } }
    CompositionLocalProvider(LocalFaces provides faces, content = content)
}

/** Null until the picture has come, also when it is another than before, and asked for again when the connection is back. */
@Composable
fun faceIn(picture: String?): ImageBitmap? {
    val faces = LocalFaces.current
    val face by key(picture) {
        produceState(picture?.let(faces.at), faces.hasContact) {
            value = picture?.let { faces.at(it) ?: faces.read(it) }
        }
    }

    return face
}
