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

/** Calls [onConnected] each time the phone gets a connection, until what is returned is called. */
fun Context.whenConnected(onConnected: () -> Unit): () -> Unit {
    val connections = getSystemService(ConnectivityManager::class.java)
    val listener = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) = onConnected()
    }
    connections.registerDefaultNetworkCallback(listener)

    return { connections.unregisterNetworkCallback(listener) }
}

/** The app is being put away. What still waits is sent as soon as there is a connection, also if nobody opens it. */
suspend fun Context.sendLater(account: Account) {
    val isWaiting = withContext(Dispatchers.IO) { account.waiting.next() != null }
    if (!isWaiting) return

    val job = JobInfo.Builder(SEND_JOB, ComponentName(this, SendJob::class.java))
        .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
        .build()
    getSystemService(JobScheduler::class.java).schedule(job)
}

class SendJob : JobService() {
    private var sending: Job? = null

    override fun onStartJob(params: JobParameters): Boolean {
        val account = phone.account.value ?: return false
        sending = scope.launch {
            val contact = account.sync.catchUp()
            jobFinished(params, contact == Contact.NO_CONNECTION || contact == Contact.SERVER_TROUBLE)
        }

        return true
    }

    override fun onStopJob(params: JobParameters): Boolean {
        sending?.cancel()

        return true
    }
}
