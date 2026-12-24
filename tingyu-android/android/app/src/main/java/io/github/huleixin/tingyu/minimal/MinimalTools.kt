package io.github.huleixin.tingyu.minimal

import org.json.JSONArray
import org.json.JSONObject

// android/app/src/main/java/io/github/huleixin/tingyu/minimal/MinimalTools.kt
//
// 原生工具页（音质 / 效果器 / 歌词工具 / 洛雪音源）的只读投影。
//
// 与 [MinimalQueue] 同一哲学：状态真身在 JS 的 store 里，这里解析的只是一份带版本号的
// 快照；行内动作经命令总线发回 JS，由原来的处理器执行。原生不复制任何业务规则。

/** 音质选项条目。 */
data class MinimalQualityOption(
    val id: String,
    val label: String,
    val subtitle: String = "",
    val dimension: String = "conventional",
    val availability: String = "available",
    val availabilityText: String = "",
    val selectable: Boolean = true,
)

/** 手动换源 · 音乐平台条目。 */
data class MinimalSourcePlatform(
    val key: String,
    val id: String,
    val label: String,
    val subtitle: String = "",
    val badge: String = "",
    val isOriginal: Boolean = false,
    val active: Boolean = false,
    val selected: Boolean = false,
)

/** 手动换源 · 第三方解析渠道条目。 */
data class MinimalSourceChannel(
    val key: String,
    val id: String,
    val label: String,
    val subtitle: String = "",
    val badge: String = "",
    val healthy: Boolean = true,
    val active: Boolean = false,
    val selected: Boolean = false,
)

/** 音质页的投影。 */
data class MinimalQualityState(
    val current: String = "",
    val currentLabel: String = "",
    val preferredLabel: String = "",
    val actual: String = "",
    val outputRoute: String = "",
    val specs: String = "",
    val status: String = "",
    val source: String = "",
    val reported: String = "",
    val switching: Boolean = false,
    val downgraded: Boolean = false,
    val notice: String = "",
    val error: String = "",
    val local: Boolean = false,
    val options: List<MinimalQualityOption> = emptyList(),
    val originalSource: String = "",
    val songTitle: String = "",
    val artist: String = "",
    val sourceKindLabel: String = "",
    val actualQualityLabel: String = "",
    val sourceMode: String = "auto",
    val activeChoiceKey: String = "auto",
    val activeChoiceLabel: String = "自动选择",
    val autoSubtitle: String = "",
    val canSwitchSources: Boolean = false,
    val sourceDisabledReason: String = "",
    val platforms: List<MinimalSourcePlatform> = emptyList(),
    val channels: List<MinimalSourceChannel> = emptyList(),
    val channelsHint: String = "",
    val attempts: List<String> = emptyList(),
    val sourceChoices: List<Pair<String, String>> = emptyList(),
    val searchingSources: Boolean = false,
)

data class MinimalSoundscapeCard(
    val id: String,
    val name: String,
    val englishName: String,
    val accentHint: String,
    val tagline: String,
)

data class MinimalUserRecipeItem(
    val id: String,
    val name: String,
    val sharePayload: String = "",
)

data class MinimalAiSimplePreset(
    val id: String,
    val title: String,
    val subtitle: String,
)

data class MinimalAiFeedbackOption(
    val id: String,
    val label: String,
)

data class MinimalAiTunerState(
    val mode: String = "simple",
    val busy: Boolean = false,
    val testMode: Boolean = true,
    val activeSimplePresetId: String = "",
    val lastPrompt: String = "",
    val explanation: String = "",
    val error: String = "",
    val notice: String = "",
    val canUndo: Boolean = false,
    val canRedo: Boolean = false,
    val hasRecipe: Boolean = false,
    val abActive: Boolean = false,
    val abSlot: String = "A",
    val abWinner: String = "",
    val abSummaryA: String = "",
    val abSummaryB: String = "",
    val simplePresets: List<MinimalAiSimplePreset> = emptyList(),
    val feedbackOptions: List<MinimalAiFeedbackOption> = emptyList(),
    val preferCloudAi: Boolean = false,
    val cloudAvailable: Boolean = false,
    val cloudReason: String = "",
    val sourceLabel: String = "",
    val recipeName: String = "",
    val currentEntryId: String = "",
    val aiCallsRemaining: Int = 0,
    val followUpSuggestions: List<String> = emptyList(),
)

data class MinimalProEntitlementState(
    val tier: String = "free",
    val isPro: Boolean = false,
    val isLifetime: Boolean = false,
    val proExpiresAt: Long = 0L,
    val aiCallsRemaining: Int = 0,
    val paidAiCallsRemaining: Int = 0,
    val promoAiCallsRemaining: Int = 0,
    val promoExpiresAt: Long = 0L,
    val entitlementSource: String = "free",
    val isInternalTester: Boolean = false,
    val hasBoundDevice: Boolean = false,
    val busy: Boolean = false,
    val notice: String = "",
    val error: String = "",
    val recoveryCode: String = "",
)

/** 限免体验活动状态（完全由服务端 D1 驱动，关闭时不显示活动入口；未发布预览仅授权测试/指定内测设备可见）。 */
data class MinimalPromoCampaignState(
    val visible: Boolean = false,
    val active: Boolean = false,
    val claimed: Boolean = false,
    val isPreview: Boolean = false,
    val soldOut: Boolean = false,
    val aiEnabled: Boolean = false,
    val claimPaused: Boolean = false,
    val campaignId: String = "",
    val name: String = "",
    val subtitle: String = "",
    val description: String = "",
    val maxClaims: Int = 0,
    val claimedCount: Int = 0,
    val remainingClaims: Int = 0,
    val trialDays: Int = 7,
    val aiCallsPerClaim: Int = 2,
    val startsAt: Long = 0L,
    val endsAt: Long = 0L,
    val busy: Boolean = false,
    val notice: String = "",
    val error: String = "",
)

/** 效果器页的投影。 */
data class MinimalEffectsState(
    val enabled: Boolean = false,
    val preset: String = "flat",
    val gains: List<Int> = List(10) { 0 },
    /** 与 JS `AUDIO_EFFECT_CONTROLS` 同序：highpass lowpass drive crush wow noise width space punch。 */
    val effectValues: List<Float> = List(9) { 0f },
    val activeRecipeId: String = "builtin-flat",
    val activeIntensity: Float = 1f,
    val styleMode: String = "natural",
    val vintageVinylNoise: Boolean = false,
    val headroomDb: Float = 0f,
    val bypass: Boolean = false,
    val officialSoundscapes: List<MinimalSoundscapeCard> = emptyList(),
    val userRecipes: List<MinimalUserRecipeItem> = emptyList(),
    val aiTuner: MinimalAiTunerState = MinimalAiTunerState(),
    val pro: MinimalProEntitlementState = MinimalProEntitlementState(),
    val promo: MinimalPromoCampaignState = MinimalPromoCampaignState(),
)

/** 歌词工具页的投影。 */
data class MinimalLyricsState(
    val title: String = "",
    val artist: String = "",
    val local: Boolean = false,
    val navi: Boolean = false,
    val sources: List<Pair<String, String>> = emptyList(), // id to label
    val selected: String = "",
    val offsetMs: Int = 0,
    val busy: Boolean = false,
    val message: String = "",
    val hasOnlineOverride: Boolean = false,
) {
    val selectedSource: String get() = selected
}

/** 洛雪音源页的投影。 */
data class MinimalLxScript(
    val id: String,
    val name: String,
    val meta: String,
    val active: Boolean,
    val caps: List<Pair<String, String>>, // name to qualitys
    val backup: Boolean = false,
    val backupRank: Int = 0,
    val hasUpdateUrl: Boolean = false,
    val canRollback: Boolean = false,
)

data class MinimalLxState(
    val activeName: String = "平台原音源",
    val scripts: List<MinimalLxScript> = emptyList(),
    val busy: Boolean = false,
    val message: String = "",
    val failed: Boolean = false,
    val selectedId: String = "",
    val autoDowngrade: Boolean = true,
    val autoSwitch: Boolean = true,
    val retries: Int = 0,
    val preferredSource: String = "",
    val routing: String = "lx-first",
    val scriptFallback: Boolean = false,
    val priority: List<String> = emptyList(),
    val qualities: List<Pair<String, String>> = emptyList(),
)

data class MinimalTools(
    val version: Long = -1L,
    val page: String = "",
    val quality: MinimalQualityState = MinimalQualityState(),
    val effects: MinimalEffectsState = MinimalEffectsState(),
    val lyrics: MinimalLyricsState = MinimalLyricsState(),
    val lx: MinimalLxState = MinimalLxState(),
) {
    companion object {
        fun parse(value: JSONObject?): MinimalTools? {
            if (value == null) return null
            val version = value.optLong("v", -1L).takeIf { it >= 0 } ?: return null
            val qualityJson = value.optJSONObject("quality")
            val effectsJson = value.optJSONObject("effects")
            val lyricsJson = value.optJSONObject("lyrics")
            val lxJson = value.optJSONObject("lx")
            if (qualityJson == null || effectsJson == null || lyricsJson == null || lxJson == null) return null
            val optionsJson = qualityJson.optJSONArray("options")
            val parsedOptions = if (optionsJson != null) {
                (0 until optionsJson.length()).mapNotNull { idx ->
                    val item = optionsJson.optJSONObject(idx) ?: return@mapNotNull null
                    val optId = item.optString("id", "").take(32)
                    val optLabel = item.optString("label", "").take(32)
                    if (optId.isEmpty() || optLabel.isEmpty()) return@mapNotNull null
                    MinimalQualityOption(
                        id = optId,
                        label = optLabel,
                        subtitle = item.optString("subtitle", "").take(80),
                        dimension = item.optString("dimension", "conventional").take(24),
                        availability = item.optString("availability", "available").take(32),
                        availabilityText = item.optString("availabilityText", "").take(48),
                        selectable = item.optBoolean("selectable", true),
                    )
                }
            } else emptyList()
            val parsedPlatforms = qualityJson.optJSONArray("platforms")?.let { list ->
                (0 until minOf(list.length(), 16)).mapNotNull { idx ->
                    val item = list.optJSONObject(idx) ?: return@mapNotNull null
                    val key = item.optString("key", "").take(64)
                    val label = item.optString("label", "").take(60)
                    if (key.isEmpty() || label.isEmpty()) return@mapNotNull null
                    MinimalSourcePlatform(
                        key = key,
                        id = item.optString("id", "").take(48),
                        label = label,
                        subtitle = item.optString("subtitle", "").take(96),
                        badge = item.optString("badge", "").take(32),
                        isOriginal = item.optBoolean("isOriginal", false),
                        active = item.optBoolean("active", false),
                        selected = item.optBoolean("selected", false),
                    )
                }
            }.orEmpty()
            val parsedChannels = qualityJson.optJSONArray("channels")?.let { list ->
                (0 until minOf(list.length(), 16)).mapNotNull { idx ->
                    val item = list.optJSONObject(idx) ?: return@mapNotNull null
                    val key = item.optString("key", "").take(80)
                    val label = item.optString("label", "").take(80)
                    if (key.isEmpty() || label.isEmpty()) return@mapNotNull null
                    MinimalSourceChannel(
                        key = key,
                        id = item.optString("id", "").take(64),
                        label = label,
                        subtitle = item.optString("subtitle", "").take(120),
                        badge = item.optString("badge", "").take(32),
                        healthy = item.optBoolean("healthy", true),
                        active = item.optBoolean("active", false),
                        selected = item.optBoolean("selected", false),
                    )
                }
            }.orEmpty()
            val quality = MinimalQualityState(
                current = qualityJson.optString("current", ""),
                currentLabel = qualityJson.optString("currentLabel", ""),
                preferredLabel = qualityJson.optString("preferredLabel", ""),
                outputRoute = qualityJson.optString("outputRoute", ""),
                actual = qualityJson.optString("actual", ""),
                specs = qualityJson.optString("specs", "").take(120),
                status = qualityJson.optString("status", "").take(120),
                source = qualityJson.optString("source", "").take(60),
                originalSource = qualityJson.optString("originalSource").take(120),
                songTitle = qualityJson.optString("songTitle").take(200),
                artist = qualityJson.optString("artist", "").take(160),
                sourceKindLabel = qualityJson.optString("sourceKindLabel", "").take(32),
                actualQualityLabel = qualityJson.optString("actualQualityLabel", "").take(80),
                sourceMode = qualityJson.optString("sourceMode", "auto").take(16),
                activeChoiceKey = qualityJson.optString("activeChoiceKey", "auto").take(80),
                activeChoiceLabel = qualityJson.optString("activeChoiceLabel", "自动选择").take(80),
                autoSubtitle = qualityJson.optString("autoSubtitle", "").take(120),
                canSwitchSources = qualityJson.optBoolean("canSwitchSources", false),
                sourceDisabledReason = qualityJson.optString("sourceDisabledReason", "").take(120),
                platforms = parsedPlatforms,
                channels = parsedChannels,
                channelsHint = qualityJson.optString("channelsHint", "").take(160),
                attempts = qualityJson.optJSONArray("attempts")?.let { list -> (0 until minOf(list.length(), 12)).map { list.optString(it).take(180) } }.orEmpty(),
                sourceChoices = qualityJson.optJSONArray("choices")?.let { list -> (0 until minOf(list.length(), 16)).mapNotNull {
                    list.optJSONObject(it)?.let { item -> item.optString("key").take(180) to item.optString("label").take(120) }
                } }.orEmpty(),
                searchingSources = qualityJson.optBoolean("searchingSources"),
                reported = qualityJson.optString("reported", "").take(32),
                switching = qualityJson.optBoolean("switching", false),
                downgraded = qualityJson.optBoolean("downgraded", false),
                notice = qualityJson.optString("notice", "").take(240),
                error = qualityJson.optString("error", ""),
                local = qualityJson.optBoolean("local", false),
                options = parsedOptions,
            )
            val gains = JSONArray()
            (0 until 10).forEach { index -> gains.put(effectsJson.optJSONArray("gains")?.optInt(index, 0) ?: 0) }
            val effectValues = JSONArray()
            val effectsRaw = effectsJson.optJSONObject("effects")
            (0 until 9).forEach { index ->
                val key = EFFECT_KEYS[index]
                effectValues.put((effectsRaw?.optDouble(key, 0.0) ?: 0.0).toFloat())
            }
            val officialList = ArrayList<MinimalSoundscapeCard>()
            val officialRaw = effectsJson.optJSONArray("officialSoundscapes")
            if (officialRaw != null) {
                (0 until officialRaw.length()).forEach { index ->
                    val row = officialRaw.optJSONObject(index) ?: return@forEach
                    officialList += MinimalSoundscapeCard(
                        id = row.optString("id", ""),
                        name = row.optString("name", ""),
                        englishName = row.optString("englishName", ""),
                        accentHint = row.optString("accentHint", ""),
                        tagline = row.optString("tagline", ""),
                    )
                }
            }
            val userRecipeList = ArrayList<MinimalUserRecipeItem>()
            val userRaw = effectsJson.optJSONArray("userRecipes")
            if (userRaw != null) {
                (0 until userRaw.length()).forEach { index ->
                    val row = userRaw.optJSONObject(index) ?: return@forEach
                    userRecipeList += MinimalUserRecipeItem(
                        id = row.optString("id", ""),
                        name = row.optString("name", ""),
                        sharePayload = row.optString("sharePayload", ""),
                    )
                }
            }
            val aiJson = effectsJson.optJSONObject("aiTuner")
            val aiPresets = ArrayList<MinimalAiSimplePreset>()
            val aiPresetsRaw = aiJson?.optJSONArray("simplePresets")
            if (aiPresetsRaw != null) {
                (0 until aiPresetsRaw.length()).forEach { index ->
                    val row = aiPresetsRaw.optJSONObject(index) ?: return@forEach
                    aiPresets += MinimalAiSimplePreset(
                        id = row.optString("id", ""),
                        title = row.optString("title", ""),
                        subtitle = row.optString("subtitle", ""),
                    )
                }
            }
            val aiFeedbacks = ArrayList<MinimalAiFeedbackOption>()
            val aiFeedbacksRaw = aiJson?.optJSONArray("feedbackOptions")
            if (aiFeedbacksRaw != null) {
                (0 until aiFeedbacksRaw.length()).forEach { index ->
                    val row = aiFeedbacksRaw.optJSONObject(index) ?: return@forEach
                    aiFeedbacks += MinimalAiFeedbackOption(
                        id = row.optString("id", ""),
                        label = row.optString("label", ""),
                    )
                }
            }
            val aiFollowUps = ArrayList<String>()
            val aiFollowUpsRaw = aiJson?.optJSONArray("followUpSuggestions")
            if (aiFollowUpsRaw != null) {
                (0 until aiFollowUpsRaw.length()).forEach { index ->
                    val txt = aiFollowUpsRaw.optString(index, "").trim()
                    if (txt.isNotEmpty()) aiFollowUps += txt
                }
            }
            val aiTunerState = MinimalAiTunerState(
                mode = aiJson?.optString("mode", "simple") ?: "simple",
                busy = aiJson?.optBoolean("busy", false) ?: false,
                testMode = aiJson?.optBoolean("testMode", true) ?: true,
                activeSimplePresetId = aiJson?.optString("activeSimplePresetId", "") ?: "",
                lastPrompt = aiJson?.optString("lastPrompt", "") ?: "",
                explanation = aiJson?.optString("explanation", "") ?: "",
                error = aiJson?.optString("error", "") ?: "",
                notice = aiJson?.optString("notice", "") ?: "",
                canUndo = aiJson?.optBoolean("canUndo", false) ?: false,
                canRedo = aiJson?.optBoolean("canRedo", false) ?: false,
                hasRecipe = aiJson?.optBoolean("hasRecipe", false) ?: false,
                abActive = aiJson?.optBoolean("abActive", false) ?: false,
                abSlot = aiJson?.optString("abSlot", "A") ?: "A",
                abWinner = aiJson?.optString("abWinner", "") ?: "",
                abSummaryA = aiJson?.optString("abSummaryA", "") ?: "",
                abSummaryB = aiJson?.optString("abSummaryB", "") ?: "",
                simplePresets = aiPresets,
                feedbackOptions = aiFeedbacks,
                preferCloudAi = aiJson?.optBoolean("preferCloudAi", false) ?: false,
                cloudAvailable = aiJson?.optBoolean("cloudAvailable", false) ?: false,
                cloudReason = aiJson?.optString("cloudReason", "") ?: "",
                sourceLabel = aiJson?.optString("sourceLabel", "") ?: "",
                recipeName = aiJson?.optString("recipeName", "") ?: "",
                currentEntryId = aiJson?.optString("currentEntryId", "") ?: "",
                aiCallsRemaining = aiJson?.optInt("aiCallsRemaining", 0) ?: 0,
                followUpSuggestions = aiFollowUps,
            )
            val proJson = effectsJson.optJSONObject("pro")
            val proState = MinimalProEntitlementState(
                tier = proJson?.optString("tier", "free") ?: "free",
                isPro = proJson?.optBoolean("isPro", false) ?: false,
                isLifetime = proJson?.optBoolean("isLifetime", false) ?: false,
                proExpiresAt = proJson?.optLong("proExpiresAt", 0L) ?: 0L,
                aiCallsRemaining = proJson?.optInt("aiCallsRemaining", 0) ?: 0,
                paidAiCallsRemaining = proJson?.optInt("paidAiCallsRemaining", 0) ?: 0,
                promoAiCallsRemaining = proJson?.optInt("promoAiCallsRemaining", 0) ?: 0,
                promoExpiresAt = proJson?.optLong("promoExpiresAt", 0L) ?: 0L,
                entitlementSource = proJson?.optString("entitlementSource", "free") ?: "free",
                isInternalTester = proJson?.optBoolean("isInternalTester", false) ?: false,
                hasBoundDevice = proJson?.optBoolean("hasBoundDevice", false) ?: false,
                busy = proJson?.optBoolean("busy", false) ?: false,
                notice = proJson?.optString("notice", "") ?: "",
                error = proJson?.optString("error", "") ?: "",
                recoveryCode = proJson?.optString("recoveryCode", "") ?: "",
            )
            val promoJson = effectsJson.optJSONObject("promo")
            val promoState = MinimalPromoCampaignState(
                visible = promoJson?.optBoolean("visible", false) ?: false,
                active = promoJson?.optBoolean("active", false) ?: false,
                claimed = promoJson?.optBoolean("claimed", false) ?: false,
                isPreview = promoJson?.optBoolean("isPreview", false) ?: false,
                soldOut = promoJson?.optBoolean("soldOut", false) ?: false,
                aiEnabled = promoJson?.optBoolean("aiEnabled", false) ?: false,
                claimPaused = promoJson?.optBoolean("claimPaused", false) ?: false,
                campaignId = promoJson?.optString("campaignId", "") ?: "",
                name = promoJson?.optString("name", "") ?: "",
                subtitle = promoJson?.optString("subtitle", "") ?: "",
                description = promoJson?.optString("description", "") ?: "",
                maxClaims = promoJson?.optInt("maxClaims", 0) ?: 0,
                claimedCount = promoJson?.optInt("claimedCount", 0) ?: 0,
                remainingClaims = promoJson?.optInt("remainingClaims", 0) ?: 0,
                trialDays = promoJson?.optInt("trialDays", 7) ?: 7,
                aiCallsPerClaim = promoJson?.optInt("aiCallsPerClaim", 2) ?: 2,
                startsAt = promoJson?.optLong("startsAt", 0L) ?: 0L,
                endsAt = promoJson?.optLong("endsAt", 0L) ?: 0L,
                busy = promoJson?.optBoolean("busy", false) ?: false,
                notice = promoJson?.optString("notice", "") ?: "",
                error = promoJson?.optString("error", "") ?: "",
            )
            val effects = MinimalEffectsState(
                enabled = effectsJson.optBoolean("enabled", false),
                preset = effectsJson.optString("preset", "flat"),
                gains = (0 until 10).map { index -> gains.getInt(index) },
                effectValues = (0 until 9).map { index -> effectValues.getDouble(index).toFloat() },
                activeRecipeId = effectsJson.optString("activeRecipeId", "builtin-flat"),
                activeIntensity = effectsJson.optDouble("activeIntensity", 1.0).toFloat().coerceIn(0f, 1f),
                styleMode = effectsJson.optString("styleMode", "natural"),
                vintageVinylNoise = effectsJson.optBoolean("vintageVinylNoise", false),
                headroomDb = effectsJson.optDouble("headroomDb", 0.0).toFloat(),
                bypass = effectsJson.optBoolean("bypass", false),
                officialSoundscapes = officialList,
                userRecipes = userRecipeList,
                aiTuner = aiTunerState,
                pro = proState,
                promo = promoState,
            )
            val sources = ArrayList<Pair<String, String>>()
            val sourcesRaw = lyricsJson.optJSONArray("sources")
            if (sourcesRaw != null) {
                (0 until sourcesRaw.length()).forEach { index ->
                    val row = sourcesRaw.optJSONObject(index) ?: return@forEach
                    sources += row.optString("id", "") to row.optString("label", "")
                }
            }
            val lyrics = MinimalLyricsState(
                title = lyricsJson.optString("title", ""),
                artist = lyricsJson.optString("artist", ""),
                local = lyricsJson.optBoolean("local", false),
                navi = lyricsJson.optBoolean("navi", false),
                sources = sources,
                selected = lyricsJson.optString("selected", ""),
                offsetMs = lyricsJson.optInt("offsetMs", 0),
                busy = lyricsJson.optBoolean("busy", false),
                message = lyricsJson.optString("message", ""),
                hasOnlineOverride = lyricsJson.optBoolean("hasOnlineOverride", false),
            )
            val scripts = ArrayList<MinimalLxScript>()
            val scriptsRaw = lxJson.optJSONArray("scripts")
            if (scriptsRaw != null) {
                (0 until scriptsRaw.length()).forEach { index ->
                    val row = scriptsRaw.optJSONObject(index) ?: return@forEach
                    val caps = ArrayList<Pair<String, String>>()
                    val capsRaw = row.optJSONArray("caps")
                    if (capsRaw != null) {
                        (0 until capsRaw.length()).forEach { capIndex ->
                            val cap = capsRaw.optJSONObject(capIndex) ?: return@forEach
                            caps += cap.optString("name", "") to cap.optString("qualitys", "")
                        }
                    }
                    scripts += MinimalLxScript(
                        id = row.optString("id", ""),
                        name = row.optString("name", ""),
                        meta = row.optString("meta", ""),
                        active = row.optBoolean("active", false),
                        backup = row.optBoolean("backup", false),
                        backupRank = row.optInt("backupRank", 0),
                        caps = caps,
                        hasUpdateUrl = row.optBoolean("hasUpdateUrl", false),
                        canRollback = row.optBoolean("canRollback", false),
                    )
                }
            }
            val lx = MinimalLxState(
                activeName = lxJson.optString("activeName", "平台原音源"),
                scripts = scripts,
                busy = lxJson.optBoolean("busy", false),
                message = lxJson.optString("message", ""),
                failed = lxJson.optBoolean("failed", false),
                selectedId = lxJson.optString("selectedId", ""),
                autoDowngrade = lxJson.optJSONObject("policy")?.optBoolean("autoDowngrade", true) ?: true,
                autoSwitch = lxJson.optJSONObject("policy")?.optBoolean("autoSwitch", true) ?: true,
                retries = lxJson.optJSONObject("policy")?.optInt("retries", 0) ?: 0,
                preferredSource = lxJson.optJSONObject("policy")?.optString("preferredSource", "") ?: "",
                routing = lxJson.optJSONObject("policy")?.optString("routing", "lx-first") ?: "lx-first",
                scriptFallback = lxJson.optJSONObject("policy")?.optBoolean("scriptFallback", false) ?: false,
                priority = lxJson.optJSONObject("policy")?.optJSONArray("priority")?.let { rows -> (0 until rows.length()).map { rows.optString(it) } } ?: emptyList(),
                qualities = lxJson.optJSONArray("qualities")?.let { rows ->
                    (0 until rows.length()).mapNotNull { index ->
                        val row = rows.optJSONObject(index) ?: return@mapNotNull null
                        row.optString("value", "") to row.optString("label", "")
                    }
                } ?: emptyList(),
            )
            return MinimalTools(
                version = version,
                page = value.optString("page", ""),
                quality = quality,
                effects = effects,
                lyrics = lyrics,
                lx = lx,
            )
        }

        /** 与 JS `AUDIO_EFFECT_CONTROLS` 同序的效果参数键。 */
        val EFFECT_KEYS = arrayOf(
            "highpass", "lowpass", "drive", "crush", "wow", "noise", "width", "space", "punch",
        )
    }
}
