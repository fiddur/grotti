package io.github.fiddur.grotti.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleStartEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.compose.dropUnlessResumed
import androidx.navigation.NavBackStackEntry
import androidx.navigation.NavDestination.Companion.hasRoute
import androidx.navigation.NavHostController
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.toRoute
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.Connecting
import io.github.fiddur.grotti.Phone
import io.github.fiddur.grotti.SignIn
import io.github.fiddur.grotti.ToOpen
import io.github.fiddur.grotti.Updater
import io.github.fiddur.grotti.forgetNotifications
import io.github.fiddur.grotti.scope
import io.github.fiddur.grotti.sendLater
import io.github.fiddur.grotti.whenConnected
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable

@Serializable
private object Home

@Serializable
private object ThisPhone

@Serializable
private object UpdateApp

@Serializable
private object Join

@Serializable
private object NewOne

@Serializable
private object DeletedOnes

/** Every page of a list has [listId], by which the server is told which list is on the screen. */
@Serializable
private data class OneList(val listId: String)

@Serializable
private data class ListSettings(val listId: String)

@Serializable
private data class AddTo(val listId: String)

@Serializable
private data class OneItem(val listId: String, val itemId: String)

@Serializable
private data class ItemSection(val listId: String, val itemId: String)

@Serializable
private data class MergeItem(val listId: String, val itemId: String)

private const val LIST_ID = "listId"

/**
 * Only when [page] is still the one on the screen. It may have been left since, by a second press or while the server
 * was asked.
 */
private fun NavHostController.from(page: NavBackStackEntry, go: NavHostController.() -> Unit) {
    if (currentBackStackEntry?.id == page.id && page.lifecycle.currentState != Lifecycle.State.DESTROYED) go()
}

private fun NavHostController.openList(listId: String) = navigate(OneList(listId)) {
    popUpTo<Home>()
    launchSingleTop = true
}

/** The list is behind the item, so that going back leads there. */
private fun NavHostController.openItem(what: ToOpen) = when (what) {
    is ToOpen.InPantry -> navigate(PantryPage.OneThing(what.thingId)) { launchSingleTop = true }
    is ToOpen.WholeList -> openList(what.listId)
    is ToOpen.OnList -> openItem(what)
}

private fun NavHostController.openItem(what: ToOpen.OnList) {
    val isBehind = currentDestination?.hasRoute<OneList>() == true &&
        currentBackStackEntry?.arguments?.getString(LIST_ID) == what.listId
    if (!isBehind) openList(what.listId)
    navigate(OneItem(what.listId, what.itemId)) { launchSingleTop = true }
}

@Composable
fun GrottiScreens(phone: Phone, updater: Updater) {
    val server by phone.server.collectAsStateWithLifecycle()
    val account by phone.account.collectAsStateWithLifecycle()

    Box(Modifier.fillMaxSize().background(colors.page)) {
        when (val address = server) {
            null -> ConnectScreen(phone)
            else -> account?.let { WithFaces(it) { Connected(phone, it, updater, address) } }
        }
    }
}

@Composable
private fun Connected(phone: Phone, account: Account, updater: Updater, address: String) {
    val signIn by account.signIn.collectAsStateWithLifecycle()
    val navigation = rememberNavController()
    val scope = rememberCoroutineScope()
    val context = LocalContext.current

    val wanted by phone.wanted.collectAsStateWithLifecycle()

    var told by rememberSaveable { mutableStateOf<String?>(null) }
    var silent by rememberSaveable(address) { mutableStateOf<String?>(null) }

    LaunchedEffect(wanted, signIn) {
        val other = wanted
        when {
            other == null -> told = null

            other == address -> phone.forgetWanted()

            signIn == SignIn.NO -> {
                silent = null
                val result = phone.connectTo(other, isFromPage = true)
                if (result != Connecting.HasAnother) phone.forgetWanted()
                if (result is Connecting.Failed) silent = other
            }

            told != other -> {
                told = other
                navigation.navigate(ThisPhone) { launchSingleTop = true }
            }
        }
    }

    val invited by phone.invited.collectAsStateWithLifecycle()
    LaunchedEffect(invited, signIn) {
        val isHere = invited?.by?.address == address
        if (isHere && signIn == SignIn.YES && !phone.haveUsedInvitation()) {
            navigation.navigate(Join) { launchSingleTop = true }
        }
    }

    val onScreen by navigation.currentBackStackEntryAsState()
    val listOnScreen = onScreen?.arguments?.getString(LIST_ID)
    LaunchedEffect(account, listOnScreen) { account.live.watch(listOnScreen) }

    val toOpen by phone.toOpen.collectAsStateWithLifecycle()
    LaunchedEffect(toOpen, signIn) {
        val what = toOpen
        if (what != null && signIn != SignIn.NO) {
            navigation.openItem(what)
            phone.haveOpened()
        }
    }

    val byggvirAnswer by phone.byggvirAnswer.collectAsStateWithLifecycle()
    LaunchedEffect(byggvirAnswer, signIn) {
        if (byggvirAnswer != null && signIn == SignIn.YES) navigation.navigate(SettingsPage.MyByggvir) { launchSingleTop = true }
    }

    LifecycleStartEffect(Unit) {
        context.forgetNotifications()
        onStopOrDispose {}
    }

    LifecycleStartEffect(account, signIn) {
        account.sync.doubt()
        val talking = scope.launch {
            launch { phone.askServer() }
            launch { if (signIn == SignIn.YES) account.live.stay() }
        }
        val stopWaiting = context.whenConnected(account.live::knock, account.live::haveLostNetwork)
        onStopOrDispose {
            stopWaiting()
            talking.cancel()
            context.scope.launch { context.sendLater(account) }
        }
    }

    val waysFrom = { page: NavBackStackEntry ->
        Ways(
            open = { next -> navigation.from(page) { navigate(next) { launchSingleTop = true } } },
            openItem = { what -> navigation.from(page) { openItem(what) } },
            back = { navigation.from(page) { popBackStack() } },
        )
    }

    val pantryWaysFrom = { page: NavBackStackEntry ->
        PantryWays(
            open = { next -> navigation.from(page) { navigate(next) { launchSingleTop = true } } },
            openItem = { what -> navigation.from(page) { openItem(what) } },
            openList = { listId -> navigation.from(page) { openList(listId) } },
            openByggvir = { navigation.from(page) { navigate(SettingsPage.MyByggvir) { launchSingleTop = true } } },
            home = { navigation.from(page) { popBackStack<Home>(inclusive = false) } },
            back = { navigation.from(page) { popBackStack() } },
        )
    }

    SlidingPages(navigation, Home) {
        page<Home> {
            val update = dropUnlessResumed { navigation.navigate(UpdateApp) }
            if (signIn != SignIn.NO) {
                HomeScreen(
                    phone,
                    account,
                    address,
                    FromHome(
                        openSettings = waysFrom(it).open,
                        openPantry = pantryWaysFrom(it).open,
                        openList = pantryWaysFrom(it).openList,
                        openItem = pantryWaysFrom(it).openItem,
                        onNew = dropUnlessResumed { navigation.navigate(NewOne) },
                        onDeleted = dropUnlessResumed { navigation.navigate(DeletedOnes) },
                        onUpdate = update,
                    ),
                )
            } else {
                SignInScreen(phone, account, address, silent, onUpdate = update)
            }
        }
        page<ThisPhone> {
            ThisPhoneScreen(
                phone,
                account,
                address,
                onUpdate = dropUnlessResumed { navigation.navigate(UpdateApp) },
                onBack = { navigation.from(it) { popBackStack() } },
            )
        }
        page<Join> {
            JoinScreen(
                phone,
                account,
                onUpdate = dropUnlessResumed { navigation.navigate(UpdateApp) },
                onJoined = { listId ->
                    navigation.from(it) { if (listId == null) popBackStack<Home>(inclusive = false) else openList(listId) }
                },
                onBack = { navigation.from(it) { popBackStack() } },
            )
        }
        settingsPages(phone, account, waysFrom) { page ->
            navigation.from(page) { navigate(ThisPhone) { launchSingleTop = true } }
        }
        pantryPages(account, pantryWaysFrom)
        page<NewOne> {
            NewListScreen(
                account,
                onMade = { listId -> navigation.from(it) { openList(listId) } },
                onBack = { navigation.from(it) { popBackStack() } },
            )
        }
        page<DeletedOnes> {
            DeletedListsScreen(
                account,
                onRestored = { listId -> navigation.from(it) { openList(listId) } },
                onBack = { navigation.from(it) { popBackStack() } },
            )
        }
        page<OneList> {
            val (listId) = it.toRoute<OneList>()
            ListScreen(
                phone,
                account,
                listId,
                onAdd = dropUnlessResumed { navigation.navigate(AddTo(listId)) },
                onItem = { what -> navigation.from(it) { openItem(what) } },
                onSettings = dropUnlessResumed { navigation.navigate(ListSettings(listId)) },
                onShare = { waysFrom(it).open(SettingsPage.ShareList(listId)) },
                onIca = { waysFrom(it).open(SettingsPage.IcaOfList(listId)) },
                onPutAway = { itemIds -> pantryWaysFrom(it).open(PantryPage.PutAway(listId, itemIds)) },
                onLabels = { householdId -> waysFrom(it).open(SettingsPage.Labels(householdId)) },
                onRecipes = { pantryWaysFrom(it).open(PantryPage.FindRecipe(listId)) },
                onDeleted = dropUnlessResumed { navigation.navigate(DeletedOnes) },
                onBack = { navigation.from(it) { popBackStack() } },
            )
        }
        page<ListSettings> {
            val (listId) = it.toRoute<ListSettings>()
            ListSettingsScreen(account, listId, onBack = { navigation.from(it) { popBackStack() } })
        }
        page<AddTo> {
            val (listId) = it.toRoute<AddTo>()
            AddScreen(
                account,
                listId,
                onItem = { itemId -> navigation.from(it) { navigate(OneItem(listId, itemId)) { launchSingleTop = true } } },
                onPutAway = { itemIds -> pantryWaysFrom(it).open(PantryPage.PutAway(listId, itemIds)) },
                onLabels = { householdId -> waysFrom(it).open(SettingsPage.Labels(householdId)) },
                onBack = { navigation.from(it) { popBackStack() } },
            )
        }
        page<OneItem> {
            val (listId, itemId) = it.toRoute<OneItem>()
            ItemScreen(
                account,
                listId,
                itemId,
                onSection = dropUnlessResumed { navigation.navigate(ItemSection(listId, itemId)) },
                onMerge = dropUnlessResumed { navigation.navigate(MergeItem(listId, itemId)) },
                onThing = { thingId -> pantryWaysFrom(it).open(PantryPage.OneThing(thingId)) },
                onBack = { navigation.from(it) { popBackStack() } },
            )
        }
        page<ItemSection> {
            val (listId, itemId) = it.toRoute<ItemSection>()
            SectionScreen(account, listId, itemId, onBack = { navigation.from(it) { popBackStack() } })
        }
        page<MergeItem> {
            val (listId, itemId) = it.toRoute<MergeItem>()
            MergeItemScreen(account, listId, itemId, onBack = { navigation.from(it) { popBackStack() } })
        }
        page<UpdateApp> {
            UpdateScreen(phone, updater, address, onBack = { navigation.from(it) { popBackStack() } })
        }
    }
}
