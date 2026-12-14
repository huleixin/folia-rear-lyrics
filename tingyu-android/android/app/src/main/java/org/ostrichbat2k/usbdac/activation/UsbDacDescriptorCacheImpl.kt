/*
 * Copyright (c) 2026 libusbdac Project
 * UsbDacDescriptorCacheImpl.kt is part of libusbdac (Tingyu SharedPreferences + JSON adaptation).
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
 */

package org.ostrichbat2k.usbdac.activation

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import org.ostrichbat2k.usbdac.protocol.SyncType
import org.ostrichbat2k.usbdac.protocol.UacFeedbackEndpoint
import org.ostrichbat2k.usbdac.protocol.UacPlaybackTopology
import org.ostrichbat2k.usbdac.protocol.UacStreamFormat

/** A device's resolved topology and Clock Source rate ranges, as [UsbDacDescriptorCache] hands it back. */
internal data class CachedUsbDacDescriptor(
    val topology: UacPlaybackTopology,
    val clockSupportedRates: List<Pair<Int, Int>>,
)

/**
 * Persists each device's resolved [UacPlaybackTopology] and Clock Source supported-rate ranges
 * across activations, keyed by USB vendor+product ID, using SharedPreferences + org.json
 * (Schema v6 matching upstream libusbdac v0.3.0 without requiring Room/KSP codegen).
 */
internal class UsbDacDescriptorCacheImpl(context: Context) : UsbDacDescriptorCache {
    private val prefs =
        context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    override fun get(vendorId: Int, productId: Int): CachedUsbDacDescriptor? {
        val raw = prefs.getString(keyFor(vendorId, productId), null) ?: return null
        return try {
            val root = JSONObject(raw)
            if (root.optInt("schemaVersion", 0) != SCHEMA_VERSION) return null
            val formatsArr = root.optJSONArray("formats") ?: return null
            if (formatsArr.length() == 0) return null
            val formats = mutableListOf<UacStreamFormat>()
            for (i in 0 until formatsArr.length()) {
                val f = formatsArr.optJSONObject(i) ?: continue
                val ratesArr = f.optJSONArray("sampleRates") ?: JSONArray()
                val rates = mutableListOf<Int>()
                for (r in 0 until ratesArr.length()) {
                    rates.add(ratesArr.optInt(r))
                }
                val fbAddr = f.optInt("feedbackEndpointAddress", -1)
                val feedbackEndpoint =
                    if (fbAddr >= 0) {
                        UacFeedbackEndpoint(
                            address = fbAddr,
                            maxPacketSize = f.optInt("feedbackMaxPacketSize", -1),
                            bInterval = f.optInt("feedbackBInterval", -1),
                        )
                    } else {
                        null
                    }
                val syncOrd = f.optInt("syncType", 0).coerceIn(0, SyncType.entries.size - 1)
                formats.add(
                    UacStreamFormat(
                        alternateSetting = f.optInt("alternateSetting"),
                        bitResolution = f.optInt("bitResolution"),
                        subslotSize = f.optInt("subslotSize"),
                        clusterDescriptorId = f.optInt("clusterDescriptorId", -1),
                        endpointAddress = f.optInt("endpointAddress"),
                        maxPacketSize = f.optInt("maxPacketSize"),
                        syncType = SyncType.entries[syncOrd],
                        sampleRates = rates,
                        bInterval = f.optInt("bInterval", 1),
                        hasSamplingFrequencyControl = f.optBoolean("hasSamplingFrequencyControl", true),
                        feedbackEndpoint = feedbackEndpoint,
                    )
                )
            }
            if (formats.isEmpty()) return null
            val topology =
                UacPlaybackTopology(
                    configurationValue = root.optInt("configurationValue"),
                    controlInterfaceNumber = root.optInt("controlInterfaceNumber"),
                    streamingInterfaceNumber = root.optInt("streamingInterfaceNumber"),
                    uacVersion = root.optInt("uacVersion"),
                    clockSourceId = root.optInt("clockSourceId", -1),
                    declaredVolumeChannels = root.getJSONArray("volumeChannels").let { a -> (0 until a.length()).map(a::getInt) },
                    outputFeatureUnitId = root.optInt("outputFeatureUnitId", -1),
                    mixerUnitId = root.optInt("mixerUnitId", -1),
                    mixerInputChannelBase = root.optInt("mixerInputChannelBase", 1),
                    powerDomainId = root.optInt("powerDomainId", -1),
                    powerDomainD1RecoveryUs = root.optInt("powerDomainD1RecoveryUs", 0),
                    powerDomainD2RecoveryUs = root.optInt("powerDomainD2RecoveryUs", 0),
                    channelCount = root.optInt("channelCount", 2),
                    formats = formats,
                    clockFrequencyWritable = root.optBoolean("clockFrequencyWritable", true),
                    clockValidityReadable = root.optBoolean("clockValidityReadable", true),
                    clockSelectorId = root.optInt("clockSelectorId", -1),
                    clockSelectorPin = root.optInt("clockSelectorPin", 0),
                )
            val rangesStr = root.optString("clockSupportedRatesEncoded", "")
            CachedUsbDacDescriptor(
                topology = topology,
                clockSupportedRates = rangesStr.decodeRanges(),
            )
        } catch (_: Throwable) {
            null
        }
    }

    override fun put(
        vendorId: Int,
        productId: Int,
        topology: UacPlaybackTopology,
        clockSupportedRates: List<Pair<Int, Int>>,
    ) {
        try {
            val formatsArr = JSONArray()
            for (format in topology.formats) {
                val ratesArr = JSONArray()
                format.sampleRates.forEach { ratesArr.put(it) }
                formatsArr.put(
                    JSONObject()
                        .put("alternateSetting", format.alternateSetting)
                        .put("bitResolution", format.bitResolution)
                        .put("subslotSize", format.subslotSize)
                        .put("clusterDescriptorId", format.clusterDescriptorId)
                        .put("endpointAddress", format.endpointAddress)
                        .put("maxPacketSize", format.maxPacketSize)
                        .put("syncType", format.syncType.ordinal)
                        .put("sampleRates", ratesArr)
                        .put("bInterval", format.bInterval)
                        .put("feedbackEndpointAddress", format.feedbackEndpoint?.address ?: -1)
                        .put("feedbackMaxPacketSize", format.feedbackEndpoint?.maxPacketSize ?: -1)
                        .put("feedbackBInterval", format.feedbackEndpoint?.bInterval ?: -1)
                        .put("hasSamplingFrequencyControl", format.hasSamplingFrequencyControl)
                )
            }
            val root =
                JSONObject()
                    .put("schemaVersion", SCHEMA_VERSION)
                    .put("vendorId", vendorId)
                    .put("productId", productId)
                    .put("configurationValue", topology.configurationValue)
                    .put("controlInterfaceNumber", topology.controlInterfaceNumber)
                    .put("streamingInterfaceNumber", topology.streamingInterfaceNumber)
                    .put("uacVersion", topology.uacVersion)
                    .put("clockSourceId", topology.clockSourceId)
                    .put("outputFeatureUnitId", topology.outputFeatureUnitId)
                    .put("volumeChannels", JSONArray(topology.declaredVolumeChannels))
                    .put("mixerUnitId", topology.mixerUnitId)
                    .put("mixerInputChannelBase", topology.mixerInputChannelBase)
                    .put("powerDomainId", topology.powerDomainId)
                    .put("powerDomainD1RecoveryUs", topology.powerDomainD1RecoveryUs)
                    .put("powerDomainD2RecoveryUs", topology.powerDomainD2RecoveryUs)
                    .put("channelCount", topology.channelCount)
                    .put("clockSupportedRatesEncoded", clockSupportedRates.encodeRanges())
                    .put("clockFrequencyWritable", topology.clockFrequencyWritable)
                    .put("clockValidityReadable", topology.clockValidityReadable)
                    .put("clockSelectorId", topology.clockSelectorId)
                    .put("clockSelectorPin", topology.clockSelectorPin)
                    .put("formats", formatsArr)
            prefs.edit().putString(keyFor(vendorId, productId), root.toString()).apply()
        } catch (_: Throwable) {}
    }

    fun clearAll() {
        prefs.edit().clear().apply()
    }

    private fun keyFor(vendorId: Int, productId: Int) = "dac_${vendorId}_$productId"

    companion object {
        private const val PREFS_NAME = "tingyu_usb_dac_descriptor_cache_v6"
        private const val SCHEMA_VERSION = 7
    }
}

private fun List<Pair<Int, Int>>.encodeRanges(): String =
    joinToString(",") { "${it.first}-${it.second}" }

private fun String.decodeRanges(): List<Pair<Int, Int>> =
    if (isEmpty()) {
        emptyList()
    } else {
        split(",").mapNotNull { pair ->
            val parts = pair.split("-")
            if (parts.size == 2) {
                val min = parts[0].toIntOrNull()
                val max = parts[1].toIntOrNull()
                if (min != null && max != null) min to max else null
            } else {
                null
            }
        }
    }
