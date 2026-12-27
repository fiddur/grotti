package io.github.fiddur.grotti.updating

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
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.regex.Pattern

private const val APP = "io.github.fiddur.grotti.develop"
private const val WAIT = 30_000L
private const val LONG_WAIT = 180_000L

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

    /** Android 8 knows of no app for a moment while it puts the new one in. */
    private fun version(): String? = try {
        instrumentation.context.packageManager.getPackageInfo(APP, 0).versionName
    } catch (_: PackageManager.NameNotFoundException) {
        null
    }

    private fun find(what: BySelector, wait: Long = WAIT): UiObject2 {
        val found = device.wait(Until.findObject(what), wait)
        assertNotNull("Found no $what", found)

        return found
    }

    private fun press(text: String) = find(By.text(text)).click()

    private fun phoneLink(): String {
        val asked = URL("$server/api/me/phone-link").openConnection() as HttpURLConnection
        asked.requestMethod = "POST"
        asked.doOutput = true
        asked.setRequestProperty("content-type", "application/json")
        asked.setRequestProperty("cookie", arguments.getString("cookie"))
        asked.outputStream.use { it.write("{}".toByteArray()) }

        return JSONObject(asked.inputStream.bufferedReader().readText()).getString("url")
    }

    private fun open() {
        device.executeShellCommand("am start -W -n $APP/io.github.fiddur.grotti.MainActivity")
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

    @Test
    fun updatesFromTheServerAndRemembersEverything() {
        val newVersion = requireNotNull(arguments.getString("newVersion"))
        assertEquals(arguments.getString("oldVersion"), version())

        open()
        find(By.clazz("android.widget.EditText")).click()
        find(By.clazz("android.widget.EditText")).text = phoneLink()
        device.pressEnter()
        press("Update now")
        find(By.text("Update Grotti"))
        press("Download and install")
        find(By.text("Allow updates"))
        press("Open the setting")
        find(By.checkable(true)).click()
        find(By.checked(true))
        shoot("update-setting")
        device.pressBack()
        pressWhenAsked(newVersion)
        assertEquals(newVersion, version())

        device.pressHome()
        open()
        find(By.text("Lists"))
        assertNull(device.findObject(By.text("Sign in")))
        assertNull(device.findObject(By.text("Update now")))
        shoot("update-done")
        find(By.desc("This phone")).click()
        find(By.textStartsWith("Elin Ek at "))
    }
}
