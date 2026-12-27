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

private const val KEPT = "kept"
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
fun Context.notifyOf(notices: List<Notice>, me: Author?) {
    val kept = notices.filter { it.kind == NoticeKind.ITEM_KEPT }
    if (kept.isEmpty() || !mayNotify) return
    notifications.createNotificationChannel(
        NotificationChannel(KEPT, getString(R.string.kept_things), NotificationManager.IMPORTANCE_DEFAULT),
    )
    kept.forEach { notice ->
        val told = Notification.Builder(this, KEPT)
            .setSmallIcon(R.drawable.ic_notice)
            .setColor(getColor(R.color.notice))
            .setContentTitle(titleOf(notice, me))
            .setContentText(getString(R.string.notice_kept_text))
            .setContentIntent(opening(notice))
            .setAutoCancel(true)
            .build()
        notifications.notify(notice.id, 0, told)
    }
}

fun Context.forgetNotifications() = notifications.cancelAll()

private fun Context.opening(notice: Notice): PendingIntent {
    val open = Intent(this, MainActivity::class.java).putExtra(LIST, notice.listId).putExtra(ITEM, notice.itemId)

    return PendingIntent.getActivity(
        this,
        notice.id.hashCode(),
        open,
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
}

fun toOpenIn(intent: Intent): ToOpen? {
    val list = intent.getStringExtra(LIST) ?: return null

    return intent.getStringExtra(ITEM)?.let { ToOpen(list, it) }
}
