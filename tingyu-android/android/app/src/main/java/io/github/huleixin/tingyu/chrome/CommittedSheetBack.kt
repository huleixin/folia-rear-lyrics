package io.github.huleixin.tingyu.chrome

import androidx.activity.compose.LocalOnBackPressedDispatcherOwner
import androidx.activity.findViewTreeOnBackPressedDispatcherOwner
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.SheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.platform.LocalView
import kotlinx.coroutines.launch

// Material3 installs its own progress transform in the dialog window.
// Disable that callback at the four callers. Bind the existing commit-only
// handler to the dialog, retaining Material's partial / hide sequence and drag.
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun CommittedSheetBack(state: SheetState, dismiss: () -> Unit) {
    val scope = rememberCoroutineScope()
    val owner = LocalView.current.findViewTreeOnBackPressedDispatcherOwner()
        ?: LocalOnBackPressedDispatcherOwner.current ?: return
    CompositionLocalProvider(LocalOnBackPressedDispatcherOwner provides owner) {
        CommittedBackHandler {
            scope.launch {
                if (state.currentValue == androidx.compose.material3.SheetValue.Expanded &&
                    state.hasPartiallyExpandedState) {
                    state.partialExpand()
                } else {
                    state.hide()
                    if (!state.isVisible) dismiss()
                }
            }
        }
    }
}
