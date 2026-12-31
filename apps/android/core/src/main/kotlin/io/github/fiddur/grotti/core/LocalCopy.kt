package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.apiJson
import io.github.fiddur.grotti.api.models.Change
import io.github.fiddur.grotti.api.models.ChangeKind
import io.github.fiddur.grotti.api.models.Household
import io.github.fiddur.grotti.api.models.Item
import io.github.fiddur.grotti.api.models.Label
import io.github.fiddur.grotti.api.models.ListSummary
import io.github.fiddur.grotti.api.models.Me
import io.github.fiddur.grotti.api.models.Notice
import io.github.fiddur.grotti.api.models.Pantry
import io.github.fiddur.grotti.api.models.Person
import io.github.fiddur.grotti.api.models.Recipe
import io.github.fiddur.grotti.api.models.Section
import io.github.fiddur.grotti.api.models.ShoppingList
import io.github.fiddur.grotti.api.models.Thing
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerializationException
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.SetSerializer
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.Json
import java.time.Duration
import java.time.Instant
import java.util.concurrent.ConcurrentHashMap

/**
 * A THING has its household as its list, and a RECIPE its source. SECTIONS and PANTRY also tell that a list and a pantry
 * have been read.
 */
private enum class Kind { ITEM, LIST, SECTIONS, LABELS, HOUSEHOLD, NOTICE, PANTRY, THING, RECIPE }

private const val PERSON_ID = "person_id"
private const val PERSON_NAME = "person_name"
private const val PERSON_PICTURE = "person_picture"
private const val LANGUAGE = "language"
private const val IS_OWN_LANGUAGE = "is_own_language"
private const val YES = "yes"
private const val SEEN = "seen"
private const val READING_FROM = "reading_from"
private const val READING_BY = "reading_by"
private const val READ_BY = "read_by"
private const val LAST_READ = "last_read"
private const val CLOCK = "clock"
private const val READ_AT = "read_at"
private const val CHOSEN = "chosen_household"
private const val ADDS_TO = "adds_to"
private const val UNTOLD = "untold"
private const val KNOWN = "known"
private const val SHOPPING = "shopping"
/** Another name than the first, since the hint now says more. */
private const val HINTED = "shopping_hint_hold"

private val often = Duration.ofSeconds(30)
private const val MOST_RECIPES = 100

class LocalCopy(private val sql: Sql, private val app: String) {
    private val json = apiJson

    /** What an older version of the app saved may lack a field that has come since. */
    private val lenient = Json(apiJson) { explicitNulls = false }
    private val times = MutableStateFlow(0L)

    /** A pantry may have a thousand things, and is read each time that something on one of its lists has changed. */
    private val pantries = ConcurrentHashMap<String, Things>()

    init {
        sql.prepare()
    }

    val changed: StateFlow<Long> = times

    /** Saved as plain texts, so that every version of the app can tell whose the waiting changes are. */
    val person: Person?
        get() = fact(PERSON_ID)?.let { Person(it, fact(PERSON_NAME).orEmpty(), fact(PERSON_PICTURE)?.ifEmpty { null }) }

    /** What the app speaks to them. Null when an older version of the app was told who they are. */
    val language: Language?
        get() = if (person == null) asPhone else fact(LANGUAGE)?.let { Language(it, fact(IS_OWN_LANGUAGE) == YES) }

    val seen: Long
        get() = fact(SEEN)?.toLong() ?: 0

    /** False also when another version of the app read it, since that one may have dropped fields it did not know. */
    val isComplete: Boolean
        get() = fact(READ_BY) == app

    val isBeingRead: Boolean
        get() = fact(READING_BY) == app

    var clock: Duration
        get() = fact(CLOCK)?.let(Duration::parse) ?: Duration.ZERO
        set(value) = write { setFact(CLOCK, value.toString()) }

    /** When everything here was last known to be what the server has, by the clock of this phone. */
    val readAt: Instant?
        get() = fact(READ_AT)?.let(Instant::parse)

    /** The household whose lists are shown. */
    val chosenHousehold: String?
        get() = fact(CHOSEN)

    /** What came of what was sent, kept until the person has seen it, which may be long after. */
    val untold: Sent
        get() = fact(UNTOLD)?.let { decoded(Sent.serializer(), it) } ?: Sent()

    fun addUntold(sent: Sent) = write { setFact(UNTOLD, json.encodeToString(sent + untold)) }

    fun haveTold(told: Sent) = write { setFact(UNTOLD, json.encodeToString(untold - told)) }

    /** What the person has been told of, or could see, when the app was closed. No notification is needed for that. */
    var known: Set<String>
        get() = fact(KNOWN)?.let { decoded(SetSerializer(String.serializer()), it) }.orEmpty()
        set(value) = write { setFact(KNOWN, json.encodeToString(value)) }

    val unreadLists: List<String>
        get() = unread(Kind.LIST)

    val unreadHouseholds: List<String>
        get() = unread(Kind.HOUSEHOLD)

    val unreadPantries: List<String>
        get() = unread(Kind.PANTRY)

    fun lists(): List<ListSummary> = all(Kind.LIST, ListSummary.serializer())

    fun households(): List<Household> = all(Kind.HOUSEHOLD, Household.serializer())

    /** The latest first. */
    fun notices(): List<Notice> = all(Kind.NOTICE, Notice.serializer()).sortedByDescending { it.at }

    fun list(id: String): ListSummary? = one(Kind.LIST, id, ListSummary.serializer())

    fun items(listId: String): List<Item> =
        bodiesIn(Kind.ITEM, listId).mapNotNull { decoded(Item.serializer(), it) }

    /** False for a list that is known, but where what is on it has not come yet. */
    fun hasRead(listId: String): Boolean = isHeld(Kind.SECTIONS, listId)

    /** Null until the pantry has been read. */
    fun things(householdId: String): Things? = together {
        pantries[householdId] ?: Kind.PANTRY.takeIf { isHeld(it, householdId) }?.let {
            Things(bodiesIn(Kind.THING, householdId).mapNotNull { decoded(Thing.serializer(), it) })
                .also { pantries[householdId] = it }
        }
    }

    fun thing(id: String): Thing? = households().firstNotNullOfOrNull { things(it.id)?.all?.thingWithId(id) }

    fun household(id: String): Household? = one(Kind.HOUSEHOLD, id, Household.serializer())

    /** The recipes that have been opened here, the latest first. */
    fun recipes(): List<Recipe> = opened().map { it.recipe }

    fun recipe(sourceId: String, recipeId: String): Recipe? =
        one(Kind.RECIPE, recipeKey(sourceId, recipeId), OpenedRecipe.serializer())?.recipe

    fun haveOpened(recipe: Recipe, now: Instant) = write {
        val (id, sourceId) = recipe.recipe
        val body = json.encodeToString(OpenedRecipe.serializer(), OpenedRecipe(now.toString(), recipe))
        save(Kind.RECIPE, recipeKey(sourceId, id), sourceId, 0, body)
        opened().drop(MOST_RECIPES).forEach { (_, old) ->
            forget(Kind.RECIPE, recipeKey(old.recipe.sourceId, old.recipe.id))
        }
    }

    /** It is no longer there, or no longer theirs to see. */
    fun recipeGone(sourceId: String, recipeId: String) = write { forget(Kind.RECIPE, recipeKey(sourceId, recipeId)) }

    /** What came from other sources than [connected] is forgotten. */
    fun keepRecipesOf(connected: Set<String>) {
        val gone = recipes().filterNot { it.recipe.sourceId in connected }
        if (gone.isNotEmpty()) {
            write { gone.forEach { forget(Kind.RECIPE, recipeKey(it.recipe.sourceId, it.recipe.id)) } }
        }
    }

    private fun opened(): List<OpenedRecipe> =
        all(Kind.RECIPE, OpenedRecipe.serializer()).sortedByDescending { instantOf(it.at) }

    private fun recipeKey(sourceId: String, recipeId: String): String = "$sourceId $recipeId"

    fun sections(listId: String): List<Section> {
        val household = list(listId)?.householdId?.let(::household)

        return household?.sections ?: one(Kind.SECTIONS, listId, ListSerializer(Section.serializer())).orEmpty()
    }

    fun labels(listId: String): List<Label> {
        val household = list(listId)?.householdId?.let(::household)

        return household?.labels ?: one(Kind.LABELS, listId, ListSerializer(Label.serializer())).orEmpty()
    }

    fun chooseHousehold(id: String) {
        if (chosenHousehold != id) write { setFact(CHOSEN, id) }
    }

    /** The list that things are added to from the household's pantry. */
    fun listToAddTo(householdId: String): String? = fact("$ADDS_TO $householdId")

    fun chooseListToAddTo(householdId: String, listId: String) {
        if (listToAddTo(householdId) != listId) write { setFact("$ADDS_TO $householdId", listId) }
    }

    internal fun trip(listId: String): Trip? = fact("$SHOPPING $listId")?.let { decoded(Trip.serializer(), it) }

    internal fun keepTrip(listId: String, trip: Trip?) = write { saveTrip(listId, trip) }

    /** No screen shows when a list was touched. */
    internal fun keepTouched(listId: String, trip: Trip) = together { saveTrip(listId, trip) }

    private fun saveTrip(listId: String, trip: Trip?) {
        val name = "$SHOPPING $listId"
        if (trip == null) forgetFact(name) else setFact(name, json.encodeToString(Trip.serializer(), trip))
    }

    /** Whether the person has seen how shopping works. */
    val knowsShopping: Boolean
        get() = fact(HINTED) == YES

    fun haveShownShopping() {
        if (!knowsShopping) write { setFact(HINTED, YES) }
    }

    /** Written down only when it is new, since that has every screen read again. */
    fun belongsTo(me: Me) {
        val told = mapOf(
            PERSON_ID to me.id,
            PERSON_NAME to me.name,
            PERSON_PICTURE to me.picture.orEmpty(),
            LANGUAGE to me.language.tag,
            IS_OWN_LANGUAGE to if (me.language.isTheirOwn) YES else "",
        )
        if (told.all { (name, value) -> fact(name) == value }) return
        write {
            if (person?.id != me.id) forget()
            told.forEach(::setFact)
        }
    }

    fun clear() = write { forget() }

    /**
     * Starts reading everything again. What is here is shown meanwhile, and [seen] stays what goes with it. The numbers
     * of a server that was restored from a backup start over, so nothing here may count as newer than what is read.
     */
    fun startReading(from: Long? = null) = write {
        if (from != null && from < seen) {
            setFact(SEEN, "0")
            sql.run("update waiting set seen = 0")
        }
        sql.run("update held set seq = 0")
        sql.run("delete from unread")
        listOf(READ_BY, READING_FROM, LAST_READ).forEach(::forgetFact)
        from?.let { listOf(READING_FROM, LAST_READ).forEach { name -> setFact(name, it.toString()) } }
        setFact(READING_BY, app)
    }

    /** A list or a household that was gone may have come back since. */
    fun goOnReading() = write {
        for (kind in listOf(Kind.LIST, Kind.PANTRY)) {
            sql.run(
                "delete from unread where kind = ? and id not in (select id from held where kind = ?)",
                kind.name,
                kind.name,
            )
        }
    }

    fun take(all: List<ListSummary>, households: List<Household>) = write {
        val ids = all.map { it.id }.toSet()
        lists().map { it.id }.filterNot { it in ids }.forEach(::forgetList)
        val homes = households.map { it.id }.toSet()
        households().map { it.id }.filterNot { it in homes }.forEach(::forgetHousehold)
        households.forEach {
            saveHousehold(it)
            markUnread(Kind.PANTRY, it.id)
        }
        all.forEach {
            saveList(it)
            markUnread(Kind.LIST, it.id)
        }
    }

    fun takeNotices(all: List<Notice>) = write {
        sql.run("delete from held where kind = ?", Kind.NOTICE.name)
        all.forEach(::saveNotice)
    }

    /** Not written down each time, since that has every screen read again. */
    fun haveCaughtUp(now: Instant) {
        val before = readAt
        if (before == null || Duration.between(before, now).abs() >= often) write { setFact(READ_AT, now.toString()) }
    }

    fun haveReadAll() = write {
        fact(READING_FROM)?.let { setFact(SEEN, it) }
        sql.run("delete from unread")
        listOf(READING_FROM, LAST_READ, READING_BY).forEach(::forgetFact)
        setFact(READ_BY, app)
    }

    fun take(read: ShoppingList) = write {
        val id = read.list.id
        startOverIfOlder(read.seen)
        saveList(read.list)
        save(Kind.SECTIONS, id, id, read.seen, json.encodeToString(ListSerializer(Section.serializer()), read.sections))
        save(Kind.LABELS, id, id, read.seen, json.encodeToString(ListSerializer(Label.serializer()), read.labels.orEmpty()))
        val there = read.items.map { it.id }.toSet()
        idsUpTo(Kind.ITEM, id, read.seen).filterNot { it in there }.forEach(::forgetItem)
        read.items.forEach(::saveItem)
        haveRead(Kind.LIST, id)
        noteReading(read.seen)
    }

    fun take(read: Pantry) = write {
        val id = read.householdId
        startOverIfOlder(read.seen)
        save(Kind.PANTRY, id, id, read.seen, "")
        val there = read.things.map { it.id }.toSet()
        idsUpTo(Kind.THING, id, read.seen).filterNot { it in there }.forEach { forget(Kind.THING, it) }
        read.things.forEach(::saveThing)
        pantries.remove(id)
        haveRead(Kind.PANTRY, id)
        noteReading(read.seen)
    }

    fun take(list: ListSummary) = write { if (knowsList(list.id)) saveList(list) }

    fun take(household: Household) = write {
        saveHousehold(household)
        forgetUnread(Kind.HOUSEHOLD, household.id)
    }

    /** What was answered to a change may be older than what has been read since, so it is shown now and read again. */
    fun show(household: Household) = write {
        saveHousehold(household)
        mark(Kind.HOUSEHOLD, household.id, done = 0)
    }

    fun take(changes: List<Change>) = write { changes.forEach(::takeOne) }

    /** Only when all of it is here, since what is done from now on says that it was known. */
    fun haveSeen(upTo: Long) = write { if (upTo > seen) setFact(SEEN, upTo.toString()) }

    fun listGone(id: String) = write {
        forgetList(id)
        haveRead(Kind.LIST, id)
    }

    fun noticeGone(id: String) = write { forget(Kind.NOTICE, id) }

    fun householdGone(id: String) = write {
        forgetHousehold(id)
        haveRead(Kind.PANTRY, id)
    }

    internal fun <Result> together(read: () -> Result): Result = sql.together(read)

    internal fun <Result> write(work: () -> Result): Result {
        val result = try {
            sql.together(work)
        } catch (failure: Throwable) {
            pantries.clear()
            throw failure
        }
        times.update { it + 1 }

        return result
    }

    private fun takeOne(change: Change) {
        when (change.kind) {
            ChangeKind.ITEM -> change.item?.let { if (knowsList(it.listId)) saveItem(it) }
            ChangeKind.LIST -> change.list?.let { if (knowsList(it.id)) saveList(it) }
            ChangeKind.LIST_ADDED -> {
                change.list?.let(::saveList)
                mark(Kind.LIST, change.id, done = 0)
            }

            ChangeKind.LIST_GONE -> forgetList(change.id)
            ChangeKind.HOUSEHOLD -> change.household?.let(::saveHousehold)
            ChangeKind.HOUSEHOLD_ADDED -> {
                mark(Kind.HOUSEHOLD, change.id, done = 0)
                mark(Kind.PANTRY, change.id, done = 0)
            }

            ChangeKind.HOUSEHOLD_GONE -> forgetHousehold(change.id)
            ChangeKind.NOTICE -> change.notice?.let(::saveNotice) ?: forget(Kind.NOTICE, change.id)
            ChangeKind.THING -> change.thing?.let { if (isHeld(Kind.PANTRY, it.householdId)) saveThing(it) }
            ChangeKind.UNKNOWN_DEFAULT_OPEN_API -> Unit
        }
    }

    private fun knowsList(id: String): Boolean = isHeld(Kind.LIST, id)

    private fun isHeld(kind: Kind, id: String): Boolean =
        sql.read("select 1 from held where kind = ? and id = ?", kind.name, id) { it.number(0) }.isNotEmpty()

    private fun unread(kind: Kind): List<String> =
        sql.read("select id from unread where kind = ? and done = 0 order by id", kind.name) { it.text(0).orEmpty() }

    private fun mark(kind: Kind, id: String, done: Long) =
        sql.run("insert or replace into unread (kind, id, done) values (?, ?, ?)", kind.name, id, done)

    private fun markUnread(kind: Kind, id: String) =
        sql.run("insert or ignore into unread (kind, id, done) values (?, ?, 0)", kind.name, id)

    private fun forgetUnread(kind: Kind, id: String) =
        sql.run("delete from unread where kind = ? and id = ?", kind.name, id)

    private fun idsUpTo(kind: Kind, listId: String, seq: Long): List<String> =
        sql.read("select id from held where kind = ? and list_id = ? and seq <= ?", kind.name, listId, seq) {
            it.text(0).orEmpty()
        }

    private fun bodiesIn(kind: Kind, listId: String): List<String> =
        sql.read("select body from held where kind = ? and list_id = ?", kind.name, listId) { it.text(0).orEmpty() }

    private fun startOverIfOlder(readSeen: Long) {
        if (!isComplete && readSeen < (fact(LAST_READ)?.toLong() ?: seen)) startReading(readSeen)
    }

    private fun noteReading(readSeen: Long) {
        if (isComplete) return
        if (fact(READING_FROM) == null) setFact(READING_FROM, readSeen.toString())
        setFact(LAST_READ, readSeen.toString())
    }

    private fun saveItem(item: Item) {
        item.alsoIds.forEach(::forgetItem)
        save(Kind.ITEM, item.id, item.listId, item.seq, json.encodeToString(Item.serializer(), item))
    }

    private fun saveThing(thing: Thing) {
        pantries.remove(thing.householdId)
        thing.alsoIds.forEach { forget(Kind.THING, it) }
        save(Kind.THING, thing.id, thing.householdId, thing.seq, json.encodeToString(Thing.serializer(), thing))
    }

    private fun saveList(list: ListSummary) =
        save(Kind.LIST, list.id, list.id, list.seq, json.encodeToString(ListSummary.serializer(), list))

    private fun saveHousehold(household: Household) =
        save(Kind.HOUSEHOLD, household.id, null, 0, json.encodeToString(Household.serializer(), household))

    private fun saveNotice(notice: Notice) =
        save(Kind.NOTICE, notice.id, null, 0, json.encodeToString(Notice.serializer(), notice))

    private fun save(kind: Kind, id: String, listId: String?, seq: Long, body: String) = sql.run(
        """
        insert or replace into held (kind, id, list_id, seq, body)
        select ?, ?, ?, ?, ? where not exists (select 1 from held where kind = ? and id = ? and seq > ?)
        """,
        kind.name,
        id,
        listId,
        seq,
        body,
        kind.name,
        id,
        seq,
    )

    private fun haveRead(kind: Kind, id: String) =
        if (isComplete) forgetUnread(kind, id) else mark(kind, id, done = 1)

    private fun forgetItem(id: String) = forget(Kind.ITEM, id)

    private fun forgetList(id: String) {
        sql.run("delete from held where list_id = ?", id)
        forgetUnread(Kind.LIST, id)
    }

    private fun forgetHousehold(id: String) {
        pantries.remove(id)
        forget(Kind.HOUSEHOLD, id)
        forget(Kind.PANTRY, id)
        sql.run("delete from held where kind = ? and list_id = ?", Kind.THING.name, id)
        forgetUnread(Kind.HOUSEHOLD, id)
        forgetUnread(Kind.PANTRY, id)
    }

    private fun forget(kind: Kind, id: String) = sql.run("delete from held where kind = ? and id = ?", kind.name, id)

    private fun forget() {
        pantries.clear()
        listOf("held", "unread", "waiting", "fact").forEach { sql.run("delete from $it") }
    }

    private fun fact(name: String): String? =
        sql.read("select value from fact where name = ?", name) { it.text(0) }.firstOrNull()

    private fun setFact(name: String, value: String) =
        sql.run("insert or replace into fact (name, value) values (?, ?)", name, value)

    private fun forgetFact(name: String) = sql.run("delete from fact where name = ?", name)

    private fun <One> all(kind: Kind, serializer: KSerializer<One>): List<One> =
        sql.read("select body from held where kind = ? order by id", kind.name) { it.text(0).orEmpty() }
            .mapNotNull { decoded(serializer, it) }

    private fun <One> one(kind: Kind, id: String, serializer: KSerializer<One>): One? =
        sql.read("select body from held where kind = ? and id = ?", kind.name, id) { it.text(0).orEmpty() }
            .firstNotNullOfOrNull { decoded(serializer, it) }

    private fun <One> decoded(serializer: KSerializer<One>, body: String): One? = try {
        lenient.decodeFromString(serializer, body)
    } catch (_: SerializationException) {
        null
    }
}
