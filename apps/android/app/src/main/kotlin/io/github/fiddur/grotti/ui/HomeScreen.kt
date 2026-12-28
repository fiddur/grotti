package io.github.fiddur.grotti.ui

import androidx.annotation.StringRes
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.TextAutoSize
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.Phone
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.SignIn
import io.github.fiddur.grotti.api.models.ListSummary
import io.github.fiddur.grotti.core.Update

private enum class Tab(@param:StringRes val label: Int, val icon: ImageVector) {
    LISTS(R.string.lists, Icons.lists),
    PANTRY(R.string.pantry, Icons.pantry),
    RECIPES(R.string.recipes, Icons.recipes),
    HOUSEHOLD(R.string.household, Icons.household),
}

private val WIDE = 600.dp

@Composable
fun HomeScreen(
    phone: Phone,
    account: Account,
    address: String,
    onThisPhone: () -> Unit,
    onUpdate: () -> Unit,
    onOpen: (ListSummary) -> Unit,
) {
    val signIn by account.signIn.collectAsStateWithLifecycle()
    val asked by phone.asked.collectAsStateWithLifecycle()
    val notNow by phone.notNow.collectAsStateWithLifecycle()
    val overview by account.here(first = account.overview) { readOverview() }
    val lists: @Composable () -> Unit = {
        Column {
            if (signIn == SignIn.ENDED) SignInAgain(phone, account, address)
            UpdateNotice(asked?.update ?: Update.None, notNow, onUpdate, onNotNow = phone::waitWith)
            overview?.let { ListsOverview(account, it, onOpen, Modifier.padding(bottom = 24.dp)) }
        }
    }
    var tab by rememberSaveable { mutableStateOf(Tab.LISTS) }

    BoxWithConstraints(Modifier.fillMaxSize()) {
        if (maxWidth >= WIDE) {
            Row(Modifier.fillMaxSize()) {
                SideTabs(tab, onPick = { tab = it })
                Content(
                    tab,
                    onThisPhone,
                    WindowInsetsSides.Vertical + WindowInsetsSides.End,
                    Modifier.weight(1f),
                    lists,
                )
            }
        } else {
            Column(Modifier.fillMaxSize()) {
                Content(
                    tab,
                    onThisPhone,
                    WindowInsetsSides.Top + WindowInsetsSides.Horizontal,
                    Modifier.weight(1f),
                    lists,
                )
                BottomTabs(tab, onPick = { tab = it })
            }
        }
    }
}

@Composable
private fun Content(
    tab: Tab,
    onThisPhone: () -> Unit,
    sides: WindowInsetsSides,
    modifier: Modifier = Modifier,
    lists: @Composable () -> Unit,
) =
    Column(
        modifier
            .fillMaxWidth()
            .windowInsetsPadding(WindowInsets.safeDrawing.only(sides))
            .verticalScroll(rememberScrollState()),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Row(
            Modifier.widthIn(max = 720.dp).fillMaxWidth().padding(start = 20.dp, top = 6.dp, end = 12.dp, bottom = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                stringResource(tab.label),
                Modifier.weight(1f).semantics { heading() },
                style = Type.title,
            )
            IconButton(onClick = onThisPhone, Modifier.size(48.dp)) {
                Drawing(Icons.phone, label = stringResource(R.string.this_phone), size = 24.dp)
            }
        }
        if (tab == Tab.LISTS) {
            Box(Modifier.widthIn(max = 720.dp).padding(horizontal = 16.dp)) { lists() }
        } else {
            Text(
                stringResource(R.string.not_built),
                Modifier.widthIn(max = 720.dp).fillMaxWidth().padding(horizontal = 20.dp),
                color = colors.textSoft,
            )
        }
    }

@Composable
private fun BottomTabs(chosen: Tab, onPick: (Tab) -> Unit) =
    Column(Modifier.fillMaxWidth().background(colors.surface)) {
        HorizontalDivider(color = colors.line)
        Row(
            Modifier
                .windowInsetsPadding(
                    WindowInsets.safeDrawing.only(WindowInsetsSides.Bottom + WindowInsetsSides.Horizontal),
                )
                .padding(8.dp)
                .selectableGroup(),
        ) {
            Tab.entries.forEach { TabButton(it, it == chosen, onPick, Modifier.weight(1f)) }
        }
    }

@Composable
private fun SideTabs(chosen: Tab, onPick: (Tab) -> Unit) =
    Column(
        Modifier
            .fillMaxHeight()
            .background(colors.surface)
            .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Vertical + WindowInsetsSides.Start))
            .width(104.dp)
            .padding(8.dp)
            .selectableGroup(),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Tab.entries.forEach { TabButton(it, it == chosen, onPick, Modifier.fillMaxWidth()) }
    }

@Composable
private fun TabButton(tab: Tab, chosen: Boolean, onPick: (Tab) -> Unit, modifier: Modifier = Modifier) =
    Column(
        modifier
            .heightIn(min = 56.dp)
            .clip(RoundedCornerShape(10.dp))
            .selectable(selected = chosen, role = Role.Tab, onClick = { onPick(tab) }),
        verticalArrangement = Arrangement.spacedBy(3.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Column(
            Modifier
                .clip(RoundedCornerShape(14.dp))
                .background(if (chosen) colors.accent else Color.Transparent)
                .padding(horizontal = 18.dp, vertical = 3.dp),
        ) {
            Icon(
                tab.icon,
                contentDescription = null,
                modifier = Modifier.size(21.dp),
                tint = if (chosen) colors.onAccent else colors.textSoft,
            )
        }
        Text(
            stringResource(tab.label),
            color = if (chosen) colors.text else colors.textSoft,
            style = if (chosen) Type.tab.copy(fontWeight = FontWeight.Bold) else Type.tab,
            maxLines = 1,
            softWrap = false,
            autoSize = TextAutoSize.StepBased(minFontSize = 6.sp, maxFontSize = Type.tab.fontSize, stepSize = 0.5.sp),
        )
    }
