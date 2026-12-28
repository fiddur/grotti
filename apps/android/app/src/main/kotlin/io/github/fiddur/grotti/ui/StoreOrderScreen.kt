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
import io.github.fiddur.grotti.api.models.Household
import io.github.fiddur.grotti.api.models.Section
import io.github.fiddur.grotti.api.models.SectionInput
import io.github.fiddur.grotti.api.models.SetStoreOrderInput
import io.github.fiddur.grotti.core.indexAmong
import io.github.fiddur.grotti.core.insisting

/** What the sections become, from those that the server has now. Null when what it is about is gone. */
private typealias Change = (List<SectionInput>) -> List<SectionInput>?

@Composable
private fun List<Section>.sorted(): List<Sorted> = map { Sorted(it.id, sectionText(it.name)) }

private fun Section.asInput() = SectionInput(name, id)

private fun placed(order: List<String>, moved: String): Change = { sections ->
    sections.find { it.id == moved }?.let { one ->
        val others = sections - one
        val to = indexAmong(sections.mapNotNull { it.id }, order, moved)

        others.take(to) + one + others.drop(to)
    }
}

private class Ordering(val isBusy: Boolean, val problem: String?, val change: (Change) -> Unit)

/** The answer to what is gone is the household as it is now, so the page then shows that. */
@Composable
private fun ordering(account: Account, householdId: String, onDone: () -> Unit = {}): Ordering {
    val gone = stringResource(R.string.ask_gone)
    var problem by rememberSaveable { mutableStateOf<String?>(null) }
    val asking = asking<Boolean>(account) { wasThere -> if (wasThere) onDone() else problem = gone }

    return Ordering(asking.isBusy, asking.problem ?: problem) { change ->
        problem = null
        asking.ask {
            insisting {
                val now = households.getHousehold(householdId)
                val before = now.sections.map { it.asInput() }
                val sections = change(before)
                val saved = sections?.let { households.setStoreOrder(householdId, SetStoreOrderInput(it, before)) }
                account.sync.put { show(saved ?: now) }

                saved != null
            }
        }
    }
}

@Composable
fun StoreOrderScreen(account: Account, householdId: String, ways: Ways) {
    val household = household(account, householdId)
    val ordering = ordering(account, householdId)
    val isRun = household?.isRun == true
    val canChange = isRun && isOn(account)
    val open = { id: String? -> ways.open(SettingsPage.OneSection(householdId, id)) }

    ScrolledPage(
        stringResource(R.string.store_order),
        ways.back,
        household?.name.orEmpty(),
        bottom = if (isRun) {
            {
                MainButton(
                    stringResource(R.string.add_section),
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
        Intro(stringResource(R.string.store_order_text))
        Sortable(
            household?.sections.orEmpty().sorted(),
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
fun SectionScreen(account: Account, householdId: String, sectionId: String?, onBack: () -> Unit) {
    val household = household(account, householdId) ?: return
    val section = household.sections.find { it.id == sectionId }

    ScrolledPage(section?.let { sectionText(it.name) } ?: stringResource(R.string.add_section), onBack, household.name) {
        when {
            sectionId != null && section == null -> Intro(stringResource(R.string.ask_gone))
            else -> SectionForm(account, household, section, onBack)
        }
    }
}

@Composable
private fun SectionForm(account: Account, household: Household, section: Section?, onDone: () -> Unit) {
    val shown = section?.let { sectionText(it.name) }.orEmpty()
    val before = rememberSaveable { shown }
    var name by rememberSaveable { mutableStateOf(before) }
    val saving = ordering(account, household.id, onDone)
    val moving = ordering(account, household.id)
    val canChange = household.isRun && isOn(account) && !saving.isBusy && !moving.isBusy
    val save = {
        val written = name.trim()
        when {
            !canChange || written.isEmpty() -> Unit

            section == null -> saving.change { it + SectionInput(written) }

            written == before -> onDone()

            else -> saving.change { sections ->
                sections.map { if (it.id == section.id) it.copy(name = written) else it }
                    .takeIf { all -> all.any { it.id == section.id } }
            }
        }
    }

    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Field(name, { name = it }, Modifier.fillMaxWidth(), label = stringResource(R.string.section_name), onEnter = save)
        saving.problem?.let { Problem(it) }
        MainButton(
            stringResource(if (section == null) R.string.add else R.string.save),
            save,
            Modifier.fillMaxWidth(),
            enabled = canChange && name.isNotBlank(),
        )
        if (section != null) {
            MoveButtons(household.sections.sorted(), section.id, canChange) { order, moved -> moving.change(placed(order, moved)) }
            moving.problem?.let { Problem(it) }
            PlainButton(
                stringResource(R.string.remove_section),
                { saving.change { sections -> sections.filterNot { it.id == section.id }.takeIf { it != sections } } },
                Modifier.fillMaxWidth(),
                enabled = canChange,
            )
            Hint(stringResource(R.string.remove_section_text))
        }
        NeedsConnection(account)
    }
}
