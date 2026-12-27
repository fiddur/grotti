package io.github.fiddur.grotti

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import io.github.fiddur.grotti.api.models.ListSort
import io.github.fiddur.grotti.api.models.ListSummary
import io.github.fiddur.grotti.api.models.SeenAs
import io.github.fiddur.grotti.core.LocalCopy
import io.github.fiddur.grotti.core.Waiting
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.time.Instant

private const val FILE = "trial.db"

/** The rest of the local copy is tested without a phone, on a newer SQLite than old phones have. */
@RunWith(AndroidJUnit4::class)
class PhoneSqlTest {
    private val context = InstrumentationRegistry.getInstrumentation().targetContext

    @Before
    @After
    fun forget() {
        context.deleteDatabase(FILE)
    }

    @Test
    fun keepsWhatWaitsAndNothingOfWhatFailed() {
        val first = LocalCopy(PhoneSql(context, FILE), "0.1.0")
        first.take(emptyList(), upTo = 7)
        val waiting = Waiting(PhoneSql(context, FILE), first, "0.1.0", { Instant.EPOCH }, { "change-1" })
        val input = JsonObject(mapOf("item_id" to JsonPrimitive("milk")))
        waiting.add("tick_item", input)
        val sql = PhoneSql(context, FILE)
        assertThrows(IllegalStateException::class.java) {
            sql.together {
                sql.run("delete from waiting")
                error("The battery is out")
            }
        }

        val again = PhoneSql(context, FILE)
        val copy = LocalCopy(again, "0.1.0")

        assertEquals(7L, copy.seen)
        assertEquals(listOf(input), Waiting(again, copy, "0.1.0", { Instant.EPOCH }, { "" }).all().map { it.input })
    }

    @Test
    fun savesTheSameThingAnewButNeverAnOlderOne() {
        val sql = PhoneSql(context, FILE)
        val copy = LocalCopy(sql, "0.1.0")

        listOf(list(seq = 2, name = "Week"), list(seq = 3, name = "Food"), list(seq = 1, name = "Old")).forEach {
            copy.startReading(listOf(it), emptyList())
        }

        assertEquals(listOf("Food"), copy.lists().map { it.name })
    }
}

private fun list(seq: Long, name: String) = ListSummary(
    "week", seq, name, ListSort.STORE, null, SeenAs.MAKER, true, null, 0, 0, emptyList(), emptyList(), emptyList(),
    emptyList(), null, null, null, null,
)
