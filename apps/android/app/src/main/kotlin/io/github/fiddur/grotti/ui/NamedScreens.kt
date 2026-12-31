package io.github.fiddur.grotti.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.api.models.Household
import io.github.fiddur.grotti.api.models.LabelInput
import io.github.fiddur.grotti.api.models.SectionInput
import io.github.fiddur.grotti.api.models.SetLabelsInput
import io.github.fiddur.grotti.api.models.SetStoreOrderInput
import io.github.fiddur.grotti.core.indexAmong
import io.github.fiddur.grotti.core.insisting
import io.github.fiddur.grotti.core.labelsIn
import io.github.fiddur.grotti.core.langNamed

class Named(val name: String, val id: String? = null, val emoji: String? = null)

/** What the named ones become, from those that the server has now. Null when what it is about is gone. */
private typealias Change = (List<Named>) -> List<Named>?

/** What a household gives names and puts in order. The web has the same in household/named.tsx. */
private class Kind(
    val title: Int,
    val text: Int,
    val add: Int,
    val name: Int,
    val remove: Int,
    val removeText: Int,
    val longest: Int,
    val shown: @Composable (Household) -> List<Named>,
    val read: (Household) -> List<Named>,
    val write: suspend Grotti.(householdId: String, now: List<Named>, before: List<Named>) -> Household,
    val pageOf: (householdId: String, id: String?) -> SettingsPage,
    val hasEmoji: Boolean = false,
)

private val sections = Kind(
    R.string.store_order,
    R.string.store_order_text,
    R.string.add_section,
    R.string.section_name,
    R.string.remove_section,
    R.string.remove_section_text,
    longest = 200,
    shown = { household -> shownSections(household.sections).map { Named(it.name, it.id) } },
    read = { household -> household.sections.map { Named(it.name, it.id) } },
    write = { householdId, now, before ->
        val input = { all: List<Named> -> all.map { SectionInput(it.name, it.id) } }
        households.setStoreOrder(householdId, SetStoreOrderInput(input(now), input(before)))
    },
    pageOf = SettingsPage::OneSection,
)

private val labels = Kind(
    R.string.labels,
    R.string.labels_text,
    R.string.add_label,
    R.string.label_name,
    R.string.remove_label,
    R.string.remove_label_text,
    longest = 40,
    shown = { household ->
        labelsIn(langNamed(stringResource(R.string.language_tag)), household.labels.orEmpty())
            .map { Named(it.name, it.id, it.emoji) }
    },
    read = { household -> household.labels.orEmpty().map { Named(it.name, it.id, it.emoji) } },
    write = { householdId, now, before ->
        val input = { all: List<Named> -> all.map { LabelInput(it.name, it.emoji, it.id) } }
        households.setLabels(householdId, SetLabelsInput(input(now), input(before)))
    },
    pageOf = SettingsPage::OneLabel,
    hasEmoji = true,
)

@Composable
fun StoreOrderScreen(account: Account, householdId: String, ways: Ways) = NamedInOrder(account, sections, householdId, ways)

@Composable
fun SectionScreen(account: Account, householdId: String, sectionId: String?, onBack: () -> Unit) =
    OneNamed(account, sections, householdId, sectionId, onBack)

@Composable
fun LabelsScreen(account: Account, householdId: String, ways: Ways) = NamedInOrder(account, labels, householdId, ways)

@Composable
fun LabelScreen(account: Account, householdId: String, labelId: String?, onBack: () -> Unit) =
    OneNamed(account, labels, householdId, labelId, onBack)

private fun List<Named>.sorted(): List<Sorted> = mapNotNull { one -> one.id?.let { Sorted(it, one.name, one.emoji) } }

private fun placed(order: List<String>, moved: String): Change = { all ->
    all.find { it.id == moved }?.let { one ->
        val others = all - one
        val to = indexAmong(all.mapNotNull { it.id }, order, moved)

        others.take(to) + one + others.drop(to)
    }
}

private class Ordering(val isBusy: Boolean, val problem: String?, val change: (Change) -> Unit)

/** The answer to what is gone is the household as it is now, so the page then shows that. */
@Composable
private fun ordering(account: Account, kind: Kind, householdId: String, onDone: () -> Unit = {}): Ordering {
    val gone = stringResource(R.string.ask_gone)
    var problem by rememberSaveable { mutableStateOf<String?>(null) }
    val asking = asking<Boolean>(account) { wasThere -> if (wasThere) onDone() else problem = gone }

    return Ordering(asking.isBusy, asking.problem ?: problem) { change ->
        problem = null
        asking.ask ask@{
            insisting {
                val now = households.getHousehold(householdId)
                val before = kind.read(now)
                val saved = change(before)?.let { kind.write(this@ask, householdId, it, before) }
                account.sync.put { show(saved ?: now) }

                saved != null
            }
        }
    }
}

@Composable
private fun NamedInOrder(account: Account, kind: Kind, householdId: String, ways: Ways) {
    val household = household(account, householdId)
    val ordering = ordering(account, kind, householdId)
    val isRun = household?.isRun == true
    val canChange = isRun && isOn(account)
    val open = { id: String? -> ways.open(kind.pageOf(householdId, id)) }

    ScrolledPage(
        stringResource(kind.title),
        ways.back,
        household?.name.orEmpty(),
        bottom = if (isRun) {
            {
                MainButton(
                    stringResource(kind.add),
                    { open(null) },
                    Modifier.fillMaxWidth(),
                    enabled = canChange,
                    icon = Icons.plus,
                )
            }
        } else {
            null
        },
    ) {
        Intro(stringResource(kind.text))
        Sortable(
            household?.let { kind.shown(it) }.orEmpty().sorted(),
            ordering.problem,
            onOpen = if (isRun) open else null,
            onOrder = { order: List<String>, moved: String -> ordering.change(placed(order, moved)) }
                .takeIf { canChange && !ordering.isBusy },
        )
        ordering.problem?.let { Problem(it) }
        if (isRun) NeedsConnection(account)
    }
}

@Composable
private fun OneNamed(account: Account, kind: Kind, householdId: String, id: String?, onBack: () -> Unit) {
    val household = household(account, householdId) ?: return
    val named = kind.shown(household).find { it.id == id }

    ScrolledPage(named?.name ?: stringResource(kind.add), onBack, household.name) {
        when {
            id != null && named == null -> Intro(stringResource(R.string.ask_gone))
            else -> NamedForm(account, kind, household, named, onBack)
        }
    }
}

@Composable
private fun NamedForm(account: Account, kind: Kind, household: Household, named: Named?, onDone: () -> Unit) {
    val before = rememberSaveable { named?.name.orEmpty() }
    val emojiBefore by rememberSaveable { mutableStateOf(named?.emoji) }
    var name by rememberSaveable { mutableStateOf(before) }
    var emoji by rememberSaveable { mutableStateOf(emojiBefore) }
    val saving = ordering(account, kind, household.id, onDone)
    val moving = ordering(account, kind, household.id)
    val canChange = household.isRun && isOn(account) && !saving.isBusy && !moving.isBusy
    val save = {
        val written = name.trim()
        when {
            !canChange || written.isEmpty() -> Unit

            named == null -> saving.change { it + Named(written, emoji = emoji) }

            written == before && emoji == emojiBefore -> onDone()

            else -> saving.change { all ->
                val changed = { one: Named ->
                    Named(
                        if (written == before) one.name else written,
                        one.id,
                        if (emoji == emojiBefore) one.emoji else emoji,
                    )
                }

                all.map { if (it.id == named.id) changed(it) else it }.takeIf { all.any { it.id == named.id } }
            }
        }
    }

    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Field(
            name,
            { name = it },
            Modifier.fillMaxWidth(),
            label = stringResource(kind.name),
            longest = kind.longest,
            onEnter = save,
        )
        if (kind.hasEmoji) EmojiChoice(emoji) { emoji = it }
        saving.problem?.let { Problem(it) }
        MainButton(
            stringResource(if (named == null) R.string.add else R.string.save),
            save,
            Modifier.fillMaxWidth(),
            enabled = canChange && name.isNotBlank(),
        )
        if (named?.id != null) {
            MoveButtons(kind.shown(household).sorted(), named.id, canChange) { order, moved -> moving.change(placed(order, moved)) }
            moving.problem?.let { Problem(it) }
            PlainButton(
                stringResource(kind.remove),
                { saving.change { all -> all.filterNot { it.id == named.id }.takeIf { it.size < all.size } } },
                Modifier.fillMaxWidth(),
                enabled = canChange,
            )
            Hint(stringResource(kind.removeText))
        }
        NeedsConnection(account)
    }
}
