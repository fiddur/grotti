package io.github.fiddur.grotti.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import io.github.fiddur.grotti.Account
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.models.OneTimeLink
import io.github.fiddur.grotti.api.models.Person
import io.github.fiddur.grotti.api.models.RefusalCode
import io.github.fiddur.grotti.api.models.ServerRole
import io.github.fiddur.grotti.api.models.SetUserRoleInput
import io.github.fiddur.grotti.api.models.User
import io.github.fiddur.grotti.core.hostIn
import java.time.Instant

private class RoleTexts(val name: Int, val text: Int)

private val roles = linkedMapOf(
    ServerRole.USER to RoleTexts(R.string.role_user, R.string.role_user_text),
    ServerRole.ADMIN to RoleTexts(R.string.role_admin, R.string.role_admin_text),
    ServerRole.SUPERADMIN to RoleTexts(R.string.role_superadmin, R.string.role_superadmin_text),
)

@Composable
private fun nameOf(role: ServerRole): String = roles[role]?.let { stringResource(it.name) }.orEmpty()

@Composable
private fun textOf(role: ServerRole): String = roles[role]?.let { stringResource(it.text) }.orEmpty()

private val User.asPerson: Person
    get() = Person(id, name, picture)

@Composable
private fun shortly(user: User): String = listOfNotNull(
    stringResource(R.string.paused).takeIf { user.paused },
    nameOf(user.role).takeIf { user.role != ServerRole.USER },
    user.email,
    user.lastHereAt?.let { stringResource(R.string.here_last, sinceText(it, Instant.now(), isInside = true)) }
        ?: stringResource(R.string.never_here),
).joinToString(" · ").replaceFirstChar(Char::uppercase)

private fun User.holds(sought: String): Boolean = "$name ${email.orEmpty()}".contains(sought.trim(), ignoreCase = true)

@Composable
fun UsersScreen(account: Account, ways: Ways) {
    val users = reading(account) { server.listUsers().users }
    var sought by rememberSaveable { mutableStateOf("") }

    ScrolledPage(
        stringResource(R.string.users),
        ways.back,
        hostIn(account.address),
        bottom = {
            MainButton(
                stringResource(R.string.invite_user),
                { ways.open(SettingsPage.InviteToServer) },
                Modifier.fillMaxWidth(),
                icon = Icons.plus,
            )
        },
    ) {
        Loaded(account, users) { all ->
            val shown = all.filter { it.holds(sought) }

            Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                Field(
                    sought,
                    { sought = it },
                    Modifier.fillMaxWidth(),
                    label = stringResource(R.string.find_user),
                    enterKey = ImeAction.Search,
                    onEnter = {},
                )
                if (shown.isEmpty()) {
                    Intro(stringResource(R.string.nobody_found))
                } else {
                    Rows(shown.map { user -> { UserRow(user) { ways.open(SettingsPage.OneUser(user.id)) } } })
                }
            }
        }
        Card {
            Text(stringResource(R.string.roles), Modifier.semantics { heading() }, style = Type.heading)
            roles.keys.forEach { role ->
                Column {
                    Text(nameOf(role), style = Type.strong)
                    Text(textOf(role), style = Type.small, color = colors.textSoft)
                }
            }
        }
    }
}

@Composable
private fun UserRow(user: User, onOpen: () -> Unit) = Column(Modifier.clickable(role = Role.Button, onClick = onOpen)) {
    Told(
        user.name,
        shortly(user),
        { Avatar(user.asPerson, 36.dp) },
        beside = { Drawing(Icons.next, Modifier.padding(end = 8.dp)) },
    )
}

@Composable
private fun Fact(name: String, text: String) = Column(Modifier.fillMaxWidth()) {
    Text(name, style = Type.small, color = colors.textSoft)
    Text(text)
}

private class Looking(val user: User?, val myId: String, val myRole: ServerRole?)

@Composable
fun UserScreen(account: Account, userId: String, onBack: () -> Unit) {
    val looking = reading(account) {
        val by = me.getMe()
        Looking(server.listUsers().users.find { it.id == userId }, by.id, by.role)
    }
    val found = looking.value

    ScrolledPage(found?.user?.name ?: stringResource(R.string.users), onBack, found?.user?.email.orEmpty()) {
        Loaded(account, looking) { (it.user)?.let { user -> AboutUser(account, it, user, looking, onBack) } ?: GoneUser() }
    }
}

@Composable
private fun GoneUser() = Intro(stringResource(R.string.user_gone))

@Composable
private fun AboutUser(account: Account, looking: Looking, user: User, read: Reading<Looking>, onBack: () -> Unit) {
    val isAbove = looking.myRole == ServerRole.SUPERADMIN
    val isMe = user.id == looking.myId
    val change = { changed: User -> read.put(Looking(changed, looking.myId, if (isMe) changed.role else looking.myRole)) }

    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Card {
            Fact(stringResource(R.string.signs_in_with), waysOf(user))
            Fact(
                stringResource(R.string.households),
                user.households.joinToString().ifEmpty { stringResource(R.string.none) },
            )
            Fact(
                stringResource(R.string.last_here),
                user.lastHereAt?.let { sinceText(it, Instant.now()) } ?: stringResource(R.string.never),
            )
            if (user.paused) Text(stringResource(R.string.paused), style = Type.strong, color = colors.warningText)
        }
        if (isAbove) {
            RoleChoice(account, user) { changed -> if (isMe && changed.role == ServerRole.USER) onBack() else change(changed) }
            if (!user.paused) LetIn(account, user)
        } else {
            Fact(nameOf(user.role), textOf(user.role))
        }
        if (!isMe && (isAbove || user.role == ServerRole.USER)) StopOrRemove(account, user, change, onBack)
        NeedsConnection(account)
    }
}

@Composable
private fun waysOf(user: User): String {
    val passkey = stringResource(R.string.passkey)

    return user.signsInWith.joinToString {
        when (it) {
            "passkey" -> passkey
            "google" -> "Google"
            else -> it
        }
    }.ifEmpty { stringResource(R.string.nothing_works) }
}

@Composable
private fun RoleChoice(account: Account, user: User, onChanged: (User) -> Unit) {
    val changing = asking<User>(account, mapOf(RefusalCode.CONFLICT to R.string.last_superadmin)) { onChanged(it) }

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Choice(
            stringResource(R.string.role),
            roles.keys.map { it to nameOf(it) },
            user.role,
            enabled = isOn(account) && !changing.isBusy,
        ) { role -> if (role != user.role) changing.ask { server.setUserRole(user.id, SetUserRoleInput(role)) } }
        Hint(textOf(user.role))
        changing.problem?.let { Problem(it) }
    }
}

@Composable
private fun LetIn(account: Account, user: User) {
    val context = LocalContext.current
    var link by keeping<OneTimeLink>()
    val making = asking<OneTimeLink>(account) { link = it }

    Card {
        Text(stringResource(R.string.locked_out), Modifier.semantics { heading() }, style = Type.heading)
        when (val made = link) {
            null -> {
                Text(stringResource(R.string.locked_out_text), style = Type.small, color = colors.textSoft)
                making.problem?.let { Problem(it) }
                PlainButton(
                    stringResource(R.string.make_link),
                    { making.ask { server.makeSignInLink(user.id) } },
                    Modifier.fillMaxWidth(),
                    enabled = isOn(account) && !making.isBusy,
                    icon = Icons.key,
                )
            }

            else -> {
                ToCopy(stringResource(R.string.link_for, user.name), made.url, secret = true)
                PlainButton(
                    stringResource(R.string.send_link),
                    { context.share(made.url) },
                    Modifier.fillMaxWidth(),
                    icon = Icons.share,
                )
                Text(
                    stringResource(R.string.link_for_text, user.name, clockText(made.expiresAt)),
                    style = Type.small,
                    color = colors.textSoft,
                )
            }
        }
    }
}

private enum class Stop { PAUSE, REMOVE }

@Composable
private fun StopOrRemove(account: Account, user: User, onChanged: (User) -> Unit, onRemoved: () -> Unit) {
    var asked by rememberSaveable { mutableStateOf<Stop?>(null) }
    val changing = asking<User>(account) {
        asked = null
        onChanged(it)
    }
    val removing = asking<Unit>(account) { onRemoved() }
    val canChange = isOn(account) && !changing.isBusy && !removing.isBusy

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (asked == null) changing.problem?.let { Problem(it) }
        if (user.paused) {
            PlainButton(
                stringResource(R.string.resume),
                { changing.ask { server.resumeUser(user.id) } },
                Modifier.fillMaxWidth(),
                enabled = canChange,
            )
        } else {
            PlainButton(stringResource(R.string.pause), { asked = Stop.PAUSE }, Modifier.fillMaxWidth(), enabled = canChange)
        }
        TextAction(stringResource(R.string.remove_user), { asked = Stop.REMOVE }, canChange, isWarning = true)
    }
    when (asked) {
        Stop.PAUSE -> Ask(
            stringResource(R.string.pause_ask, user.name),
            stringResource(R.string.pause_text, user.name),
            yes = stringResource(R.string.pause),
            no = stringResource(R.string.cancel),
            onYes = { changing.ask { server.pauseUser(user.id) } },
            onNo = { asked = null },
            problem = changing.problem,
            isBusy = changing.isBusy,
        )

        Stop.REMOVE -> Ask(
            stringResource(R.string.remove_way, user.name),
            stringResource(R.string.remove_user_text, user.name),
            yes = stringResource(R.string.remove_user),
            no = stringResource(R.string.cancel),
            onYes = { removing.ask { server.removeUser(user.id) } },
            onNo = { asked = null },
            problem = removing.problem,
            isBusy = removing.isBusy,
        )

        null -> {}
    }
}
