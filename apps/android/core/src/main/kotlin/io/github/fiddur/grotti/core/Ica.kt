package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.models.IcaLink
import io.github.fiddur.grotti.api.models.IcaLinkState
import io.github.fiddur.grotti.api.models.IcaList
import io.github.fiddur.grotti.api.models.IcaStatus
import io.github.fiddur.grotti.api.models.IcaUnknown
import io.github.fiddur.grotti.api.models.LinkIcaListInput
import io.github.fiddur.grotti.api.models.ListSummary
import io.github.fiddur.grotti.api.models.Notice
import io.github.fiddur.grotti.api.models.NoticeKind
import io.github.fiddur.grotti.api.models.Person

/** What someone can do about ICA, whoever's account the links on their lists use. [links] are those that use their own. */
data class MyIca(val links: List<IcaLink>, val mustSignInAgain: Boolean, val hasAnything: Boolean)

fun IcaStatus.of(personId: String?): MyIca {
    val mine = links.filter { it.through.id == personId }

    return MyIca(mine, mustSignInAgain = !signedIn && mine.isNotEmpty(), hasAnything = available || signedIn || mine.isNotEmpty())
}

/** The one with the same name as the list here, which is most likely the one that is meant. */
fun List<IcaList>.namedAs(name: String): IcaList? = find { it.name.trim().equals(name.trim(), ignoreCase = true) }

/** A new list in ICA gets the name of the one here. */
fun ListSummary.linkTo(there: IcaList?): LinkIcaListInput =
    if (there == null) LinkIcaListInput(newName = name) else LinkIcaListInput(icaListId = there.id)

fun ListSummary.mayStopIca(through: Person, personId: String?): Boolean = canManage || through.id == personId

sealed interface IcaWaitsFor {
    data object You : IcaWaitsFor

    data class Other(val name: String?) : IcaWaitsFor
}

/** Who has to sign in to ICA again before the list is in step with it. */
fun ListSummary.icaWaitsFor(personId: String?): IcaWaitsFor? = when {
    icaState != IcaLinkState.SIGN_IN_AGAIN -> null
    icaThrough != null && icaThrough?.id == personId -> IcaWaitsFor.You
    else -> IcaWaitsFor.Other(icaThrough?.name)
}

/** Whether ICA got the name from the pantry. The server does not say which thing it is to those who do not see the pantry. */
fun IcaUnknown.isFromPantry(seesPantry: Boolean): Boolean = thingId != null || (!seesPantry && nameThere != name)

/** That ICA wants a new sign-in. Without a list it is about all of them. */
val Notice.isAboutIcaSignIn: Boolean
    get() = kind == NoticeKind.APP_STOPPED && listId == null
