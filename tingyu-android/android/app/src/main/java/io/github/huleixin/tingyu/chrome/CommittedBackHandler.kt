package io.github.huleixin.tingyu.chrome

import androidx.activity.compose.PredictiveBackHandler
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberUpdatedState
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive

// CommittedBackHandler.kt: shared system-commit boundary; existing pages retain their animations.
@Composable
internal fun CommittedBackHandler(enabled: Boolean = true, onBack: () -> Unit) {
    val latest = rememberUpdatedState(onBack)
    PredictiveBackHandler(enabled = enabled) { progress ->
        // Progress (including 1f) is only preview. Cancellation throws and never reaches onBack.
        progress.collect { }
        currentCoroutineContext().ensureActive()
        latest.value()
    }
}
