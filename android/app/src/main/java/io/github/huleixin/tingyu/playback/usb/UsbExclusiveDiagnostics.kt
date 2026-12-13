package io.github.huleixin.tingyu.playback.usb

import android.hardware.usb.UsbDevice
import java.util.UUID

/** Observes initialization without changing USB routing, retries or ownership. No serial numbers. */
object UsbExclusiveDiagnostics {
    private val active = ThreadLocal<Attempt?>()

    class Attempt(val device: UsbDevice) {
        val id: String = UUID.randomUUID().toString()
        var stage: String = "connection"
        var failureStage: String = ""
        var reason: String = ""

        fun event(name: String, step: String, status: String, detail: String = "", fields: Map<String, Any?> = emptyMap()) {
            val safeDetail = io.github.huleixin.tingyu.feedback.CrashPrivacy.text(detail).take(360)
            stage = step
            if (status == "failed") {
                failureStage = step
                reason = safeDetail
            }
            UsbDiagnosticsLedger.record(name, if (status == "failed") "ERROR" else "INFO", safeDetail.ifEmpty { status },
                fields + mapOf("attemptId" to id, "stage" to step, "status" to status,
                    "simulated" to UsbDiagnosticsLedger.simulatedModeActive,
                    "reason" to safeDetail, "vid" to device.vendorId, "pid" to device.productId,
                    "deviceName" to (device.productName ?: "USB Audio")))
        }

        fun failureLabel(): String = when (failureStage) {
            "permission" -> "USB 访问权限被拒绝或取消"
            "connection" -> "无法打开 USB 设备连接"
            "descriptor-read" -> "读取 UAC 描述符失败"
            "descriptor-parse" -> "UAC 描述符解析失败，未找到可用播放拓扑"
            "configuration" -> "USB 配置切换失败"
            "interface-lookup" -> "未找到 UAC 控制或播放接口"
            "interface-claim" -> "USB 接口申请失败（系统返回失败，可能被占用或设备已断开）"
            "format" -> "未找到可用的 PCM 位深或声道格式"
            "format-select" -> "USB 播放接口格式切换失败"
            "sample-rate" -> if (reason.contains("No declared sample rate")) "所选 PCM 格式没有可用采样率" else "USB 采样率协商失败"
            "controls" -> "USB 音量、静音或时钟控制初始化失败"
            "detached" -> "USB 设备已断开或初始化已取消"
            else -> "独占初始化或 UAC 描述符识别失败"
        }
    }

    fun <T> observe(device: UsbDevice, block: (Attempt) -> T): T {
        val attempt = Attempt(device)
        active.set(attempt)
        attempt.event("usb-exclusive-init", "connection", "started")
        try {
            return block(attempt)
        } catch (error: Exception) {
            val reason = "${error.javaClass.simpleName}: ${error.message}"
            attempt.event("usb-exclusive-init", attempt.stage, "failed", reason)
            throw error
        } finally {
            active.remove()
        }
    }

    fun step(name: String, stage: String, success: Boolean, reason: String = "", fields: Map<String, Any?> = emptyMap()) {
        active.get()?.event(name, stage, if (success) "success" else "failed", reason, fields)
    }

    fun stage(stage: String) { active.get()?.stage = stage }

    fun transfer(name: String, stage: String, returnCode: Int, fields: Map<String, Any?> = emptyMap()) {
        active.get()?.event(name, stage, "observed", "controlTransfer=$returnCode", fields + ("returnCode" to returnCode))
    }

    fun deviceEvent(device: UsbDevice?, name: String, status: String, reason: String = "", fields: Map<String, Any?> = emptyMap()) {
        val stage = when (name) {
            "usb-device-enumerate" -> "enumeration"
            "usb-device-detached" -> "detached"
            else -> "permission"
        }
        val safeReason = io.github.huleixin.tingyu.feedback.CrashPrivacy.text(reason).take(360)
        UsbDiagnosticsLedger.record(name, if (status == "failed") "WARN" else "INFO", safeReason.ifEmpty { status },
            fields + mapOf("vid" to (device?.vendorId ?: 0), "pid" to (device?.productId ?: 0),
                "deviceName" to (device?.productName ?: "USB Audio"), "stage" to stage,
                "status" to status, "reason" to safeReason))
        if (name == "usb-permission-result" && status == "failed" && device != null) {
            val attempt = Attempt(device)
            attempt.event("usb-exclusive-init", "permission", "started")
            attempt.event("usb-exclusive-init", "permission", "failed", reason)
        }
    }
}
