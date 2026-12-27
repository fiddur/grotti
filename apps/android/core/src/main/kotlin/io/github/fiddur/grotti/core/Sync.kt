package io.github.fiddur.grotti.core

import io.github.fiddur.grotti.api.Grotti
import io.github.fiddur.grotti.api.models.Me
import io.github.fiddur.grotti.api.models.RefusalCode
import io.github.fiddur.grotti.api.refusalIn
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.IOException
import kotlin.coroutines.cancellation.CancellationException

enum class Contact { GOOD, NO_CONNECTION, SIGNED_OUT, TOO_OLD, SERVER_TROUBLE }

private val ends = setOf(
    RefusalCode.BAD_REQUEST,
    RefusalCode.NOT_ALLOWED,
    RefusalCode.NOT_FOUND,
    RefusalCode.CONFLICT,
    RefusalCode.DELETED,
    RefusalCode.TOO_LARGE,
)

class Sync(
    private val copy: LocalCopy,
    private val waiting: Waiting,
    private val grotti: Grotti,
) {
    private val one = Mutex()
    private var isChecked = false
    private var isOver = false

    suspend fun catchUp(): Contact = alone { if (isOver) Contact.SIGNED_OUT else talk() }

    /**
     * Someone has signed in. The copy is theirs before anything can be asked with what [save] saves. When the server
     * could not say who it is, that only works if nobody else has left anything here. Says if they are in.
     */
    suspend fun startAs(me: Me?, save: suspend () -> Unit): Boolean = alone {
        val isIn = !isOver && (me != null || copy.person == null)
        if (isIn) {
            me?.let(copy::belongsTo)
            save()
            isChecked = me != null
        }

        isIn
    }

    /** Nobody can sign in here again after this. */
    suspend fun <Left> end(forget: suspend () -> Left): Left = alone {
        copy.clear()
        val left = forget()
        isOver = true

        left
    }

    private suspend fun <Result> alone(work: suspend () -> Result): Result =
        withContext(Dispatchers.IO) { one.withLock { work() } }

    private suspend fun talk(): Contact =
        try {
            checkWhose()
            val sending = sendAll()
            readAll()
            readChanges()

            sending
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

    private suspend fun sendAll(): Contact {
        while (true) {
            val change = waiting.next() ?: return Contact.GOOD
            try {
                waiting.sent(change, grotti.send(change))
            } catch (_: CannotBeSent) {
                waiting.refused(change, RefusalCode.BAD_REQUEST)
            } catch (failure: Exception) {
                val code = refusalIn(failure)?.error
                when {
                    code != null && code in ends -> waiting.refused(change, code)

                    failure is SignedOut || failure is CancellationException -> throw failure

                    failure is IOException -> return Contact.NO_CONNECTION

                    contactAfter(failure) != Contact.SERVER_TROUBLE -> throw failure

                    else -> return Contact.SERVER_TROUBLE
                }
            }
        }
    }

    private suspend fun readAll() {
        if (copy.isComplete) return
        if (copy.isBeingRead) copy.goOnReading() else copy.startReading()
        do {
            val households = grotti.households.listHouseholds().households
            copy.take(grotti.lists.listLists().lists, households.map { grotti.households.getHousehold(it.id) })
            val hadUnread = copy.unreadLists.isNotEmpty()
            readUnread()
            // Once more, for a list or a household that changed before the first of the lists was read.
        } while (hadUnread)
        copy.haveReadAll()
    }

    private suspend fun readUnread() {
        for (id in copy.unreadLists) {
            when (val read = foundOrNull { grotti.lists.getList(id) }) {
                null -> copy.listGone(id)
                else -> copy.take(read)
            }
        }
        for (id in copy.unreadHouseholds) {
            when (val read = foundOrNull { grotti.households.getHousehold(id) }) {
                null -> copy.householdGone(id)
                else -> copy.take(read)
            }
        }
    }

    private suspend fun <Read> foundOrNull(read: suspend () -> Read): Read? =
        try {
            read()
        } catch (failure: Exception) {
            if (refusalIn(failure)?.error != RefusalCode.NOT_FOUND) throw failure
            null
        }

    private suspend fun readChanges() {
        do {
            val answer = grotti.me.getChanges(copy.seen)
            val startsOver = answer.startOver || answer.seen < copy.seen
            if (startsOver) {
                copy.startReading(answer.seen)
                readAll()
            } else {
                copy.take(answer.changes)
                readUnread()
                copy.haveSeen(answer.seen)
            }
        } while (startsOver || answer.more)
    }
}

private fun contactAfter(failure: Exception): Contact = when (refusalIn(failure)?.error) {
    RefusalCode.NOT_SIGNED_IN -> Contact.SIGNED_OUT
    RefusalCode.APP_TOO_OLD -> Contact.TOO_OLD
    else -> Contact.SERVER_TROUBLE
}
