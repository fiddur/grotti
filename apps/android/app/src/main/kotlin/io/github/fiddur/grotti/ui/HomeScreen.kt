package io.github.fiddur.grotti.ui

import android.os.SystemClock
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
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.Phone
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.SignIn
import io.github.fiddur.grotti.ToOpen
import io.github.fiddur.grotti.api.models.RecipeSummary
import io.github.fiddur.grotti.core.Lying
import io.github.fiddur.grotti.core.Update

private enum class Tab(@param:StringRes val label: Int, val icon: ImageVector) {
    LISTS(R.string.lists, Icons.lists),
    PANTRY(R.string.pantry, Icons.pantry),
    RECIPES(R.string.recipes, Icons.recipes),
    HOUSEHOLD(R.string.household, Icons.household),
}

private val WIDE = 600.dp

/** Whether what is told has to be short. */
@Composable
fun isNarrow(): Boolean = with(LocalDensity.current) { LocalWindowInfo.current.containerSize.width.toDp() } < WIDE

private val ABOVE_ACTION = 76.dp

private val SMALLEST_TITLE = 16.sp

/** Where the tabs lead. */
class FromHome(
    val openSettings: (SettingsPage) -> Unit,
    val openPantry: (PantryPage) -> Unit,
    val openList: (listId: String) -> Unit,
    val openItem: (ToOpen) -> Unit,
    val onNew: () -> Unit,
    val onDeleted: () -> Unit,
    val onUpdate: () -> Unit,
)

@Composable
fun HomeScreen(phone: Phone, account: Account, address: String, lead: FromHome) {
    val signIn by account.signIn.collectAsStateWithLifecycle()
    val asked by phone.asked.collectAsStateWithLifecycle()
    val notNow by phone.notNow.collectAsStateWithLifecycle()
    val overview by account.here(first = account.overview) { readOverview() }
    val chosen = overview?.household
    val isComplete = overview?.isComplete == true
    var tab by rememberSaveable { mutableStateOf(Tab.LISTS) }
    var leaving by rememberSaveable { mutableStateOf<String?>(null) }

    val onIca = { lead.openSettings(SettingsPage.MyIca) }

    val header: @Composable (@Composable () -> Unit) -> Unit = { actions ->
        Header(account, { lead.openSettings(SettingsPage.MyAccount) }, actions) {
            val isTitled = tab == Tab.RECIPES || (tab == Tab.PANTRY && overview?.households.orEmpty().size < 2)
            val isBesideActions = tab == Tab.PANTRY

            if (isTitled) {
                Title(stringResource(tab.label), isOneLine = isBesideActions)
            } else {
                HouseholdTitle(account, overview, stringResource(tab.label), isBesideActions)
            }
        }
    }
    val update = asked?.update ?: Update.None
    val told = told(
        tab,
        messages(phone, account, onList = null, lead.openItem, lead.onDeleted, onIca)?.let { all ->
            listOfNotNull(
                if (signIn == SignIn.ENDED) Message("sign in") { SignInAgain(phone, account, address) } else null,
                if (tab == Tab.LISTS && update.isTold(notNow)) {
                    Message("update") { UpdateNotice(update, notNow, lead.onUpdate, onNotNow = phone::waitWith) }
                } else {
                    null
                },
            ) + all
        },
    )
    val covered = remember(tab) { Covered() }
    val lying = remember { Lying(SystemClock::elapsedRealtime) }
    val notices: @Composable () -> Unit = {
        if (told.first.isNotEmpty()) Box(Modifier.padding(bottom = 12.dp)) { Messages(told.first) }
    }
    val lists: @Composable () -> Unit = {
        notices()
        if (isComplete && overview?.households.isNullOrEmpty()) {
            Box(Modifier.missedWhenPushed().padding(bottom = 12.dp)) { StartOrJoin(lead) }
        }
        overview?.let { ListsOverview(account, it, lead.openList, lead.onDeleted, Modifier.missedWhenPushed().padding(bottom = 96.dp)) }
    }
    val household: @Composable () -> Unit = {
        when {
            chosen != null -> HouseholdTab(chosen, overview?.personId, lead) { leaving = chosen.id }
            isComplete -> StartHousehold(phone, account, onDone = {})
            else -> Text(readingText(account), color = colors.textSoft)
        }
    }
    val top: @Composable (@Composable () -> Unit) -> Unit = { actions ->
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            header(actions)
            Column(wide) { notices() }
        }
    }

    val content: @Composable (WindowInsetsSides, Modifier) -> Unit = { sides, modifier ->
        val inside = Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing.only(sides))

        val hasAction = tab == Tab.LISTS && isComplete && overview?.groups.orEmpty().isNotEmpty()

        Box(modifier.missedWhereItLay(lying)) {
            CompositionLocalProvider(LocalCovered provides covered.height) {
                when (tab) {
                    Tab.LISTS -> {
                        Scrolled({ header {} }, inside, covered.height, lists)
                        if (hasAction) {
                            MainAction(
                                stringResource(R.string.new_list),
                                Modifier.align(Alignment.BottomEnd).windowInsetsPadding(WindowInsets.safeDrawing.only(sides)),
                                lead.onNew,
                            )
                        }
                    }

                    Tab.PANTRY -> if (chosen == null) {
                        Scrolled({ header {} }, inside, covered.height) {
                            notices()
                            if (isComplete) NoPantry(lead) else Text(readingText(account), color = colors.textSoft)
                        }
                    } else {
                        val from = FromPantry(lead.openPantry, lead.openSettings, openLists = { tab = Tab.LISTS })

                        PantryTab(phone, account, chosen, from, inside, top)
                    }

                    Tab.RECIPES -> FindRecipes(
                        account,
                        onOpen = { lead.openPantry(PantryPage.OneRecipe(it.sourceId, it.id)) },
                        onByggvir = { lead.openSettings(SettingsPage.MyByggvir) },
                        inside,
                        top = { top {} },
                    )

                    Tab.HOUSEHOLD -> Scrolled({ header {} }, inside, covered.height, household)
                }
            }
            OnTop(
                told.later,
                covered,
                lying,
                Modifier
                    .windowInsetsPadding(WindowInsets.safeDrawing.only(sides))
                    .padding(bottom = if (hasAction) ABOVE_ACTION else 0.dp),
            )
        }
    }

    overview?.households?.find { it.id == leaving }?.let { LeaveHousehold(account, it) { leaving = null } }
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val isWide = maxWidth >= WIDE
        val beside = if (isWide) WindowInsetsSides.Vertical + WindowInsetsSides.End else WindowInsetsSides.Top + WindowInsetsSides.Horizontal

        // One call for both widths, or what is written is lost when the phone is turned.
        Column(Modifier.fillMaxSize()) {
            Row(Modifier.weight(1f)) {
                if (isWide) SideTabs(tab, onPick = { tab = it })
                content(beside, Modifier.weight(1f))
            }
            if (!isWide) BottomTabs(tab, onPick = { tab = it })
        }
    }
}

@Composable
private fun StartOrJoin(lead: FromHome) = Rows(
    listOf {
        GoTo(Icons.household, stringResource(R.string.start_or_join), stringResource(R.string.start_or_join_text)) {
            lead.openSettings(SettingsPage.StartHousehold)
        }
    },
)

@Composable
private fun NoPantry(lead: FromHome) = Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
    Intro(stringResource(R.string.pantry_no_household))
    StartOrJoin(lead)
}

@Composable
private fun Header(account: Account, onAccount: () -> Unit, actions: @Composable () -> Unit, title: @Composable () -> Unit) =
    Row(
        Modifier.widthIn(max = 720.dp).fillMaxWidth().padding(start = 20.dp, top = 6.dp, end = 12.dp, bottom = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.weight(1f)) { title() }
        actions()
        AccountButton(account, onAccount)
    }

@Composable
private fun Scrolled(header: @Composable () -> Unit, modifier: Modifier, covered: Dp, content: @Composable () -> Unit) =
    Column(modifier.verticalScroll(rememberScrollState()), horizontalAlignment = Alignment.CenterHorizontally) {
        header()
        Column(wide.padding(bottom = 24.dp + covered)) { content() }
    }

/** The person as others see them, so that it is plain who is signed in. */
@Composable
private fun AccountButton(account: Account, onOpen: () -> Unit) {
    val me by account.here { me }

    val label = stringResource(R.string.your_account)

    IconButton(onOpen, Modifier.size(48.dp).semantics { contentDescription = label }) {
        me?.let { Avatar(it, 36.dp) } ?: Drawing(Icons.account, size = 24.dp)
    }
}

@Composable
fun Title(text: String, modifier: Modifier = Modifier, isOneLine: Boolean = false) =
    Text(
        text,
        modifier.semantics { heading() },
        style = Type.title,
        maxLines = if (isOneLine) 1 else Int.MAX_VALUE,
        overflow = TextOverflow.Ellipsis,
        autoSize = if (isOneLine) TextAutoSize.StepBased(SMALLEST_TITLE, Type.title.fontSize, 1.sp) else null,
    )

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
