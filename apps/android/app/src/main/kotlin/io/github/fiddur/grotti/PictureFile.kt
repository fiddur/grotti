package io.github.fiddur.grotti

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.net.Uri
import androidx.core.graphics.createBitmap
import androidx.exifinterface.media.ExifInterface
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.util.Base64

const val PICTURE_ACROSS = 256

private const val QUALITY = 85

/** How much smaller a picture can be read and still be [across] at its shortest. */
fun sampleOf(width: Int, height: Int, across: Int): Int =
    generateSequence(1) { it * 2 }.takeWhile { minOf(width, height) / it >= across }.lastOrNull() ?: 1

private fun turnedAs(orientation: Int) = Matrix().apply {
    when (orientation) {
        ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> setScale(-1f, 1f)
        ExifInterface.ORIENTATION_ROTATE_180 -> setRotate(180f)
        ExifInterface.ORIENTATION_FLIP_VERTICAL -> setScale(1f, -1f)
        ExifInterface.ORIENTATION_ROTATE_90 -> setRotate(90f)
        ExifInterface.ORIENTATION_ROTATE_270 -> setRotate(270f)

        ExifInterface.ORIENTATION_TRANSPOSE -> {
            setRotate(90f)
            postScale(-1f, 1f)
        }

        ExifInterface.ORIENTATION_TRANSVERSE -> {
            setRotate(270f)
            postScale(-1f, 1f)
        }
    }
}

/** The middle of the picture that [open] opens, as a small JPEG, turned as the camera was held. Null when it is no picture. */
fun squareOf(open: () -> InputStream): ByteArray? {
    val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    open().use { BitmapFactory.decodeStream(it, null, size) }
    val smaller = BitmapFactory.Options().apply { inSampleSize = sampleOf(size.outWidth, size.outHeight, PICTURE_ACROSS) }
    val whole = open().use { BitmapFactory.decodeStream(it, null, smaller) } ?: return null
    val orientation = try {
        open().use { ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL) }
    } catch (_: IOException) {
        ExifInterface.ORIENTATION_NORMAL
    }
    val scale = PICTURE_ACROSS.toFloat() / minOf(whole.width, whole.height)
    val middle = PICTURE_ACROSS / 2f
    val square = createBitmap(PICTURE_ACROSS, PICTURE_ACROSS)
    Canvas(square).apply {
        drawColor(Color.WHITE)
        translate(middle, middle)
        concat(turnedAs(orientation))
        scale(scale, scale)
        drawBitmap(whole, -whole.width / 2f, -whole.height / 2f, Paint(Paint.FILTER_BITMAP_FLAG))
    }

    return ByteArrayOutputStream().also { square.compress(Bitmap.CompressFormat.JPEG, QUALITY, it) }.toByteArray()
}

/** As the server takes it. Null when the file cannot be read as a picture. */
suspend fun Context.pictureIn(file: Uri): String? = withContext(Dispatchers.IO) {
    try {
        squareOf { contentResolver.openInputStream(file) ?: throw IOException("Nothing to read") }
            ?.let(Base64.getEncoder()::encodeToString)
    } catch (_: IOException) {
        null
    } catch (_: SecurityException) {
        null
    }
}
