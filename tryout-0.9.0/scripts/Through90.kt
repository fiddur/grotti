package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.Grotti
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import okhttp3.OkHttpClient
import java.io.File
import java.time.Instant
import java.util.UUID
import kotlin.test.Test

class OldAppTest {
    private val e = System.getenv()
    private val v = e.getValue("V")
    private val at = e.getValue("AT")
    private val list = e.getValue("LIST")
    private val home = e.getValue("HOME_ID")
    private val place = e.getValue("PLACE")
    private val plain = OkHttpClient()
    private val sql = TestSql()
    private val copy = LocalCopy(sql, v)
    private val waiting = Waiting(sql, copy, v, Instant::now, { UUID.randomUUID().toString() })
    private fun say(text: String) = println("APP $v $text")
    private fun flag(name: String) = File("/tmp/try/$name-$v").writeText("x")
    private fun stage(n: Int) {
        val end = System.currentTimeMillis() + 420_000
        while (!File("/tmp/try/st-$n").exists() && System.currentTimeMillis() < end) Thread.sleep(200)
        say("stage $n ${File("/tmp/try/st-$n").exists()}")
    }
    private fun shown() = copy.items(list).filter { it.removed == null && it.name.contains(v) }.map { "${it.name}|${it.total.map { q -> "${q.amount} ${q.unit}" }}|${it.ticks.isNotEmpty()}|${it.kept != null}" }
    private fun item(name: String) = copy.items(list).first { it.name == name }.id
    private fun text(value: String) = JsonPrimitive(value)
    private fun on(item: String, vararg more: Pair<String, JsonPrimitive>) = JsonObject(mapOf("list_id" to text(list), "item_id" to text(item)) + more)

    @Test
    fun walk() = runBlocking {
        var saved: Tokens? = null
        val shelf = object : TokenShelf {
            override fun read() = saved
            override fun save(tokens: Tokens?) { saved = tokens }
        }
        val desk = TokenDesk(plain, at, Instant::now)
        val keeper = TokenKeeper(shelf, desk, Instant::now) { say("signed out") }
        when (val answer = desk.withPhoneLink(e.getValue("CODE"), "Phone $v")) {
            is TokenAnswer.Given -> keeper.signedIn(answer.tokens)
            else -> error("no sign-in: $answer")
        }
        val grotti = Grotti(at, v, { null }, plain.signedInWith(keeper))
        val sync = Sync(copy, waiting, grotti)
        say("first ${sync.catchUp()} lists ${copy.lists().size} things ${copy.things(home)?.all?.size} mine ${shown()} server ${grotti.versions.getVersion().version}")
        flag("ready")
        stage(1)
        waiting.add("tick_item", on(item("tick $v")))
        waiting.add("update_item", on(item("name $v"), "name" to text("renamed $v")))
        waiting.add("set_item_amount", on(item("amount $v"), "amount" to JsonPrimitive(7), "unit" to text("kg")))
        waiting.add("remove_item", on(item("gone $v")))
        waiting.add("add_items", buildJsonObject { put("list_id", list); put("items", buildJsonArray { add(buildJsonObject { put("name", "new $v"); put("amount", 2); put("unit", "dl") }) }) })
        say("no server: ${sync.catchUp()} waiting ${waiting.all().size}")
        flag("done")
        stage(2)
        var contact = sync.catchUp()
        repeat(30) { if (contact != Contact.GOOD) { Thread.sleep(1000); contact = sync.catchUp() } }
        say("after the update: $contact left ${waiting.all().map { it.operation to it.refused }} server ${grotti.versions.getVersion().version} mine ${shown()}")
        flag("updated")
        stage(3)
        waiting.add("update_item", on(item("lab a $v"), "name" to text("lab a new $v")))
        waiting.add("set_item_amount", on(item("lab b $v"), "amount" to JsonPrimitive(9), "unit" to text("kg")))
        waiting.add("remove_item", on(item("lab c $v")))
        waiting.add("tick_item", on(item("lab d $v")))
        say("labelled by others, changed here: ${sync.catchUp()} left ${waiting.all().map { it.operation to it.refused }} ${shown().filter { it.startsWith("lab") }}")
        flag("again")
        stage(4)
        say("then: ${sync.catchUp()} ${shown().filter { it.startsWith("lab") }}")
        waiting.add("remove_item", on(item("lab e $v")))
        waiting.add("untick_item", on(item("lab d $v")))
        say("again left ${waiting.all().size} ${sync.catchUp()} left ${waiting.all().map { it.operation to it.refused }}")
        flag("merged")
        stage(5)
        say("again: ${sync.catchUp()}")
        val other2 = TestSql()
        val fresh = LocalCopy(other2, v)
        Sync(fresh, Waiting(other2, fresh, v, Instant::now, { "x" }), grotti).let { other ->
            say("read anew: ${other.catchUp()} same items ${fresh.items(list).toSet() == copy.items(list).toSet()} same things ${fresh.things(home)?.all?.toSet() == copy.things(home)?.all?.toSet()}")
            val (a, b) = fresh.items(list).associateBy { it.id } to copy.items(list).associateBy { it.id }
            (a.keys + b.keys).filter { a[it] != b[it] }.take(5).forEach { say("differs ${a[it]?.name} / ${b[it]?.name} seq ${a[it]?.seq} ${b[it]?.seq}") }
        }
        sql.close()
    }
}
