package io.github.huleixin.tingyu.lyrics

import org.junit.After
import org.junit.Assert.*
import org.junit.Test

class CarLyricsDiagnosticsTest {
    @After fun reset() {
        CarLyricsDiagnostics.update(CarLyricsDiagnosticState())
    }

    @Test fun snapshotDistinguishesPhoneSubmissionFromVehicleConfirmation() {
        CarLyricsDiagnostics.update(CarLyricsDiagnosticState(
            enabled = true, deviceConnected = true, deviceIdHash = "hash", deviceKind = "car",
            protocol = CarLyricsProtocol.VIVO_UCAR.key, protocolAvailable = false,
            lyricsStatus = "ready", lineIndex = 2, lineCount = 10, offsetMs = 500,
            lastPushAtMs = System.currentTimeMillis(), metadataSubmitted = true,
            vehicleConfirmed = null, reason = CarLyricsReason.SUBMITTED_UNCONFIRMED,
            detail = "已提交整首 LRC，车机是否滚动无法确认",
            degradation = "vivo 车联不可用，已降级为蓝牙兼容",
        ))
        val json = CarLyricsDiagnostics.snapshotJson()
        assertEquals("vivo_ucar", json.getString("protocol"))
        assertEquals(2, json.getInt("lineIndex"))
        assertEquals(10, json.getInt("lineCount"))
        assertTrue(json.getBoolean("metadataSubmitted"))
        assertTrue(json.isNull("vehicleConfirmed"))
        assertEquals("submitted_unconfirmed", json.getString("reason"))
        assertEquals("vivo 车联不可用，已降级为蓝牙兼容", json.getString("degradation"))
        assertTrue(CarLyricsDiagnostics.localSummary().contains("车机已确认: 未确认"))
    }

    @Test fun manualConfirmationAndRecordedPushRemainSeparateFields() {
        CarLyricsDiagnostics.update(CarLyricsDiagnosticState(
            enabled = true, deviceConnected = true, protocol = CarLyricsProtocol.AVRCP.key,
            metadataSubmitted = false, vehicleConfirmed = true,
        ))
        CarLyricsDiagnostics.recordPush(CarLyricsProtocol.AVRCP, true, "已提交 AVRCP 元数据")
        val value = CarLyricsDiagnostics.state.value
        assertTrue(value.metadataSubmitted)
        assertTrue(value.vehicleConfirmed == true)
        assertEquals("avrcp", value.protocol)
        assertEquals("已提交 AVRCP 元数据", value.detail)
        assertTrue(value.lastPushAtMs > 0)
    }

    @Test fun degradedPushKeepsSubmissionButReportsProtocolUnavailable() {
        CarLyricsDiagnostics.update(CarLyricsDiagnosticState(
            enabled = true, deviceConnected = true, protocol = CarLyricsProtocol.AVRCP.key,
            degradation = "vivo 车联不可用，已降级为蓝牙兼容",
        ))
        CarLyricsDiagnostics.recordPush(CarLyricsProtocol.AVRCP, true, "已提交 AVRCP 元数据")
        val value = CarLyricsDiagnostics.state.value
        assertTrue(value.metadataSubmitted)
        assertEquals(CarLyricsReason.PROTOCOL_UNAVAILABLE, value.reason)
        assertEquals("vivo 车联不可用，已降级为蓝牙兼容", value.degradation)
        assertEquals("avrcp", value.protocol)
    }

    @Test fun failedTestUsesInternalErrorAndDoesNotClaimSubmission() {
        CarLyricsDiagnostics.recordTest(CarLyricsProtocol.AVRCP, false, "缺少蓝牙连接权限")
        val value = CarLyricsDiagnostics.state.value
        assertFalse(value.metadataSubmitted)
        assertEquals(CarLyricsReason.INTERNAL_ERROR, value.reason)
        assertEquals("缺少蓝牙连接权限", value.detail)
        assertTrue(value.lastTestAtMs > 0)
    }
}
