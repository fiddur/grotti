package io.github.fiddur.grotti

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import io.github.fiddur.grotti.api.models.Notice
import io.github.fiddur.grotti.core.Contact
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private const val SEND_JOB = 1

/** When the phone gets a connection, and when it loses it. */
fun Context.whenConnected(onConnected: () -> Unit, onLost: () -> Unit): () -> Unit {
    val connections = getSystemService(ConnectivityManager::class.java)
    val listener = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) = onConnected()

        override fun onLost(network: Network) = onLost()
    }
    connections.registerDefaultNetworkCallback(listener)

    return { connections.unregisterNetworkCallback(listener) }
}

suspend fun Context.sendLater(account: Account) {
    val isWaiting = withContext(Dispatchers.IO) { account.lists.waitingCount() > 0 }
    if (!isWaiting) return

    account.save { account.copy.known = newsIn(account).ids }
    val job = JobInfo.Builder(SEND_JOB, ComponentName(this, SendJob::class.java))
        .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
        .setPersisted(true)
        .build()
    getSystemService(JobScheduler::class.java).schedule(job)
}

private data class News(val notices: List<Notice>, val listsGone: List<String>) {
    val ids: Set<String>
        get() = (notices.map { it.id } + listsGone).toSet()
}

private fun newsIn(account: Account) = News(account.copy.notices(), account.copy.untold.listsGone)

class SendJob : JobService() {
    private var sending: Job? = null

    override fun attachBaseContext(base: Context) = super.attachBaseContext(base.inItsLanguage())

    override fun onStartJob(params: JobParameters): Boolean {
        val account = phone.account.value ?: return false
        sending = scope.launch {
            val contact = account.sync.catchUp()
            if (!account.live.isStaying) {
                // What an earlier job found, but was stopped before it could tell, is not known either.
                val (now, known) = withContext(Dispatchers.IO) { newsIn(account) to account.copy.known }
                val me = withContext(Dispatchers.IO) { account.me }
                notifyOf(now.notices.filter { it.id !in known }, me)
                notifyOfGone(now.listsGone - known)
                account.save { account.copy.known = known + now.ids }
            }
            jobFinished(params, contact == Contact.NO_CONNECTION || contact == Contact.SERVER_TROUBLE)
        }

        return true
    }

    override fun onStopJob(params: JobParameters): Boolean {
        sending?.cancel()

        return true
    }
}
