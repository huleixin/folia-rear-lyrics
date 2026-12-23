package io.github.huleixin.tingyu.lx

import org.json.JSONArray
import org.json.JSONObject

// 平台与音质映射 + musicInfo 构造 —— 与 WebView 侧
// src/services/lxSource/selection.ts / contract.ts / musicInfo.ts 逐一对应。
//
// 原生必须自己拼出和 JS 一模一样的 musicInfo，否则脚本拿到的身份不同，
// 取回来的是另一首歌（或者取不到）。
object LxPlatform {

    private val PROVIDER_TO_SOURCE = mapOf(
        "netease" to "wy",
        "qq" to "tx",
        "kugou" to "kg",
        "kuwo" to "kw",
        "migu" to "mg",
    )
    private val SOURCES = setOf("kw", "kg", "tx", "wy", "mg", "local")

    val STANDARD_QUALITIES = arrayOf("128k", "320k", "flac", "flac24bit")
    val EXTENDED_QUALITIES = arrayOf("hires", "atmos", "atmos_plus", "master")
    val EXTRA_PROTOCOL_QUALITIES = arrayOf("dolby", "atmos_master", "sky", "vivid", "jyeffect")
    val QUALITIES = STANDARD_QUALITIES + EXTENDED_QUALITIES
    val ALL_QUALITIES = QUALITIES + EXTRA_PROTOCOL_QUALITIES

    private val ALIASES = mapOf(
        "128k" to "128k",
        "320k" to "320k",
        "flac" to "flac",
        "flac24bit" to "flac24bit",
        "flac_24bit" to "flac24bit",
        "flac24" to "flac24bit",
        "hires" to "hires",
        "hi-res" to "hires",
        "hi_res" to "hires",
        "atmos" to "atmos",
        "atmos_plus" to "atmos_plus",
        "atmos2" to "atmos_plus",
        "atmos_2" to "atmos_plus",
        "master" to "master",
        "dolby" to "dolby",
        "atmos_master" to "atmos_master",
        "sky" to "sky",
        "vivid" to "vivid",
        "jyeffect" to "jyeffect",
    )

    private val STEREO_ORDER = listOf("128k", "320k", "flac", "flac24bit", "hires", "master")
    private val STEREO_DOWNGRADE_TAIL = listOf("hires", "flac24bit", "flac", "320k", "128k")

    fun canonicalQuality(raw: String?): String? {
        if (raw == null) return null
        return ALIASES[raw.trim().lowercase(java.util.Locale.ROOT)]
    }

    fun isSpatialQuality(quality: String?): Boolean = when (quality) {
        "atmos", "atmos_plus", "dolby", "atmos_master", "sky", "vivid" -> true
        else -> false
    }

    /** providerId → 洛雪平台 key。不认识就返回 null，绝不猜一个。 */
    fun sourceFor(providerId: String?): String? {
        val value = providerId?.trim()?.lowercase() ?: return null
        if (value.startsWith("lx-")) {
            val source = value.substring(3)
            return source.takeIf { SOURCES.contains(it) }
        }
        return PROVIDER_TO_SOURCE[value]
    }

    private fun candidateChain(preference: String?, autoDowngrade: Boolean, skipSpatial: Boolean): List<String> = when (preference ?: "high") {
        "atmos_plus", "atmos_master" -> {
            val primary = if (preference == "atmos_master") listOf("atmos_master", "atmos_plus") else listOf("atmos_plus")
            if (skipSpatial) {
                if (autoDowngrade) STEREO_DOWNGRADE_TAIL else emptyList()
            } else if (autoDowngrade) {
                primary + listOf("atmos", "dolby") + STEREO_DOWNGRADE_TAIL
            } else {
                primary
            }
        }
        "atmos", "dolby", "sky", "vivid" -> {
            val primary = listOf(preference!!)
            val alt = when (preference) {
                "dolby" -> listOf("atmos")
                "atmos" -> listOf("dolby")
                else -> listOf("atmos", "dolby")
            }
            if (skipSpatial) {
                if (autoDowngrade) STEREO_DOWNGRADE_TAIL else emptyList()
            } else if (autoDowngrade) {
                primary + alt + STEREO_DOWNGRADE_TAIL
            } else {
                primary
            }
        }
        "jyeffect" -> if (autoDowngrade) listOf("jyeffect") + STEREO_DOWNGRADE_TAIL else listOf("jyeffect")
        else -> {
            val target = when (preference ?: "high") {
                "standard" -> "128k"
                "high" -> "320k"
                "lossless" -> "flac"
                "flac24bit" -> "flac24bit"
                "hires" -> "hires"
                "master" -> "master"
                else -> "320k"
            }
            if (!autoDowngrade) listOf(target)
            else STEREO_ORDER.subList(0, STEREO_ORDER.indexOf(target) + 1).reversed()
        }
    }

    /** Compute eligible LX quality attempts preserving spatial/stereo orthogonality and autoDowngrade policy. */
    @JvmOverloads
    fun attemptsFor(
        preference: String?,
        supported: List<String>,
        autoDowngrade: Boolean = true,
        skipSpatial: Boolean = false,
    ): List<String> {
        val canonicalSupported = supported.mapNotNull { canonicalQuality(it) }.toSet()
        val seen = LinkedHashSet<String>()
        candidateChain(preference, autoDowngrade, skipSpatial).forEach { candidate ->
            if (canonicalSupported.contains(candidate)) seen.add(candidate)
        }
        return seen.toList()
    }

    fun recordingAttempts(attempts: List<String>, info: JSONObject, automatic: Boolean): List<String> {
        val map = info.optJSONObject("_types") ?: return attempts
        if (!automatic || attempts.none { it in STANDARD_QUALITIES && map.has(it) }) return attempts
        return attempts.filter { it !in STANDARD_QUALITIES || map.has(it) }
    }

    /** Map canonical LX quality to the exact wire string declared by this script platform. */
    fun wireTypeFor(canonical: String, wireMap: Map<String, String>?): String {
        return wireMap?.get(canonical) ?: canonical
    }

    /** Next lower preference tier when an LX stream fails Media3 decode or upstream playback (only when autoDowngrade is enabled). */
    fun nextDowngradePreference(preference: String?, supported: List<String>, skipSpatial: Boolean): String {
        val currentAttempts = attemptsFor(preference, supported, autoDowngrade = true, skipSpatial = false)
        if (currentAttempts.isEmpty()) return ""
        val nextKey = if (skipSpatial && isSpatialQuality(currentAttempts.first())) {
            attemptsFor(preference, supported, autoDowngrade = true, skipSpatial = true).firstOrNull()
        } else {
            currentAttempts.drop(1).firstOrNull()
        } ?: return ""
        return when (nextKey) {
            "128k" -> "standard"
            "320k" -> "high"
            "flac" -> "lossless"
            "flac24bit" -> "flac24bit"
            "hires" -> "hires"
            "master" -> "master"
            "atmos" -> "atmos"
            "atmos_plus" -> "atmos_plus"
            else -> nextKey
        }
    }

    /** 偏好音质 → 脚本能给的档位，拿不到就往下降一档（与 chooseLxQuality 同规则）。 */
    fun qualityFor(preference: String?, supported: List<String>): String {
        val attempts = attemptsFor(preference, supported, autoDowngrade = true)
        if (attempts.isNotEmpty()) return attempts.first()
        return supported.firstOrNull { canonicalQuality(it) != null } ?: throw IllegalArgumentException("音源不支持任何可用音质")
    }

    /** 把脚本 inited 里声明的 sources 收敛成能力表：只要能取 musicUrl 的平台。 */
    fun validateCapabilities(value: Any?): Map<String, List<String>> = validateCapabilitySnapshot(value).capabilities

    data class CapabilitySnapshot(
        val capabilities: Map<String, List<String>>,
        val wireQualities: Map<String, Map<String, String>>,
    )

    fun validateCapabilitySnapshot(value: Any?): CapabilitySnapshot {
        val capabilities = LinkedHashMap<String, List<String>>()
        val wireQualities = LinkedHashMap<String, Map<String, String>>()
        val root = value as? JSONObject ?: return CapabilitySnapshot(capabilities, wireQualities)
        val keys = root.keys()
        while (keys.hasNext()) {
            val key = keys.next()
            if (!SOURCES.contains(key)) continue
            val item = root.opt(key) as? JSONObject ?: continue
            if (item.optString("type") != "music") continue
            val actions = item.optJSONArray("actions") ?: continue
            var hasMusicUrl = false
            for (i in 0 until actions.length()) if (actions.optString(i) == "musicUrl") hasMusicUrl = true
            if (!hasMusicUrl && !(key == "local" && (0 until actions.length()).any { actions.optString(it) in setOf("lyric", "pic") })) continue
            val declared = item.optJSONArray("qualitys")
            val qualitySet = LinkedHashSet<String>()
            val wire = LinkedHashMap<String, String>()
            if (declared != null) {
                for (i in 0 until declared.length()) {
                    val raw = declared.optString(i)
                    val canonical = canonicalQuality(raw) ?: continue
                    if (qualitySet.add(canonical)) {
                        val trimmed = raw.trim()
                        if (trimmed != canonical) wire[canonical] = trimmed
                    }
                }
            }
            val preWire = item.optJSONObject("wireQualities")
            if (preWire != null) {
                val wireKeys = preWire.keys()
                while (wireKeys.hasNext()) {
                    val wk = wireKeys.next()
                    val canonical = canonicalQuality(wk) ?: continue
                    val value = preWire.optString(wk).trim()
                    if (qualitySet.contains(canonical) && value.isNotEmpty()) wire[canonical] = value
                }
            }
            val ordered = ALL_QUALITIES.filter { qualitySet.contains(it) }
            if (ordered.isNotEmpty() || key == "local") {
                capabilities[key] = if (key == "local") emptyList() else ordered
                if (wire.isNotEmpty() && key != "local") wireQualities[key] = wire
            }
        }
        return CapabilitySnapshot(capabilities, wireQualities)
    }

    /**
     * 脚本要的 musicInfo。字段与 WebView 侧 buildLxMusicInfo 一致：
     * 少了任何一个，依赖它的脚本就会换一条链路或者报错，而不是"取到别的歌"。
     */
    fun musicInfo(
        source: String,
        providerId: String,
        mediaId: String,
        title: String,
        artist: String,
        album: String,
        durationSeconds: Long,
        artwork: String,
        providerData: String,
        qualitys: List<String>,
    ): JSONObject {
        require(sourceFor(providerId) == source) { "歌曲 ID 与来源平台不一致" }
        val data = try {
            if (providerData.isBlank()) JSONObject() else JSONObject(providerData)
        } catch (_: Throwable) {
            JSONObject()
        }
        val numericWy = mediaId.toLongOrNull()?.takeIf { source == "wy" && it in 0..9_007_199_254_740_991L }
        val songmid = firstValue(data, "songMid", "songmid") ?: numericWy ?: mediaId
        val songId = firstValue(data, "songId") ?: if(source == "wy") songmid else mediaId
        val albumId = firstValue(data, "albumId", "albumMid") ?: JSONObject.NULL
        val strMediaMid = firstText(data, "strMediaMid", "mediaMid") ?: songmid
        val hash = firstText(data, "hash") ?: mediaId
        val types = JSONArray()
        val typeMap = JSONObject()
        // Use the selected recording only. Never manufacture high-tier hashes from its identity.
        fun add(raw: String?, value: Any?) {
            val type = canonicalQuality(raw) ?: return
            if (value == null || value == JSONObject.NULL || value == false || value == "" || value == 0) return
            val item = typeMap.optJSONObject(type) ?: JSONObject().also {
                typeMap.put(type, it)
                types.put(it)
            }
            if (value is JSONObject) value.keys().forEach { item.put(it, value.opt(it)) }
            item.put("type", type)
        }
        for (key in listOf("qualitys", "types")) {
            val list = data.optJSONArray(key) ?: continue
            for (i in 0 until list.length()) {
                val value = list.opt(i)
                add(if (value is JSONObject) value.optString("type") else value as? String, value)
            }
        }
        for (key in listOf("_qualitys", "_types")) {
            val map = data.optJSONObject(key) ?: continue
            map.keys().forEach { add(it, map.opt(it)) }
        }
        val minutes = durationSeconds / 60
        val seconds = durationSeconds % 60
        val interval = "$minutes:" + seconds.toString().padStart(2, '0')
        val info = JSONObject()
            .put("id", mediaId)
            .put("name", title)
            .put("singer", artist)
            .put("source", source)
            .put("songmid", songmid)
            .put("songId", songId)
            .put("strMediaMid", strMediaMid)
            .put("albumId", albumId)
            .put("albumMid", firstText(data, "albumMid") ?: "")
            .put("hash", hash)
            .put("copyrightId", firstText(data, "copyrightId") ?: "")
            .put("interval", interval)
            .put("albumName", album)
            .put("img", artwork)
            .put("types", types)
            .put("_types", typeMap)
            .put("typeUrl", JSONObject())
        val meta = JSONObject()
            .put("songId", if (source == "tx") songmid else songId)
            .put("id", if (source == "tx") songId else JSONObject.NULL)
            .put("albumName", album)
            .put("picUrl", artwork)
            .put("qualitys", types)
            .put("_qualitys", typeMap)
            .put("hash", hash)
            .put("strMediaMid", strMediaMid)
            .put("albumMid", firstText(data, "albumMid") ?: "")
            .put("albumId", albumId)
            .put("copyrightId", firstText(data, "copyrightId") ?: "")
        listOf("lrcUrl", "mrcUrl", "trcUrl").forEach { key ->
            val value = firstText(data, key)
            if (!value.isNullOrEmpty()) meta.put(key, value)
        }
        info.put("meta", meta)
        // 音源脚本还会读 providerData 里剩下的原平台字段（例如 kg 的 hash 之外的东西）。
        val keys = data.keys()
        while (keys.hasNext()) {
            val key = keys.next()
            if (!info.has(key)) info.put(key, data.opt(key))
        }
        return info
    }

    private fun firstValue(data: JSONObject, vararg names: String): Any? = names.firstNotNullOfOrNull { name ->
        data.opt(name)?.takeIf { it is Number || it is String && it.isNotBlank() }
    }

    private fun firstText(data: JSONObject, vararg names: String): String? {
        names.forEach { name ->
            val value = data.opt(name)
            if (value != null && value != JSONObject.NULL) {
                val text = value.toString().trim()
                if (text.isNotEmpty()) return text
            }
        }
        return null
    }
}
