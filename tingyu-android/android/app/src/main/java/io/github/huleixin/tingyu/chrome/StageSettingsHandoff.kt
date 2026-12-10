package io.github.huleixin.tingyu.chrome

import org.json.JSONObject

/** State application is not a physical frame. Only a matching settings draw completes that handoff. */
data class ShellCommitAck(
    val committed: Boolean,
    val superseded: Boolean = false,
    val commitReason: String,
    val hostWorkMs: Double? = null,
    val modelWaitMs: Double? = null,
    val drawWaitMs: Double? = null,
) {
    fun toJson(): JSONObject = JSONObject().put("committed", committed)
        .put("superseded", superseded).put("commitReason", commitReason).apply {
            hostWorkMs?.let { put("hostWorkMs", it) }
            modelWaitMs?.let { put("modelWaitMs", it) }
            drawWaitMs?.let { put("drawWaitMs", it) }
        }
}

// The route and actual target document must still match when native content is drawn.
// Revisions that only change shell state reuse an already requested/accepted model.
internal class StageSettingsHandoff(
    initialShell: JSONObject,
    private var onComplete: ((ShellCommitAck) -> Unit)?,
    private var current: () -> Boolean = { true },
    private val clock: () -> Long = System::nanoTime,
) {
    var shell: JSONObject = initialShell
        private set
    var finished = false
        private set
    private var modelApplied = false
    private var drawPosted = false
    private var drawEpoch = 0
    private var traced = initialShell.optBoolean("performanceTrace")
    private var began = if (traced) clock() else 0L
    private var modelWaitMs: Double? = null
    private var hostWorkMs: Double? = null
    private var drawStart = 0L
    private var drawWaitMs: Double? = null

    private fun sameTarget(value: JSONObject): Boolean {
        val navigation = shell.optString("navigation")
        return !finished && navigation.isNotEmpty() && value.optString("route") == "settings" &&
            navigation == value.optString("navigation") &&
            shell.optString("pageTarget") == value.optString("pageTarget")
    }

    private fun replace(value: JSONObject, completion: ((ShellCommitAck) -> Unit)?, stillCurrent: () -> Boolean) {
        val superseded = onComplete
        shell = value
        onComplete = completion
        current = stillCurrent
        traced = value.optBoolean("performanceTrace")
        began = if (traced) clock() else 0L
        modelWaitMs = null
        hostWorkMs = null
        drawStart = 0L
        drawWaitMs = null
        drawEpoch++
        drawPosted = false
        superseded?.invoke(ShellCommitAck(false, true, "superseded"))
    }

    fun updateWaitingRoute(value: JSONObject, completion: ((ShellCommitAck) -> Unit)?, stillCurrent: () -> Boolean = { true }): Boolean {
        if (modelApplied || !sameTarget(value)) return false
        replace(value, completion, stillCurrent)
        return true
    }

    fun updateDrawRoute(value: JSONObject, completion: ((ShellCommitAck) -> Unit)?, stillCurrent: () -> Boolean = { true }): Boolean {
        if (!modelApplied || !sameTarget(value)) return false
        replace(value, completion, stillCurrent)
        return true
    }

    fun isCurrent(): Boolean = !finished && current()

    fun accepts(page: NativePage, packetNavigation: String): Boolean = isCurrent() &&
        pageBelongsToRoute(page, "settings", shell.optInt("selectedTab"), shell.optString("pageTarget"),
            packetNavigation, shell.optString("navigation")) && nativePageReady(page)

    /** Record synchronous host work separately from waiting for the target model/draw. */
    fun applyHost(block: () -> Unit) {
        val start = if (traced) clock() else 0L
        if (traced) modelWaitMs = if (modelApplied) 0.0 else (start - began).coerceAtLeast(0L) / 1_000_000.0
        block()
        modelApplied = true
        if (traced) {
            drawStart = clock()
            hostWorkMs = (drawStart - start).coerceAtLeast(0L) / 1_000_000.0
        }
    }

    fun pageDrawn(page: NativePage, presented: NativePage?, packetNavigation: String, post: (() -> Unit) -> Unit) {
        // A same-key page from an older composition cannot acknowledge the new frame.
        if (page === presented && accepts(page, packetNavigation)) afterDraw(post)
    }

    /** Called after drawContent, including the opaque native error panel on timeout. */
    fun afterDraw(post: (() -> Unit) -> Unit, reason: String = "settings-drawn") {
        if (!isCurrent() || drawPosted) return
        drawPosted = true
        val epoch = drawEpoch
        if (traced && modelApplied) drawWaitMs = (clock() - drawStart).coerceAtLeast(0L) / 1_000_000.0
        post {
            // A shell-only update may have arrived between actual draw and posted callback.
            if (!finished && epoch == drawEpoch) {
                if (current()) complete(reason) else cancel()
            }
        }
    }

    fun complete(reason: String = "settings-drawn") {
        if (finished) return
        finished = true
        onComplete?.invoke(ShellCommitAck(true, false, reason, hostWorkMs, modelWaitMs, drawWaitMs))
        onComplete = null
    }

    fun cancel() {
        if (finished) return
        finished = true
        onComplete?.invoke(ShellCommitAck(false, true, "superseded", hostWorkMs, modelWaitMs, drawWaitMs))
        onComplete = null
    }
}

/** Saved preference and the visible surface differ during a temporary stage visit. */
internal fun shellStageVisible(shell: JSONObject) = shell.optBoolean("stageVisible", shell.optString("playerPresentation") != "minimal")

internal fun needsStageSettingsHandoff(route: String, stageVisible: Boolean, next: String, awaitingDraw: Boolean) =
    next == "settings" && ((route == "stage" && stageVisible) || awaitingDraw)