package io.github.fiddur.grotti

import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.MotionEvent
import android.view.View
import androidx.activity.compose.setContent
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.center
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import io.github.fiddur.grotti.ui.ChangingRows
import io.github.fiddur.grotti.ui.GrottiTheme
import io.github.fiddur.grotti.ui.missedWhenNew
import io.github.fiddur.grotti.ui.missingWhatJustMoved
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

private const val WAIT = 10L

/** What a finger does that comes down before anything else has happened since the rows moved. */
@RunWith(AndroidJUnit4::class)
class StillTest {
    private var rows by mutableStateOf(listOf("milk", "bread", "eggs"))
    private var search by mutableStateOf("")
    private val places = mutableMapOf<String, Offset>()
    private var whenMoved: (name: String) -> Unit = {}
    private val pressed = mutableListOf<String>()

    private fun on(page: @Composable () -> Unit, work: ActivityScenario<MainActivity>.() -> Unit) =
        ActivityScenario.launch(MainActivity::class.java).use {
            it.onActivity { activity -> activity.setContent { GrottiTheme { page() } } }
            it.letGo()
            it.work()
        }

    private fun ActivityScenario<MainActivity>.letGo() {
        InstrumentationRegistry.getInstrumentation().waitForIdleSync()
        SystemClock.sleep(JUST_LONGER)
    }

    @Composable
    private fun Row(name: String) = Box(
        Modifier
            .fillMaxWidth()
            .height(60.dp)
            .onGloballyPositioned {
                val now = it.boundsInWindow().center
                val isMoved = places.put(name, now) != now
                if (isMoved) whenMoved(name)
            }
            .clickable { pressed += name },
    )

    private fun View.tap(at: Offset) {
        val now = SystemClock.uptimeMillis()
        listOf(MotionEvent.ACTION_DOWN, MotionEvent.ACTION_UP).forEach { action ->
            val touch = MotionEvent.obtain(now, now, action, at.x, at.y, 0)
            dispatchTouchEvent(touch)
            touch.recycle()
        }
    }

    private fun ActivityScenario<MainActivity>.tap(at: Offset): List<String> {
        pressed.clear()
        onActivity { it.window.decorView.tap(at) }

        return pressed.toList()
    }

    /** The first thing that happens after [name] has been drawn somewhere else is a tap. */
    private fun ActivityScenario<MainActivity>.tapWhenMoved(
        name: String,
        at: Offset,
        next: List<String>,
        searched: String = search,
    ): List<String> {
        val hasTapped = CountDownLatch(1)
        pressed.clear()
        onActivity { activity ->
            whenMoved = { moved ->
                if (moved == name) {
                    whenMoved = {}
                    Handler(Looper.getMainLooper()).postAtFrontOfQueue {
                        activity.window.decorView.tap(at)
                        hasTapped.countDown()
                    }
                }
            }
            rows = next
            search = searched
        }
        assertTrue("$name has moved", hasTapped.await(WAIT, TimeUnit.SECONDS))

        return pressed.toList()
    }

    @Test
    fun missesARowThatHasJustMoved() = on({
        val place = rememberLazyListState()
        LazyColumn(Modifier.missingWhatJustMoved(place, rows, search), place) { items(rows, { it }) { Row(it) } }
    }) {
        val first = places.getValue("milk")
        assertEquals(listOf("milk"), tap(first))
        assertEquals(emptyList<String>(), tapWhenMoved("bread", first, listOf("bread", "eggs")))
        letGo()
        assertEquals(listOf("bread"), tap(first))
        assertEquals(listOf("eggs"), tapWhenMoved("eggs", first, listOf("eggs"), searched = "egg"))
        assertEquals(emptyList<String>(), tapWhenMoved("rice", first, listOf("rice", "eggs")))
    }

    @Test
    fun missesARowThatHasJustCome() = on({ Column { ChangingRows(rows, { it }) { Row(it) } } }) {
        val last = places.getValue("eggs")
        assertEquals(listOf("eggs"), tap(last))
        assertEquals(emptyList<String>(), tapWhenMoved("eggs", last, listOf("milk", "bread", "rice", "eggs")))
        letGo()
        assertEquals(listOf("rice"), tap(last))
        assertEquals(listOf("bread"), tapWhenMoved("eggs", places.getValue("bread"), listOf("milk", "bread", "eggs")))
    }

    @Test
    fun missesAllOfWhatHasAnotherPart() = on({ Column(Modifier.missedWhenNew(rows)) { rows.forEach { key(it) { Row(it) } } } }) {
        val last = places.getValue("eggs")
        assertEquals(listOf("eggs"), tap(last))
        assertEquals(emptyList<String>(), tapWhenMoved("eggs", last, listOf("milk", "bread", "rice", "eggs")))
        letGo()
        assertEquals(listOf("rice"), tap(last))
    }
}
