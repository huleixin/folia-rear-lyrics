package io.github.huleixin.tingyu.pro

import org.json.JSONObject
import java.util.Locale

internal fun canonicalRecoveryInput(input: String): String =
    input.trim().uppercase(Locale.ROOT).filter { it in 'A'..'Z' || it in '0'..'9' }

internal val recoveryTerminalCodes = setOf(
    "invalid_recovery_input", "recovery_not_found", "recovery_consumed", "recovery_conflict",
    "device_limit_reached", "device_proof_invalid", "device_key_mismatch", "account_suspended",
)

internal fun recoveryErrorMessage(code: String): String = when (code) {
    "device_restore_unavailable" -> "本机未登记可恢复授权、授权已失效或暂时无法验证，请使用恢复码。"
    "device_restore_unsupported" -> "此设备不支持本机恢复，请使用恢复码。"
    "recovery_proof_required" -> "为保护账号，需先使用原恢复码完成完整验证，再执行此操作。"
    "invalid_recovery_input" -> "请输入有效的账户恢复码"
    "recovery_not_found", "recovery_consumed" -> "恢复码无效或已失效，请使用最新保存的恢复码"
    "device_limit_reached" -> "已达到设备数量上限，请在原设备解绑后再试"
    "device_proof_invalid", "device_key_mismatch" -> "设备验证未通过，请联系开发者处理"
    "recovery_conflict" -> "恢复状态已变化，请核对最新恢复码后重试"
    "account_suspended", "pro_account_suspended", "account_disabled" -> "账户暂不可用，请联系开发者"
    "pro_device_not_bound" -> "当前设备尚未绑定权益账户"
    "beta_shop_auth_required" -> "请先激活听屿内测资格"
    "rate_limit", "rate_limited" -> "操作过于频繁，请稍后重试"
    "network_error" -> "连接未完成，请稍后重试"
    "local_storage_error" -> "暂时无法保存请求，请稍后重试"
    "recovery_response_invalid" -> "暂未确认操作结果，请刷新权益状态后重试"
    else -> "操作未完成，请稍后重试或联系开发者"
}

internal fun recoveryFailure(code: String): JSONObject = JSONObject().put("ok", false)
    .put("code", code).put("message", recoveryErrorMessage(code))
