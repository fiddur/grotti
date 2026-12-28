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
import java.time.Instant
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

private val gone = setOf(RefusalCode.NOT_FOUND, RefusalCode.DELETED)

/** So many times the server may fail on one change, when it takes the next, before that one is given up. */
private const val TRIES = 5

class Sync(
    private val copy: LocalCopy,
    private val waiting: Waiting,
    private val grotti: Grotti,
    private val now: () -> Instant = Instant::now,
) {
    private val one = Mutex()

    @Volatile
    private var isChecked = false
    private var isOver = false
    private val failures = mutableMapOf<String, Int>()

    suspend fun catchUp(): Contact = alone { if (isOver) Contact.SIGNED_OUT else talk() }

    /** Asks who it is once more before the next catching up, also when that is being asked right now. */
    fun doubt() {
        isChecked = false
    }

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

    /** Puts what the server has just answered in the copy, unless the person has left. The rest comes as changes. */
    suspend fun put(answer: LocalCopy.() -> Unit) = alone { if (!isOver) copy.answer() }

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
            copy.haveCaughtUp(now())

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
        isChecked = true
        runCatching { copy.belongsTo(grotti.me.getMe()) }.onFailure { isChecked = false }.getOrThrow()
    }

    private suspend fun sendAll(): Contact {
        while (true) {
            val (first, second) = waiting.unsent().let { it.firstOrNull() to it.getOrNull(1) }
            if (first == null) return Contact.GOOD
            val problem = sendOne(first)
            if (problem == Contact.GOOD) continue
            if (second == null || failures.getOrDefault(first.stamp.id, 0) < TRIES) return problem
            val other = sendOne(second)
            if (other != Contact.GOOD) return other
            waiting.refused(first, RefusalCode.FAILED)
        }
    }

    /** Good also when the server will never take it, since the rest can go on then. */
    private suspend fun sendOne(change: WaitingChange): Contact {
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

                else -> {
                    if (code == RefusalCode.FAILED) failures.merge(change.stamp.id, 1, Int::plus)

                    return Contact.SERVER_TROUBLE
                }
            }
        }

        return Contact.GOOD
    }

    private suspend fun readAll() {
        if (copy.isComplete) return
        if (copy.isBeingRead) copy.goOnReading() else copy.startReading()
        do {
            val households = grotti.households.listHouseholds().households
            copy.take(grotti.lists.listLists().lists, households.map { grotti.households.getHousehold(it.id) })
            copy.takeNotices(grotti.me.listNotices().notices)
            val hadUnread = copy.unreadLists.isNotEmpty() || copy.unreadPantries.isNotEmpty()
            readUnread()
            // Once more, for a list or a household that changed before the first of the lists was read.
        } while (hadUnread)
        copy.haveReadAll()
    }

    private suspend fun readUnread() {
        for (id in copy.unreadHouseholds) {
            when (val read = foundOrNull { grotti.households.getHousehold(id) }) {
                null -> copy.householdGone(id)
                else -> copy.take(read)
            }
        }
        for (id in copy.unreadLists) {
            when (val read = foundOrNull { grotti.lists.getList(id) }) {
                null -> copy.listGone(id)
                else -> copy.take(read)
            }
        }
        for (id in copy.unreadPantries) {
            when (val read = foundOrNull { grotti.pantry.getPantry(id) }) {
                null -> copy.householdGone(id)
                else -> copy.take(read)
            }
        }
    }

    private suspend fun <Read> foundOrNull(read: suspend () -> Read): Read? =
        try {
            read()
        } catch (failure: Exception) {
            if (refusalIn(failure)?.error !in gone) throw failure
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
