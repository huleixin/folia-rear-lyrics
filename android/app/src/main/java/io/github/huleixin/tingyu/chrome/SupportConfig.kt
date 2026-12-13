package io.github.huleixin.tingyu.chrome

import io.github.huleixin.tingyu.R

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/SupportConfig.kt
// 「支持与交流」唯一的素材配置与交流群默认兜底配置位置：
// 不接入任何应用内支付、不请求用户支付信息、不会自动弹出任何赞赏请求。

internal enum class CommunityGroupStatus(val wireValue: String, val label: String) {
    RECOMMENDED("recommended", "推荐加入"),
    NORMAL("normal", "正常"),
    NEARLY_FULL("nearly_full", "即将满员"),
    FULL("full", "已满员");

    companion object {
        fun fromWire(raw: String?): CommunityGroupStatus = when (raw?.trim()?.lowercase()) {
            "recommended" -> RECOMMENDED
            "nearly_full" -> NEARLY_FULL
            "full" -> FULL
            else -> NORMAL
        }
    }
}

internal data class CommunityGroupInfo(
    val id: String,
    val name: String,
    val groupNumber: String,
    val status: CommunityGroupStatus,
    val sortOrder: Int,
    val visible: Boolean = true,
    val joinUrl: String = "",
    val description: String = "",
    val updatedAt: Long = 0L,
)

object SupportConfig {
    // 微信赞赏码：res/drawable-nodpi/support_wechat_qr.png
    val wechatRewardQr: Int = R.drawable.support_wechat_qr

    // 支付宝收款码：res/drawable-nodpi/support_alipay_qr.jpg
    val alipayQr: Int = R.drawable.support_alipay_qr

    // 保留旧版单一交流群号与邀请链接字段，确保兼容性与现有调用方行为不被破坏。
    const val qqGroupId: String = "991539402"
    const val qqGroupInvite: String = "https://qm.qq.com/q/F8DX8ixdD2"

    const val defaultCommunityFooterHint: String = "各交流群交流内容一致，无需重复加入。"

    // 听屿合伙人 2 群 完整万能加群链接（按字面量原样保留，不得截断或重编码）。
    const val qqGroup2Invite: String =
        "https://qun.qq.com/universal-share/share?ac=1&authKey=Nf17lO2cjTsWoq83J43ob3RCJNipHxntV8GKkFd3gOjWFoqdvDPQdcx9HKPwuxST&busi_data=eyJncm91cENvZGUiOiIxMDUzOTg0OTg3IiwidG9rZW4iOiJTTVBBS3FCSVVocEROamxwNkNqTGU1eGZnZUtURzJHMDhxTnR2cWhtVkJKYU5lZk4zUnRuenhQWnl2a3hsWGt3IiwidWluIjoiMjQ3MzI5NzA1MyJ9&data=7VYXLnC3VGmfWYwWrV0GNd0yMLOX4xluHOibFyZA-ava7KPffp8aruaQv1glPPeBBTK7PGygf3eN11bR3WXbNA&svctype=4&tempid=h5_group_info"

    internal val defaultCommunityGroups: List<CommunityGroupInfo> = listOf(
        CommunityGroupInfo(
            id = "tingyu-partner-2",
            name = "听屿合伙人 2 群",
            groupNumber = "1053984987",
            status = CommunityGroupStatus.RECOMMENDED,
            sortOrder = 1,
            visible = true,
            joinUrl = qqGroup2Invite,
        ),
        CommunityGroupInfo(
            id = "tingyu-partner-1",
            name = "听屿合伙人 1 群",
            groupNumber = qqGroupId,
            status = CommunityGroupStatus.NEARLY_FULL,
            sortOrder = 2,
            visible = true,
            joinUrl = qqGroupInvite,
        ),
    )
}
