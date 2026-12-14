package io.github.huleixin.tingyu.chrome

/**
 * Ingress order for a finite set of bridge channels. The host remains the authority
 * for presentation and route acceptance. Tickets retain no packet or callback.
 */
class NativeDispatchOrder(vararg ids: String) {
    class Ticket internal constructor(
        val id: String, val session: String, val generation: Long, val revision: Long
    )

    private data class Entry(val ticket: Ticket, val retired: Boolean = false)
    private val allowed = ids.toSet()
    private val latest = mutableMapOf<String, Entry>()
    private var closed = false

    @Synchronized
    fun admit(id: String, session: String, generation: Long, revision: Long): Ticket? {
        require(id in allowed)
        require(session.length in 1..160)
        if (closed) return null
        val old = latest[id]
        if (old != null) {
            val previous = old.ticket
            if (generation < previous.generation || generation == previous.generation &&
                (old.retired || session != previous.session || revision < previous.revision)) return null
            // Exact retries remain current; only the host acknowledges a committed model.
            if (generation == previous.generation && revision == previous.revision) return previous
        }
        return Ticket(id, session, generation, revision).also { latest[id] = Entry(it) }
    }

    @Synchronized
    fun current(ticket: Ticket): Boolean {
        val entry = latest[ticket.id]
        return !closed && entry != null && !entry.retired && entry.ticket === ticket
    }

    @Synchronized
    fun retire(id: String, session: String) {
        if (closed) return
        latest[id]?.takeIf { it.ticket.session == session }?.let { latest[id] = it.copy(retired = true) }
    }

    @Synchronized
    fun close() {
        closed = true
        latest.clear()
    }
}
