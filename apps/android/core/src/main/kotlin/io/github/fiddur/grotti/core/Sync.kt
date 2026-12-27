package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.api.models.RefusalCode
import io.github.fiddur.grotti.api.refusalIn
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.IOException
import kotlin.coroutines.cancellation.CancellationException

/** How it went the last time this phone and the server talked. */
enum class Contact { GOOD, NO_CONNECTION, SIGNED_OUT, TOO_OLD, SERVER_TROUBLE }

/** What the server says about the change itself. Anything else may go better another time. */
private val ends = setOf(
    RefusalCode.BAD_REQUEST,
    RefusalCode.NOT_ALLOWED,
    RefusalCode.NOT_FOUND,
    RefusalCode.CONFLICT,
    RefusalCode.DELETED,
    RefusalCode.TOO_LARGE,
)

/** Keeps the copy and the server alike: sends what waits, in its order, and then reads what others have done. */
class Sync(
    private val copy: LocalCopy,
    private val waiting: Waiting,
    private val grotti: Grotti,
) {
    private val one = Mutex()
    private var isChecked = false

    suspend fun catchUp(): Contact = withContext(Dispatchers.IO) { one.withLock { talk() } }

    private suspend fun talk(): Contact =
        try {
            checkWhose()
            sendAll()
            readAll()
            readChanges()

            Contact.GOOD
        } catch (stopped: CancellationException) {
            throw stopped
        } catch (_: SignedOut) {
            Contact.SIGNED_OUT
        } catch (_: IOException) {
            Contact.NO_CONNECTION
        } catch (failure: Exception) {
            contactAfter(failure)
        }

    private suspend fun checkWhose() {
        if (isChecked) return
        copy.belongsTo(grotti.me.getMe())
        isChecked = true
    }

    private suspend fun sendAll() {
        while (true) {
            val change = waiting.next() ?: return
            try {
                waiting.sent(change, grotti.send(change))
            } catch (failure: Exception) {
                val code = refusalIn(failure)?.error
                if (code == null || code !in ends) throw failure
                waiting.refused(change, code)
            }
        }
    }

    private suspend fun readAll(from: Long? = null) {
        if (copy.isComplete && from == null) return
        if (from != null || !copy.isBeingRead) startReading(from)
        readUnread()
        copy.haveReadAll()
    }

    private suspend fun startReading(from: Long?) {
        val households = grotti.households.listHouseholds().households.map { grotti.households.getHousehold(it.id) }
        copy.startReading(grotti.lists.listLists().lists, households, from)
    }

    private suspend fun readUnread() {
        for (id in copy.unread) {
            try {
                copy.take(grotti.lists.getList(id))
            } catch (failure: Exception) {
                if (refusalIn(failure)?.error != RefusalCode.NOT_FOUND) throw failure
                copy.gone(id)
            }
        }
    }

    private suspend fun readChanges() {
        do {
            val answer = grotti.me.getChanges(copy.seen)
            if (answer.startOver) {
                readAll(answer.seen)
            } else {
                copy.take(answer.changes, answer.seen)
                readUnread()
            }
        } while (answer.startOver || answer.more)
    }
}

private fun contactAfter(failure: Exception): Contact = when (refusalIn(failure)?.error) {
    RefusalCode.NOT_SIGNED_IN -> Contact.SIGNED_OUT
    RefusalCode.APP_TOO_OLD -> Contact.TOO_OLD
    else -> Contact.SERVER_TROUBLE
}
