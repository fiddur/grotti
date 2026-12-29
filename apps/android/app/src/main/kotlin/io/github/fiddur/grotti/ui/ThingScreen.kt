package io.github.fiddur.grotti.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.ToOpen
import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.Lang
import io.github.fiddur.grotti.api.models.LangName
import io.github.fiddur.grotti.api.models.ListSummary
import io.github.fiddur.grotti.api.models.Quantity
import io.github.fiddur.grotti.api.models.Thing
import io.github.fiddur.grotti.core.NewThingDetails
import io.github.fiddur.grotti.core.OnList
import io.github.fiddur.grotti.core.ShownPantry
import io.github.fiddur.grotti.core.WrittenItem
import io.github.fiddur.grotti.core.isIcaName
import io.github.fiddur.grotti.core.listFor
import io.github.fiddur.grotti.core.nameKey
import io.github.fiddur.grotti.core.namesAfter
import io.github.fiddur.grotti.core.namesBeside
import io.github.fiddur.grotti.core.namesIn
import io.github.fiddur.grotti.core.namesToAskFor
import io.github.fiddur.grotti.core.ofHousehold
import io.github.fiddur.grotti.core.readNumber
import io.github.fiddur.grotti.core.readQuantity
import io.github.fiddur.grotti.core.showQuantities

private data class OpenThing(
    val shown: ShownPantry?,
    val thing: Thing?,
    val onLists: List<OnList>,
    val lists: List<ListSummary>,
    val addsTo: String?,
    val me: Author?,
    val hasRead: Boolean,
)

private fun Account.openThing(thingId: String): OpenThing {
    val shown = lists.pantry.with(thingId)
    val thing = shown?.thing(thingId)
    val householdId = shown?.household?.id

    return OpenThing(
        shown,
        thing,
        if (householdId == null || thing == null) emptyList() else lists.pantry.toBuy(householdId)[thing.id].orEmpty(),
        householdId?.let { copy.lists().ofHousehold(it) }.orEmpty(),
        householdId?.let(copy::listToAddTo),
        me,
        copy.isComplete && copy.unreadPantries.isEmpty(),
    )
}

/** Where a thing leads. */
class FromThing(val onDetails: () -> Unit, val onMerge: () -> Unit, val onItem: (ToOpen) -> Unit, val onBack: () -> Unit)

@Composable
fun ThingScreen(account: Account, thingId: String, lead: FromThing) {
    val found by account.here(thingId) { openThing(thingId) }
    val open = found ?: return
    val shown = open.shown
    val thing = open.thing
    val make = making(account)
    val isLate = isDrawn()

    LaunchedEffect(shown?.household?.id) { shown?.let { account.chooseHousehold(it.household.id) } }

    if (shown == null || thing == null) {
        ScrolledPage(stringResource(R.string.pantry), lead.onBack) {
            val gone = shown?.gone(thingId)
            val button = Modifier.fillMaxWidth().missedWhenPushed(isLate)

            when {
                gone != null -> {
                    Text(stringResource(R.string.thing_gone, gone.name), style = Type.heading)
                    MainButton(stringResource(R.string.bring_back), { make { pantry.bringBack(gone.id) } }, button)
                    PlainButton(stringResource(R.string.back_to_pantry), lead.onBack, button)
                }

                open.hasRead -> {
                    Text(stringResource(R.string.thing_unknown), style = Type.heading)
                    Intro(stringResource(R.string.thing_gone_text))
                }

                else -> Text(readingText(account), color = colors.textSoft)
            }
        }
        return
    }

    val showing = showing(shown.household.measures)
    val now = nowFor(thing)
    val kept = thing.kept
    var isAdding by rememberSaveable { mutableStateOf(false) }
    var isAskingMore by rememberSaveable { mutableStateOf(false) }

    FullPage(bottom = { NewComment { text -> make { pantry.comment(thing.id, text) } } }) {
        PageHeader(thing.name, howItIs(shown, thing, showing), lead.onBack) {
            IconAction(Icons.more, stringResource(R.string.more_about_thing, thing.name), { isAskingMore = true })
        }
        Column(
            Modifier.verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            if (kept != null) {
                Box(Modifier.missedWhenPushed(isLate)) {
                    KeptCard(
                        kept,
                        now,
                        stringResource(R.string.kept_everyone_pantry),
                        tell = { textOf(it, thing, shown, open.me, showing) },
                    ) { keep -> make { pantry.resolveKept(thing.id, keep) } }
                }
            }
            About(thing)
            Row(
                Modifier.missedWhenPushed(isLate).height(IntrinsicSize.Min),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                val tall = Modifier.fillMaxHeight()
                PlainButton(stringResource(R.string.name_and_more), lead.onDetails, tall.weight(1f).heightIn(min = 54.dp))
                if (open.lists.isNotEmpty()) {
                    MainButton(stringResource(R.string.add_to_a_list), { isAdding = true }, tall.weight(1.25f), icon = Icons.plus)
                }
            }
            if (open.onLists.isNotEmpty()) {
                Box(Modifier.missedWhenPushed(isLate)) {
                    ChangingRows(open.onLists, { it.item.id }) { (list, item) ->
                        GoTo(
                            Icons.lists,
                            stringResource(R.string.on_lists, list.name),
                            showQuantities(item.total, showing).ifEmpty { null },
                        ) { lead.onItem(ToOpen.OnList(list.id, item.id)) }
                    }
                }
            }
            Stocks(shown, thing, open.me, now, showing, make)
            Box(Modifier.missedWhenPushed()) {
                Comments(thing.comments, stringResource(R.string.no_thing_comments), open.me, now) { make { deleteComment(it) } }
            }
        }
    }
    if (isAskingMore) {
        val close = { isAskingMore = false }

        Sheet(close) {
            More(
                thing,
                onMerge = {
                    close()
                    lead.onMerge()
                },
                onRemove = {
                    close()
                    make { pantry.remove(thing.id) }
                },
            )
        }
    }
    if (isAdding && open.lists.isNotEmpty()) {
        ToList(
            open.lists,
            open.lists.listFor(open.addsTo)?.id,
            onAdd = { listId, amount ->
                make {
                    account.copy.chooseListToAddTo(shown.household.id, listId)
                    add(listId, WrittenItem(thing.name, amount?.amount, amount?.unit), thing.id)
                }
            },
            onClose = { isAdding = false },
        )
    }
}

@Composable
private fun More(thing: Thing, onMerge: () -> Unit, onRemove: () -> Unit) = Column {
    Title(thing.name, Modifier.padding(start = 20.dp, end = 20.dp, bottom = 10.dp))
    GoTo(Icons.merge, stringResource(R.string.merge), stringResource(R.string.merge_thing_text), onMerge)
    HorizontalDivider(color = colors.line)
    Line(
        Icons.trash,
        stringResource(R.string.remove_thing, thing.name),
        stringResource(R.string.remove_thing_text),
        isWarning = true,
        onClick = onRemove,
    )
}

@Composable
private fun About(thing: Thing) {
    val others = thing.namesBeside.filter { nameKey(it) != nameKey(thing.name) }
    val about = listOfNotNull(
        if (others.isEmpty()) null else stringResource(R.string.also_called, others.joinToString()),
        if (thing.alwaysAtHome) "${stringResource(R.string.always_at_home)}." else null,
    )

    if (about.isNotEmpty()) Text(about.joinToString(" "), Modifier.padding(horizontal = 4.dp), color = colors.textSoft)
    if (thing.note.isNotEmpty()) Text(thing.note, Modifier.padding(horizontal = 4.dp))
}

@Composable
private fun ToList(
    lists: List<ListSummary>,
    first: String?,
    onAdd: (listId: String, amount: Quantity?) -> Unit,
    onClose: () -> Unit,
) {
    var listId by rememberSaveable { mutableStateOf(first ?: lists.first().id) }
    var amount by rememberSaveable { mutableStateOf("") }
    var isWrong by rememberSaveable { mutableStateOf(false) }
    val save = {
        val read = readQuantity(amount)
        if (read == null && amount.isNotBlank()) {
            isWrong = true
        } else {
            onAdd(listId, read)
            onClose()
        }
    }

    FillIn(
        stringResource(R.string.add_to_a_list),
        stringResource(R.string.add),
        save,
        onClose,
        problem = if (isWrong) stringResource(R.string.amount_wrong) else null,
        canDo = lists.any { it.id == listId },
    ) {
        Select(stringResource(R.string.which_list), lists.map { it.id to it.name }, listId, Modifier.fillMaxWidth()) { listId = it }
        Field(
            amount,
            {
                amount = it
                isWrong = false
            },
            Modifier.fillMaxWidth(),
            label = stringResource(R.string.amount),
            longest = LONGEST_AMOUNT,
            onEnter = save,
        )
    }
}

@Composable
fun ThingDetailsScreen(account: Account, thingId: String, onBack: () -> Unit) {
    val found by account.here(thingId) { lists.pantry.with(thingId)?.let { it to copy.lists() } }
    val (shown, lists) = found ?: return
    val thing = shown.thing(thingId)
    val make = making(account)

    ScrolledPage(stringResource(R.string.name_and_more), onBack, thing?.name.orEmpty()) {
        if (thing == null) {
            Intro(stringResource(R.string.thing_gone, shown.gone(thingId)?.name.orEmpty()))
        } else {
            Details(account, shown, thing, lists) { change ->
                if (change != null) make { pantry.update(thing.id, change) }
                onBack()
            }
        }
    }
}

private const val NO_SECTION = ""
private const val DENSEST = 3000.0
private const val MOST_NAMES = 30
private const val LONGEST_NAME = 200
private const val LONGEST_NAMES = 1000
private const val LONGEST_NOTE = 2000
private const val LONGEST_WEIGHT = 10

/** Something to write that knows what stood there first, so that only what was changed here is sent. */
private class Written(val before: String, now: MutableState<String>) {
    var now by now
    val isNew: Boolean
        get() = now.trim() != before
}

@Composable
private fun writing(first: String): Written {
    val before = rememberSaveable { first }
    val now = rememberSaveable { mutableStateOf(first) }

    return Written(before, now)
}

@Composable
private fun Details(
    account: Account,
    shown: ShownPantry,
    thing: Thing,
    lists: List<ListSummary>,
    onSave: (NewThingDetails?) -> Unit,
) {
    val name = writing(thing.name)
    val inEach = namesIn.map { lang ->
        lang to writing(thing.langNames.orEmpty().find { it.lang == lang }?.name.orEmpty())
    }
    var asksIn by rememberSaveable { mutableStateOf(thing.namesToAskFor(lists).map { it.lang.value }) }
    val otherNames = writing(thing.otherNames.joinToString())
    val note = writing(thing.note)
    val section = writing(thing.sectionId ?: NO_SECTION)
    val weight = writing(thing.gramsPerDl?.let { showQuantities(listOf(Quantity(it, null)), showing(null)) }.orEmpty())
    val wasAlways = rememberSaveable { thing.alwaysAtHome }
    var isAlways by rememberSaveable { mutableStateOf(wasAlways) }
    var problem by rememberSaveable { mutableStateOf<Int?>(null) }
    val names = namesAfter(thing.otherNames, otherNames.before, otherNames.now)
    val grams = if (weight.now.isBlank()) 0.0 else readNumber(weight.now)
    val save = {
        problem = when {
            weight.isNew && (grams == null || grams > DENSEST) -> R.string.weight_wrong
            names.size > MOST_NAMES -> R.string.too_many_names
            names.any { it.length > LONGEST_NAME } -> R.string.too_long_name
            else -> null
        }
        if (problem == null && name.now.isNotBlank()) {
            val change = NewThingDetails(
                name = name.now.trim().takeIf { name.isNew },
                langNames = inEach.filter { (_, written) -> written.isNew }
                    .map { (lang, written) -> LangName(lang, written.now.trim()) }
                    .ifEmpty { null },
                otherNames = names.takeIf { otherNames.isNew },
                note = note.now.trim().takeIf { note.isNew },
                sectionId = section.now.takeIf { section.isNew },
                gramsPerDl = grams.takeIf { weight.isNew },
                alwaysAtHome = isAlways.takeIf { it != wasAlways },
            )
            onSave(change.takeIf { it != NewThingDetails() })
        }
    }

    Field(name.now, { name.now = it }, Modifier.fillMaxWidth(), label = stringResource(R.string.name), onEnter = save)
    val wereWritten = remember { mutableSetOf<Lang>() }
    inEach.filter { (_, written) -> written.isNew }.mapTo(wereWritten) { (lang) -> lang }
    inEach.filter { (lang) -> lang.value in asksIn }.forEach { (lang, written) ->
        Field(
            written.now,
            { written.now = it },
            Modifier.fillMaxWidth(),
            label = stringResource(R.string.name_in, languageName(lang)),
            longest = LONGEST_NAME,
            onEnter = save,
        )
        if (lang in wereWritten && thing.isIcaName(lang, lists)) {
            Goods(account, if (written.isNew) written.now else "") { written.now = it }
        }
    }
    if (namesIn.any { it.value !in asksIn }) {
        Select(
            stringResource(R.string.add_name_in),
            listOf("" to stringResource(R.string.which_lang)) + languageOptions(namesIn.filter { it.value !in asksIn }),
            "",
            Modifier.fillMaxWidth(),
        ) { if (it.isNotEmpty()) asksIn = asksIn + it }
        Hint(stringResource(R.string.add_name_in_text))
    }
    Field(
        otherNames.now,
        { otherNames.now = it },
        Modifier.fillMaxWidth(),
        label = stringResource(R.string.other_names),
        longest = LONGEST_NAMES,
        below = stringResource(R.string.other_names_text),
        onEnter = save,
    )
    Field(
        note.now,
        { note.now = it },
        Modifier.fillMaxWidth(),
        label = stringResource(R.string.note),
        longest = LONGEST_NOTE,
        onEnter = save,
    )
    Select(
        stringResource(R.string.section),
        listOf(NO_SECTION to stringResource(R.string.no_section)) + shownSections(shown.household.sections).map { it.id to it.name },
        section.now,
        Modifier.fillMaxWidth(),
    ) { section.now = it }
    Field(
        weight.now,
        { weight.now = it },
        Modifier.fillMaxWidth(),
        label = stringResource(R.string.weight_of_dl),
        longest = LONGEST_WEIGHT,
        kind = KeyboardType.Decimal,
        below = stringResource(R.string.weight_of_dl_text),
        onEnter = save,
    )
    if (shown.household.isRun) {
        Rows(
            listOf {
                Toggle(stringResource(R.string.always_at_home), stringResource(R.string.always_at_home_text), isAlways) { isAlways = it }
            },
        )
    }
    problem?.let { Problem(stringResource(it)) }
    MainButton(stringResource(R.string.save), save, Modifier.fillMaxWidth(), enabled = name.now.isNotBlank())
}
