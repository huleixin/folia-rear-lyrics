package io.github.huleixin.tingyu.chrome

import org.json.JSONArray
import org.json.JSONObject

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/SupportLinks.kt
// Pure helpers for the support sheets; kept free of Android framework calls so the
// JVM tests can pin the QQ join contract without a device.

internal data class CommunityGroupsSnapshot(
    val revision: Long,
    val footerHint: String,
    val groups: List<CommunityGroupInfo>,
    val updatedAt: Long = 0L,
)

internal data class JoinTargetPlan(
    val inviteUrl: String,
    val qqProtocolUri: String?,
    val browserUrl: String?,
    val normalizedNumber: String,
)

object SupportLinks {
    /** 群号只保留数字，防止把「群号：123456」这类粘贴内容直接送进跳转链接。 */
    fun normalizeGroupId(raw: String): String = raw.filter { it.isDigit() }

    /**
     * QQ 群资料卡跳转协议。未配置或群号为空时返回 null（调用方据此回退到邀请链接/复制群号，
     * 绝不跳向一个错误的群）。
     */
    fun groupJoinUri(groupId: String): String? {
        val normalized = normalizeGroupId(groupId)
        if (normalized.isEmpty()) return null
        return "mqqapi://card/show_pslcard?src_type=internal&version=1&uin=$normalized&card_type=group&source=qrcode"
    }

    /** 保存到相册的文件名（不含扩展名）。 */
    fun qrFileName(channel: String): String = "tingyu_${channel}_qr_${System.currentTimeMillis()}"

    /** 构建单群跳转方案，严格原样保留 joinUrl，绝不截断、不重编码或改写参数。 */
    internal fun resolveJoinPlan(group: CommunityGroupInfo): JoinTargetPlan {
        val normalized = normalizeGroupId(group.groupNumber)
        val rawInvite = group.joinUrl.trim().takeIf {
            it.startsWith("https://") || it.startsWith("mqqapi://")
        }.orEmpty()
        val browserUrl = rawInvite.takeIf { it.startsWith("https://") }
        return JoinTargetPlan(
            inviteUrl = rawInvite,
            qqProtocolUri = groupJoinUri(normalized),
            browserUrl = browserUrl,
            normalizedNumber = normalized,
        )
    }

    internal fun sortAndFilterVisible(groups: List<CommunityGroupInfo>): List<CommunityGroupInfo> =
        groups
            .filter { it.visible && normalizeGroupId(it.groupNumber).isNotEmpty() && it.name.isNotBlank() }
            .sortedWith(compareBy<CommunityGroupInfo> { it.sortOrder }.thenBy { it.id })

    internal fun parseCommunityGroupsPayload(rawJson: String?): CommunityGroupsSnapshot? {
        if (rawJson.isNullOrBlank()) return null
        return try {
            val root = JSONObject(rawJson)
            if (!root.has("groups")) return null
            val arr = root.optJSONArray("groups") ?: return null
            val parsed = ArrayList<CommunityGroupInfo>(arr.length())
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val id = obj.optString("id", "").trim()
                val name = obj.optString("name", "").trim()
                val number = normalizeGroupId(obj.optString("groupNumber", ""))
                if (id.isEmpty() || name.isEmpty() || number.isEmpty()) continue
                val rawUrl = obj.optString("joinUrl", "").trim()
                val safeUrl = if (rawUrl.startsWith("https://") || rawUrl.startsWith("mqqapi://")) rawUrl else ""
                val visible = if (obj.has("visible")) obj.optBoolean("visible", true) else true
                parsed.add(
                    CommunityGroupInfo(
                        id = id,
                        name = name,
                        groupNumber = number,
                        status = CommunityGroupStatus.fromWire(obj.optString("status", "normal")),
                        sortOrder = obj.optInt("sortOrder", i + 1),
                        visible = visible,
                        joinUrl = safeUrl,
                        description = obj.optString("description", "").trim(),
                        updatedAt = obj.optLong("updatedAt", 0L),
                    ),
                )
            }
            val hint = root.optString("footerHint", SupportConfig.defaultCommunityFooterHint)
                .trim()
                .ifEmpty { SupportConfig.defaultCommunityFooterHint }
            CommunityGroupsSnapshot(
                revision = root.optLong("revision", 1L),
                footerHint = hint,
                groups = sortAndFilterVisible(parsed),
                updatedAt = root.optLong("updatedAt", 0L),
            )
        } catch (_: Exception) {
            null
        }
    }

    internal fun serializeCommunityGroupsPayload(snapshot: CommunityGroupsSnapshot): String {
        val arr = JSONArray()
        for (g in snapshot.groups) {
            arr.put(
                JSONObject().apply {
                    put("id", g.id)
                    put("name", g.name)
                    put("groupNumber", g.groupNumber)
                    put("status", g.status.wireValue)
                    put("sortOrder", g.sortOrder)
                    put("visible", g.visible)
                    put("joinUrl", g.joinUrl)
                    put("description", g.description)
                    put("updatedAt", g.updatedAt)
                },
            )
        }
        return JSONObject().apply {
            put("schemaVersion", 1)
            put("revision", snapshot.revision)
            put("footerHint", snapshot.footerHint)
            put("updatedAt", snapshot.updatedAt)
            put("groups", arr)
        }.toString()
    }
}
