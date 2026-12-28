package io.github.fiddur.grotti

import android.graphics.Bitmap
import android.os.Build
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import org.junit.rules.ExternalResource
import org.junit.rules.TestWatcher
import org.junit.runner.Description
import java.io.File
import java.net.SocketTimeoutException
import java.util.concurrent.TimeUnit

private const val TIME_TO_DRAW = 700L

private val arguments = InstrumentationRegistry.getArguments()

private val automation = InstrumentationRegistry.getInstrumentation().uiAutomation

fun shell(command: String): String =
    ParcelFileDescriptor.AutoCloseInputStream(automation.executeShellCommand(command)).use {
        it.readBytes().decodeToString()
    }

val server: String = arguments.getString("server", "http://10.0.2.2:3000")

private const val TRIES = 5

private fun SocketTimeoutException.isBeforeConnecting() = message.orEmpty().startsWith("failed to connect")

/** The emulator now and then never answers a new connection, but does answer the next one. */
val toServer: OkHttpClient = OkHttpClient.Builder()
    .connectTimeout(3, TimeUnit.SECONDS)
    .addInterceptor { chain ->
        fun reach(triesLeft: Int): Response = try {
            chain.proceed(chain.request())
        } catch (failure: SocketTimeoutException) {
            if (triesLeft == 0 || !failure.isBeforeConnecting()) throw failure
            reach(triesLeft - 1)
        }

        reach(TRIES - 1)
    }
    .build()

/** Asks the server as the person whose cookie the argument [name] has, as if from another phone. */
fun browserOf(name: String): OkHttpClient {
    val cookie = requireNotNull(arguments.getString(name)) { "Say whose cookie to use as $name" }

    return toServer.newBuilder()
        .addInterceptor { it.proceed(it.request().newBuilder().header("cookie", cookie).build()) }
        .build()
}

fun phoneLink(name: String = "cookie"): String {
    val asked = Request.Builder().url("$server/api/me/phone-link")
        .post("{}".toRequestBody("application/json".toMediaType()))
        .build()
    val answer = browserOf(name).newCall(asked).execute().use { it.body.string() }

    return Json.parseToJsonElement(answer).jsonObject.getValue("url").jsonPrimitive.content
}

/** Sets the language and the light that the arguments `language` and `night` ask for, before the app opens. */
class Look : ExternalResource() {
    override fun before() {
        val language = arguments.getString("language", "en-GB")
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            shell("cmd locale set-app-locales ${BuildConfig.APPLICATION_ID} --user 0 --locales $language")
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            shell("cmd uimode night ${arguments.getString("night", "no")}")
        }
    }
}

/** Saves a picture of the screen, which Gradle copies to `build/outputs` when the tests are done. */
fun shoot(name: String) {
    val folder = File(arguments.getString("additionalTestOutputDir") ?: return)
    InstrumentationRegistry.getInstrumentation().waitForIdleSync()
    SystemClock.sleep(TIME_TO_DRAW)
    val picture = automation.takeScreenshot() ?: return

    folder.mkdirs()
    File(folder, "$name.png").outputStream().use { picture.compress(Bitmap.CompressFormat.PNG, 100, it) }
}

/** Has to come after the rule that opens the app, so that the screen is still there. */
class PictureOfFailure : TestWatcher() {
    override fun failed(e: Throwable, description: Description) = shoot("failed-${description.methodName}")
}
