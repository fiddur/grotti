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
import io.github.fiddur.grotti.core.between

private const val AFTER_SENDING = "after_sending"
private const val LIST = "list"
private const val ITEM = "item"

/** Something on a list that a notification leads to. */
data class ToOpen(val listId: String, val itemId: String)

private val Context.notifications: NotificationManager
    get() = getSystemService(NotificationManager::class.java)

/** Before Android 13 every app may. */
val Context.mayNotify: Boolean
    get() = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
        checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

fun Context.titleOf(notice: Notice, me: Author?): String {
    val (remover, changer) = notice.kept?.between(me) ?: return notice.name
    val someone = getString(R.string.someone)

    return when (remover) {
        Between.Me -> getString(R.string.notice_kept_theirs, (changer as? Between.Other)?.name ?: someone, notice.name)
        is Between.Other -> getString(R.string.notice_kept_yours, remover.name ?: someone, notice.name)
    }
}

/** For when the app is closed. When it is open it tells by itself. */
fun Context.notifyOf(notices: List<Notice>, me: Author?) =
    notices.filter { it.kind == NoticeKind.ITEM_KEPT }.forEach { notice ->
        val open = Intent(this, MainActivity::class.java).putExtra(LIST, notice.listId).putExtra(ITEM, notice.itemId)
        tell(notice.id, titleOf(notice, me), getString(R.string.notice_kept_text), open)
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

fun toOpenIn(intent: Intent): ToOpen? {
    val list = intent.getStringExtra(LIST) ?: return null

    return intent.getStringExtra(ITEM)?.let { ToOpen(list, it) }
}
