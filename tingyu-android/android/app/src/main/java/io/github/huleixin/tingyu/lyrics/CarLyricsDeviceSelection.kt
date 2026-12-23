package io.github.huleixin.tingyu.lyrics

/**
 * Pure device-selection helpers. They are kept out of the Android UI and manager so the
 * persistence and reconnect behaviour can be tested without a Bluetooth stack.
 */

internal fun profileDeviceKind(type: String?): LyricsDeviceKind? = when (type) {
    CarDeviceProfile.TYPE_CAR -> LyricsDeviceKind.CAR
    CarDeviceProfile.TYPE_HEADSET -> LyricsDeviceKind.HEADPHONES
    CarDeviceProfile.TYPE_SPEAKER -> LyricsDeviceKind.SPEAKER
    CarDeviceProfile.TYPE_UNKNOWN -> LyricsDeviceKind.UNKNOWN
    else -> null
}

internal fun decorateCarDevices(
    devices: List<LyricsDevice>,
    profiles: List<CarDeviceProfile>,
): List<LyricsDevice> = devices.map { device ->
    val override = profiles.firstOrNull { it.id == device.id }?.typeOverride
    device.copy(manualKind = profileDeviceKind(override))
}

/**
 * A connected device wins only when the user explicitly selected it. Otherwise a manually
 * marked car outranks a Bluetooth-class heuristic, including a paused manual car over a
 * streaming heuristic one. Unknown devices and headphones never auto-trigger car lyrics.
 */
internal fun selectCarLyricsDevice(
    devices: List<LyricsDevice>,
    settings: LyricsPreferencesState,
): LyricsDevice? {
    if (devices.isEmpty()) return null
    val selected = settings.device.trim()
    if (selected.isNotEmpty()) {
        val explicit = devices.firstOrNull { it.id == selected }
        // A legacy "selected device" is honoured only when it is really a car: either its
        // Bluetooth class says so, or the user marked it. This keeps old iCAR-style selections
        // from breaking while preventing an explicitly selected headphone from triggering lyrics.
        val marked = settings.carProfiles.firstOrNull { it.id == selected }?.typeOverride == CarDeviceProfile.TYPE_CAR
        if (explicit != null && (marked || explicit.effectiveKind == LyricsDeviceKind.CAR)) return explicit
    }
    val cars = devices.filter { it.effectiveKind == LyricsDeviceKind.CAR }
    val manual = cars.filter { it.manualKind == LyricsDeviceKind.CAR }
    return manual.firstOrNull { it.streaming }
        ?: manual.firstOrNull()
        ?: cars.firstOrNull { it.streaming }
        ?: cars.firstOrNull()
}

internal fun isCarDeviceMarked(profile: CarDeviceProfile?): Boolean =
    profile?.typeOverride == CarDeviceProfile.TYPE_CAR

internal fun LyricsPreferencesState.markCarDevice(id: String, name: String): LyricsPreferencesState {
    if (id.isBlank()) return this
    val cleanName = name.trim().take(80)
    val old = carProfiles.firstOrNull { it.id == id }
    val next = (old ?: CarDeviceProfile(id = id)).copy(
        id = id,
        name = cleanName.ifBlank { old?.name.orEmpty() },
        typeOverride = CarDeviceProfile.TYPE_CAR,
    )
    // Newest profile first: a 17th device must be retained, not silently dropped by take(16).
    return copy(device = id, carProfiles = (listOf(next) + carProfiles.filterNot { it.id == id }).take(16))
}

internal fun LyricsPreferencesState.unmarkCarDevice(id: String): LyricsPreferencesState {
    if (id.isBlank()) return this
    val old = carProfiles.firstOrNull { it.id == id }
    val next = old?.copy(typeOverride = CarDeviceProfile.TYPE_AUTO)
    return copy(
        device = if (device == id) "" else device,
        carProfiles = if (next == null) carProfiles
        else (listOf(next) + carProfiles.filterNot { it.id == id }).take(16),
    )
}
