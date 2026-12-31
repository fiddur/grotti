package io.github.fiddur.grotti.updating

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.graphics.Bitmap
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.BySelector
import androidx.test.uiautomator.StaleObjectException
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.UiObject2
import androidx.test.uiautomator.Until
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.regex.Pattern

private const val APP = "io.github.fiddur.grotti.develop"
private const val WAIT = 30_000L
private const val LONG_WAIT = 180_000L
private const val WHOLE_TEST = 600_000L

/**
 * Updates the installed app, which is an older build, to the one that the server carries, the way a person does it. It
 * runs outside of the app, since Android closes the app when it updates.
 */
@RunWith(AndroidJUnit4::class)
class UpdateTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val arguments = InstrumentationRegistry.getArguments()
    private val device = UiDevice.getInstance(instrumentation)
    private val server = arguments.getString("server", "http://10.0.2.2:3000")
    private val newVersion = requireNotNull(arguments.getString("newVersion"))

    @get:Rule
    val between = BetweenServer(server, newVersion)

    /** Android 8 knows of no app for a moment while it puts the new one in. */
    private fun version(): String? = try {
        instrumentation.context.packageManager.getPackageInfo(APP, 0).versionName
    } catch (_: PackageManager.NameNotFoundException) {
        null
    }

    /**
     * Counts down when Android has put a new version of the app in. That is after it has the new version, and after it has
     * closed the app, also one that was opened in between.
     */
    private fun whenReplaced(): CountDownLatch {
        val replaced = CountDownLatch(1)
        val hears = object : BroadcastReceiver() {
            override fun onReceive(context: Context, intent: Intent) {
                if (intent.data?.schemeSpecificPart == APP) replaced.countDown()
            }
        }
        val news = IntentFilter(Intent.ACTION_PACKAGE_REPLACED).apply { addDataScheme("package") }
        instrumentation.context.registerReceiver(hears, news)

        return replaced
    }

    private fun find(what: BySelector, wait: Long = WAIT): UiObject2 {
        val found = device.wait(Until.findObject(what), wait)
        assertNotNull("Found no $what", found)

        return found
    }

    private fun press(text: String, by: (String) -> BySelector = By::text) = find(by(text)).click()

    private fun ask(path: String, body: String? = null): JSONObject {
        val asked = URL("$server$path").openConnection() as HttpURLConnection
        asked.connectTimeout = WAIT.toInt()
        asked.readTimeout = WAIT.toInt()
        asked.setRequestProperty("cookie", arguments.getString("cookie"))
        if (body != null) {
            asked.requestMethod = "POST"
            asked.doOutput = true
            asked.setRequestProperty("content-type", "application/json")
            asked.outputStream.use { it.write(body.toByteArray()) }
        }

        return JSONObject(asked.inputStream.bufferedReader().readText())
    }

    private fun phoneLink(): String =
        between.address + ask("/api/me/phone-link", "{}").getString("url").removePrefix(server)

    private fun JSONArray.objects(): List<JSONObject> = List(length()) { getJSONObject(it) }

    private fun whoTicked(list: String, item: String): List<String> {
        val id = ask("/api/lists").getJSONArray("lists").objects().single { it.getString("name") == list }.getString("id")
        val found = ask("/api/lists/$id").getJSONArray("items").objects().single { it.getString("name") == item }

        return found.getJSONArray("ticks").objects().map { it.getJSONObject("by").getString("name") }
    }

    private fun waitUntilTicked(list: String, item: String, by: List<String>) {
        val end = System.currentTimeMillis() + WAIT
        while (whoTicked(list, item) != by && System.currentTimeMillis() < end) Thread.sleep(500)
        assertEquals(by, whoTicked(list, item))
    }

    /** Compose gives what a row is called to a node inside it, with the rest of what is written there. */
    private fun findTick(item: String, isTicked: Boolean) =
        find(By.checkable(true).checked(isTicked).hasChild(By.descStartsWith("Tick off $item")))

    /** A notice that comes in above the list moves the row, and what is pressed just then is the notice. */
    private fun tick(item: String) {
        repeat(3) {
            findTick(item, isTicked = false).click()
            if (device.wait(Until.hasObject(By.checked(true)), 5_000)) return
        }
        findTick(item, isTicked = true)
    }

    /** Nothing happens when it is pressed just as the page has come in. */
    private fun shop() {
        repeat(3) {
            press("Shop")
            if (device.wait(Until.hasObject(By.text("Done")), 5_000)) return
        }
        find(By.text("Done"))
    }

    private fun swipe(down: Boolean) {
        val (top, bottom) = device.displayHeight / 3 to device.displayHeight * 2 / 3
        val middle = device.displayWidth / 2
        device.swipe(middle, if (down) top else bottom, middle, if (down) bottom else top, 20)
    }

    private fun pressFurtherAway(text: String) {
        find(By.text("Lists"))
        val swipes = List(5) { false } + List(10) { true }
        for (down in swipes) {
            if (device.wait(Until.hasObject(By.text(text)), 2_000)) break
            swipe(down)
        }
        press(text)
    }

    private fun open() {
        device.executeShellCommand("am start -n $APP/io.github.fiddur.grotti.MainActivity")
        assertNotNull(device.wait(Until.hasObject(By.pkg(APP)), WAIT))
    }

    private fun shoot(name: String) {
        val folder = File(arguments.getString("additionalTestOutputDir") ?: return)
        val picture = instrumentation.uiAutomation.takeScreenshot() ?: return
        folder.mkdirs()
        File(folder, "$name.png").outputStream().use { picture.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    private fun pressWhenAsked(newVersion: String) {
        val yes = By.clickable(true).text(Pattern.compile("update|install", Pattern.CASE_INSENSITIVE))
        val end = System.currentTimeMillis() + LONG_WAIT
        while (version() != newVersion && System.currentTimeMillis() < end) {
            try {
                if (device.currentPackageName != APP) device.findObject(yes)?.click()
            } catch (_: StaleObjectException) {
                continue
            }
            device.waitForIdle()
            Thread.sleep(1_000)
        }
    }

    @After
    fun leaveAPicture() = shoot("update-last")

    @Test(timeout = WHOLE_TEST)
    fun updatesFromTheServerAndRemembersEverything() {
        assertEquals(arguments.getString("oldVersion"), version())

        open()
        find(By.clazz("android.widget.EditText")).click()
        find(By.clazz("android.widget.EditText")).text = phoneLink()
        device.pressEnter()
        pressFurtherAway("Presenter")
        find(By.text("Ullstrumpor"))
        shop()
        between.takesOldApp = false
        tick("Bok till Maja")
        assertEquals(emptyList<String>(), whoTicked("Presenter", "Bok till Maja"))
        shoot("update-waiting")
        press("Back", By::desc)

        pressFurtherAway("Update now")
        find(By.text("Update Grotti"))
        assertEquals(emptyList<String>(), whoTicked("Presenter", "Bok till Maja"))
        press("Download and install")
        find(By.text("Allow updates"))
        press("Open the setting")
        find(By.checkable(true)).click()
        find(By.checked(true))
        shoot("update-setting")
        val replaced = whenReplaced()
        device.pressBack()
        pressWhenAsked(newVersion)
        assertEquals(newVersion, version())
        assertTrue("Android never finished the update", replaced.await(WAIT, TimeUnit.MILLISECONDS))

        device.pressHome()
        open()
        find(By.text("Lists"))
        assertNull(device.findObject(By.text("Sign in")))
        assertNull(device.findObject(By.text("Update now")))
        waitUntilTicked("Presenter", "Bok till Maja", by = listOf("Elin Ek"))
        assertNull(device.findObject(By.text("A new Grotti is ready")))
        shoot("update-done")

        between.stop()
        device.executeShellCommand("am force-stop $APP")
        open()
        pressFurtherAway("Presenter")
        findTick("Bok till Maja", isTicked = true)
        findTick("Ullstrumpor", isTicked = false)
        shoot("server-stopped")
        press("Back", By::desc)
        press("Your account", By::desc)
        press("This phone")
        find(By.textStartsWith("Elin Ek at "))

        press("Disconnect from the server")
        find(By.text("Sign in"))
        find(By.textStartsWith("${server.removePrefix("http://")} opens in the browser"))
    }
}
