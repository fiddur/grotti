package io.github.fiddur.grotti.core

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.IOException

private val ID = Regex("[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}")

private const val COMING = "coming"

/**
 * The pictures of people, kept in [folder] so that they are here without a connection too. One that is changed gets
 * another id, so what is kept is never too old.
 */
class Pictures(private val client: OkHttpClient, private val address: String, private val folder: File) {
    private var isOver = false

    /** Null when it is gone, or cannot be had right now. */
    suspend fun read(id: String): ByteArray? = withContext(Dispatchers.IO) {
        if (!ID.matches(id)) return@withContext null
        try {
            kept(id) ?: ask(id)?.also { keep(id, it) }
        } catch (_: IOException) {
            null
        }
    }

    suspend fun keepOnly(ids: Set<String>) = withContext(Dispatchers.IO) {
        synchronized(this@Pictures) { folder.listFiles()?.filterNot { it.name in ids }?.forEach { it.delete() } }
    }

    /** Nothing is kept here again after this. */
    suspend fun end() = withContext(Dispatchers.IO) {
        synchronized(this@Pictures) {
            isOver = true
            folder.deleteRecursively()
        }
    }

    private fun kept(id: String): ByteArray? =
        synchronized(this) { File(folder, id).takeIf { it.exists() }?.readBytes() }

    private fun ask(id: String): ByteArray? =
        client.newCall(Request.Builder().url("$address/api/pictures/$id").build()).execute().use { response ->
            if (response.isSuccessful) response.body.bytes() else null
        }

    /** The picture can be shown also when there is no room for it here. */
    private fun keep(id: String, content: ByteArray) {
        synchronized(this) {
            if (isOver) return
            val coming = File(folder, COMING)
            try {
                folder.mkdirs()
                coming.writeBytes(content)
                coming.renameTo(File(folder, id))
            } catch (_: IOException) {
                coming.delete()
            }
        }
    }
}
