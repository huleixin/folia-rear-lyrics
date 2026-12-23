package io.github.huleixin.tingyu.chrome

internal enum class NativePlayerSettingsOrigin { NATIVE_MINIMAL, WEB_STAGE }

/** Resolves visual ownership, not the backing browsing route or the saved player preference. */
internal fun nativeUsbSettingsOrigin(
    route: String,
    webOverlay: Boolean,
    pendingPlayer: Boolean,
    dualPane: Boolean,
    stageVisible: Boolean,
    nativeMinimal: Boolean,
): NativePlayerSettingsOrigin? = when {
    route != "stage" || webOverlay || pendingPlayer || dualPane -> null
    stageVisible -> NativePlayerSettingsOrigin.WEB_STAGE
    nativeMinimal -> NativePlayerSettingsOrigin.NATIVE_MINIMAL
    else -> null
}
