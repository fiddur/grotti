package io.github.fiddur.grotti.ui

import androidx.compose.runtime.Composable
import androidx.navigation.NavBackStackEntry
import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.composable
import androidx.navigation.toRoute
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.Phone
import io.github.fiddur.grotti.ToOpen
import kotlinx.serialization.Serializable

/** What is about people, the account and the server. These pages lead to each other, and never to a list. */
@Serializable
sealed interface SettingsPage {
    @Serializable
    data class ShareList(val listId: String) : SettingsPage

    @Serializable
    data class IcaOfList(val listId: String) : SettingsPage

    @Serializable
    data class InviteToHousehold(val householdId: String) : SettingsPage

    @Serializable
    data class OneMember(val householdId: String, val personId: String) : SettingsPage

    @Serializable
    data class Places(val householdId: String) : SettingsPage

    @Serializable
    data class OnePlace(val householdId: String, val placeId: String? = null) : SettingsPage

    @Serializable
    data class StoreOrder(val householdId: String) : SettingsPage

    @Serializable
    data class OneSection(val householdId: String, val sectionId: String? = null) : SettingsPage

    @Serializable
    data class AboutHousehold(val householdId: String) : SettingsPage

    @Serializable
    data object StartHousehold : SettingsPage

    @Serializable
    data object MyAccount : SettingsPage

    @Serializable
    data object You : SettingsPage

    @Serializable
    data object MyWays : SettingsPage

    @Serializable
    data object MyApps : SettingsPage

    @Serializable
    data object MyByggvir : SettingsPage

    @Serializable
    data object MyIca : SettingsPage

    @Serializable
    data class OneApp(val appId: String) : SettingsPage

    @Serializable
    data object NewKey : SettingsPage

    @Serializable
    data object OtherPhone : SettingsPage

    @Serializable
    data object Server : SettingsPage

    @Serializable
    data object InviteToServer : SettingsPage

    @Serializable
    data object Users : SettingsPage

    @Serializable
    data class OneUser(val userId: String) : SettingsPage

    @Serializable
    data object ServerName : SettingsPage

    @Serializable
    data object WhoJoins : SettingsPage

    @Serializable
    data object ServerWays : SettingsPage

    @Serializable
    data object ServerByggvir : SettingsPage

    @Serializable
    data object ServerIca : SettingsPage

    @Serializable
    data object ServerEmail : SettingsPage

    @Serializable
    data object ServerApps : SettingsPage

    @Serializable
    data object ServerPhones : SettingsPage
}

/** How a settings page leads on, and back to where someone came from. */
class Ways(val open: (SettingsPage) -> Unit, val openItem: (ToOpen) -> Unit, val back: () -> Unit)

fun NavGraphBuilder.settingsPages(
    phone: Phone,
    account: Account,
    waysFrom: (NavBackStackEntry) -> Ways,
    onThisPhone: (NavBackStackEntry) -> Unit,
) {
    composable<SettingsPage.ShareList> { ShareScreen(account, it.toRoute<SettingsPage.ShareList>().listId, waysFrom(it).back) }
    composable<SettingsPage.IcaOfList> { IcaScreen(account, it.toRoute<SettingsPage.IcaOfList>().listId, waysFrom(it)) }
    composable<SettingsPage.InviteToHousehold> {
        InviteToHouseholdScreen(account, it.toRoute<SettingsPage.InviteToHousehold>().householdId, waysFrom(it).back)
    }
    composable<SettingsPage.OneMember> {
        val (householdId, personId) = it.toRoute<SettingsPage.OneMember>()
        MemberScreen(account, householdId, personId, waysFrom(it).back)
    }
    composable<SettingsPage.Places> {
        PlacesScreen(account, it.toRoute<SettingsPage.Places>().householdId, waysFrom(it))
    }
    composable<SettingsPage.OnePlace> {
        val (householdId, placeId) = it.toRoute<SettingsPage.OnePlace>()
        PlaceScreen(account, householdId, placeId, waysFrom(it).back)
    }
    composable<SettingsPage.StoreOrder> {
        StoreOrderScreen(account, it.toRoute<SettingsPage.StoreOrder>().householdId, waysFrom(it))
    }
    composable<SettingsPage.OneSection> {
        val (householdId, sectionId) = it.toRoute<SettingsPage.OneSection>()
        SectionScreen(account, householdId, sectionId, waysFrom(it).back)
    }
    composable<SettingsPage.AboutHousehold> {
        AboutHouseholdScreen(account, it.toRoute<SettingsPage.AboutHousehold>().householdId, waysFrom(it).back)
    }
    composable<SettingsPage.StartHousehold> { StartHouseholdScreen(phone, account, waysFrom(it).back) }

    page<SettingsPage.MyAccount>(waysFrom) { ways, entry -> AccountScreen(phone, account, ways) { onThisPhone(entry) } }
    page<SettingsPage.You>(waysFrom) { ways, _ -> YouScreen(account, ways.back) }
    page<SettingsPage.MyWays>(waysFrom) { ways, _ -> WaysScreen(account, ways.back) }
    page<SettingsPage.MyApps>(waysFrom) { ways, _ -> AppsScreen(account, ways) }
    page<SettingsPage.MyByggvir>(waysFrom) { ways, _ -> MyByggvirScreen(phone, account, ways.back) }
    page<SettingsPage.MyIca>(waysFrom) { ways, _ -> MyIcaScreen(account, ways) }
    composable<SettingsPage.OneApp> { AppScreen(account, it.toRoute<SettingsPage.OneApp>().appId, waysFrom(it).back) }
    page<SettingsPage.NewKey>(waysFrom) { ways, _ -> NewKeyScreen(account, ways.back) }
    page<SettingsPage.OtherPhone>(waysFrom) { ways, _ -> OtherPhoneScreen(account, ways.back) }

    page<SettingsPage.Server>(waysFrom) { ways, _ -> ServerScreen(account, ways) }
    page<SettingsPage.InviteToServer>(waysFrom) { ways, _ -> InviteToServerScreen(account, ways.back) }
    page<SettingsPage.Users>(waysFrom) { ways, _ -> UsersScreen(account, ways) }
    composable<SettingsPage.OneUser> { UserScreen(account, it.toRoute<SettingsPage.OneUser>().userId, waysFrom(it).back) }
    page<SettingsPage.ServerName>(waysFrom) { ways, _ -> ServerNameScreen(account, ways.back) }
    page<SettingsPage.WhoJoins>(waysFrom) { ways, _ -> WhoJoinsScreen(account, ways.back) }
    page<SettingsPage.ServerWays>(waysFrom) { ways, _ -> ServerWaysScreen(account, ways.back) }
    page<SettingsPage.ServerByggvir>(waysFrom) { ways, _ -> ServerByggvirScreen(account, ways.back) }
    page<SettingsPage.ServerIca>(waysFrom) { ways, _ -> ServerIcaScreen(phone, account, ways.back) }
    page<SettingsPage.ServerEmail>(waysFrom) { ways, _ -> ServerEmailScreen(account, ways.back) }
    page<SettingsPage.ServerApps>(waysFrom) { ways, _ -> ServerAppsScreen(account, ways.back) }
    page<SettingsPage.ServerPhones>(waysFrom) { ways, _ -> ServerPhonesScreen(account, ways.back) }
}

private inline fun <reified Page : SettingsPage> NavGraphBuilder.page(
    noinline waysFrom: (NavBackStackEntry) -> Ways,
    crossinline shown: @Composable (Ways, NavBackStackEntry) -> Unit,
) = composable<Page> { shown(waysFrom(it), it) }
