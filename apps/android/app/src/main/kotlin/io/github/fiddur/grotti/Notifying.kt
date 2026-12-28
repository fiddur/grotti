package io.github.fiddur.grotti

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.Notice
import io.github.fiddur.grotti.api.models.NoticeKind
import io.github.fiddur.grotti.core.Between
import io.github.fiddur.grotti.core.KeptThing
import io.github.fiddur.grotti.core.between
import io.github.fiddur.grotti.core.isUsedUp

private const val AFTER_SENDING = "after_sending"
private const val LIST = "list"
private const val ITEM = "item"
private const val THING = "thing"

/** What a notification or a notice leads to. */
sealed interface ToOpen {
    data class OnList(val listId: String, val itemId: String) : ToOpen

    data class InPantry(val thingId: String) : ToOpen

    data class WholeList(val listId: String) : ToOpen
}

private fun toOpen(listId: String?, itemId: String?, thingId: String?): ToOpen? = when {
    thingId != null -> ToOpen.InPantry(thingId)
    listId != null && itemId != null -> ToOpen.OnList(listId, itemId)
    else -> null
}

val Notice.toOpen: ToOpen?
    get() = toOpen(listId, itemId, thingId)

val KeptThing.toOpen: ToOpen?
    get() = toOpen(listId, itemId, thingId)

private val Context.notifications: NotificationManager
    get() = getSystemService(NotificationManager::class.java)

/** Before Android 13 every app may. */
val Context.mayNotify: Boolean
    get() = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
        checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

private fun Context.nameOf(other: Between.Other): String? =
    other.name?.let { name -> other.through?.let { getString(R.string.through_app, name, it) } ?: name }

fun Context.titleOf(notice: Notice, me: Author?): String {
    val (remover, changer) = notice.kept?.between(me) ?: return notice.name
    val someone = getString(R.string.someone)
    val isUsedUp = notice.kept?.isUsedUp == true

    return when (remover) {
        Between.Me -> getString(
            if (isUsedUp) R.string.notice_used_up_theirs else R.string.notice_kept_theirs,
            (changer as? Between.Other)?.let(::nameOf) ?: someone,
            notice.name,
        )

        is Between.Other -> getString(
            if (isUsedUp) R.string.notice_used_up_yours else R.string.notice_kept_yours,
            nameOf(remover) ?: someone,
            notice.name,
        )
    }
}

fun Context.textOf(notice: Notice): String =
    getString(if (notice.thingId == null) R.string.notice_kept_text else R.string.notice_kept_in_pantry)

private val aboutKept = setOf(NoticeKind.ITEM_KEPT, NoticeKind.THING_KEPT)

/** For when the app is closed. When it is open it tells by itself. */
fun Context.notifyOf(notices: List<Notice>, me: Author?) =
    notices.filter { it.kind in aboutKept }.forEach { notice ->
        val open = Intent(this, MainActivity::class.java)
            .putExtra(LIST, notice.listId)
            .putExtra(ITEM, notice.itemId)
            .putExtra(THING, notice.thingId)
        tell(notice.id, titleOf(notice, me), textOf(notice), open)
    }

/** The person changed something on them while someone else deleted them. */
fun Context.notifyOfGone(lists: List<String>) = lists.forEach { name ->
    tell(name, name, resources.getQuantityString(R.plurals.lists_gone, 1, name), Intent(this, MainActivity::class.java))
}

private fun Context.tell(tag: String, title: String, text: String, open: Intent) {
    if (!mayNotify) return
    val opening = PendingIntent.getActivity(
        this,
        tag.hashCode(),
        open,
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
    val told = Notification.Builder(this, AFTER_SENDING)
        .setSmallIcon(R.drawable.ic_notice)
        .setColor(getColor(R.color.notice))
        .setContentTitle(title)
        .setContentText(text)
        .setStyle(Notification.BigTextStyle().bigText(text))
        .setContentIntent(opening)
        .setAutoCancel(true)
        .build()
    notifications.createNotificationChannel(
        NotificationChannel(AFTER_SENDING, getString(R.string.after_sending), NotificationManager.IMPORTANCE_DEFAULT),
    )
    notifications.notify(tag, 0, told)
}

fun Context.forgetNotifications() = notifications.cancelAll()

fun toOpenIn(intent: Intent): ToOpen? =
    toOpen(intent.getStringExtra(LIST), intent.getStringExtra(ITEM), intent.getStringExtra(THING))
