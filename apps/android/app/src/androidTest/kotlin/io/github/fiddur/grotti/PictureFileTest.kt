package io.github.fiddur.grotti

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import androidx.core.graphics.createBitmap
import androidx.core.graphics.get
import androidx.exifinterface.media.ExifInterface
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import java.io.ByteArrayOutputStream
import java.io.File
import kotlin.math.abs

/** A JPEG that is red to the left and blue to the right. */
fun halves(width: Int, height: Int): ByteArray {
    val picture = createBitmap(width, height)
    val paint = Paint().apply { color = Color.RED }
    Canvas(picture).apply {
        drawColor(Color.BLUE)
        drawRect(0f, 0f, width / 2f, height.toFloat(), paint)
    }

    return ByteArrayOutputStream().also { picture.compress(Bitmap.CompressFormat.JPEG, 95, it) }.toByteArray()
}

@RunWith(AndroidJUnit4::class)
class PictureFileTest {
    private fun assertIs(wanted: Int, found: Int, where: String) {
        val isNear = listOf(Color::red, Color::green, Color::blue).all { part -> abs(part(wanted) - part(found)) < 40 }
        assertEquals("$where is ${Integer.toHexString(found)}", true, isNear)
    }

    private fun squareAs(orientation: Int, width: Int = 1600, height: Int = 900): Bitmap {
        val file = File.createTempFile("photo", ".jpg", InstrumentationRegistry.getInstrumentation().targetContext.cacheDir)
        try {
            file.writeBytes(halves(width, height))
            ExifInterface(file.path).apply {
                setAttribute(ExifInterface.TAG_ORIENTATION, orientation.toString())
                saveAttributes()
            }
            val square = requireNotNull(squareOf(file::inputStream))

            return BitmapFactory.decodeByteArray(square, 0, square.size)
        } finally {
            file.delete()
        }
    }

    @Test
    fun makesASmallSquareTurnedAsTheCameraWasHeld() {
        val sides = mapOf(
            ExifInterface.ORIENTATION_NORMAL to (20 to 128),
            ExifInterface.ORIENTATION_FLIP_HORIZONTAL to (236 to 128),
            ExifInterface.ORIENTATION_ROTATE_180 to (236 to 128),
            ExifInterface.ORIENTATION_ROTATE_90 to (128 to 20),
            ExifInterface.ORIENTATION_TRANSPOSE to (128 to 20),
            ExifInterface.ORIENTATION_ROTATE_270 to (128 to 236),
            ExifInterface.ORIENTATION_TRANSVERSE to (128 to 236),
        )
        sides.forEach { (orientation, red) ->
            val square = squareAs(orientation)
            val (x, y) = red

            assertEquals(PICTURE_ACROSS to PICTURE_ACROSS, square.width to square.height)
            assertIs(Color.RED, square[x, y], "The red side as $orientation")
            assertIs(Color.BLUE, square[255 - x, 255 - y], "The blue side as $orientation")
        }
    }

    @Test
    fun takesAPictureThatIsSmallerThanWhatIsShown() {
        assertEquals(PICTURE_ACROSS, squareAs(ExifInterface.ORIENTATION_NORMAL, 40, 90).width)
    }

    @Test
    fun saysNoToWhatIsNoPicture() {
        assertNull(squareOf { "nothing".byteInputStream() })
        assertNull(squareOf { ByteArray(0).inputStream() })
    }
}
