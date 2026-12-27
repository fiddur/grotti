package io.github.fiddur.grotti

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import io.github.fiddur.grotti.core.Contact
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private const val SEND_JOB = 1

/** When the phone gets a connection, and when it loses it. */
fun Context.whenConnected(onChanged: () -> Unit): () -> Unit {
    val connections = getSystemService(ConnectivityManager::class.java)
    val listener = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) = onChanged()

        override fun onLost(network: Network) = onChanged()
    }
    connections.registerDefaultNetworkCallback(listener)

    return { connections.unregisterNetworkCallback(listener) }
}

suspend fun Context.sendLater(account: Account) {
    val isWaiting = withContext(Dispatchers.IO) { account.lists.waitingCount() > 0 }
    if (!isWaiting) return

    val job = JobInfo.Builder(SEND_JOB, ComponentName(this, SendJob::class.java))
        .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
        .setPersisted(true)
        .build()
    getSystemService(JobScheduler::class.java).schedule(job)
}

class SendJob : JobService() {
    private var sending: Job? = null

    override fun onStartJob(params: JobParameters): Boolean {
        val account = phone.account.value ?: return false
        sending = scope.launch {
            val known = withContext(Dispatchers.IO) { account.copy.notices().map { it.id } }
            val (contact) = account.sync.catchUp()
            if (!account.live.isStaying) {
                val (new, me) = withContext(Dispatchers.IO) {
                    account.copy.notices().filter { it.id !in known } to account.me
                }
                notifyOf(new, me)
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
