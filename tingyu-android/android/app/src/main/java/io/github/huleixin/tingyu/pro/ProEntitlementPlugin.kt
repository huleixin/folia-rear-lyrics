package io.github.huleixin.tingyu.pro

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import android.content.SharedPreferences
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.cancel
import org.json.JSONObject

// android/app/src/main/java/io/github/huleixin/tingyu/pro/ProEntitlementPlugin.kt
// Capacitor 插件：向 JS 层暴露听屿音效 Pro 权益查询、卡密兑换、换机恢复、设备解绑与 PoP 签名云端 AI 调用。

@CapacitorPlugin(name = "TingyuPro")
class ProEntitlementPlugin : Plugin() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val manager by lazy { ProAuthManager(context) }
    private val store by lazy { ProAuthStore(context) }
    private var entitlementListener: SharedPreferences.OnSharedPreferenceChangeListener? = null
    private val onAiQuotaSnapshotChanged: (SharedAiQuotaSnapshot) -> Unit = { snap ->
        notifyListeners("sharedAiQuotaChanged", JSObject.fromJSONObject(snap.toJson()))
    }

    override fun load() {
        ProAuthManager.sharedAiSnapshotListeners.add(onAiQuotaSnapshotChanged)
        scope.launch {
            ProAuthManager.entitlementState.collect { ent ->
                notifyListeners("entitlementChanged", JSObject.fromJSONObject(ent.toJson()))
            }
        }
        scope.launch {
            val (ent, snap) = manager.loadInitialAuthoritativeState()
            if (ent.deviceToken.isNotBlank()) manager.refreshStatus(force = false)
            if (snap.hasConfirmedQuota || snap.status == SharedAiQuotaStatus.UNAVAILABLE) {
                notifyListeners("sharedAiQuotaChanged", JSObject.fromJSONObject(snap.toJson()))
            }
        }
        entitlementListener = store.observeEntitlement {
            manager.getEntitlementSnapshot()
        }
    }

    override fun handleOnResume() {
        super.handleOnResume()
        scope.launch {
            if (manager.getEntitlementSnapshot().deviceToken.isNotBlank()) manager.refreshStatus(force = false)
            else manager.retryAutomaticRestoreIfNeeded()
        }
    }

    override fun handleOnDestroy() {
        scope.cancel()
        ProAuthManager.sharedAiSnapshotListeners.remove(onAiQuotaSnapshotChanged)
        entitlementListener?.let(store::stopObservingEntitlement)
        entitlementListener = null
        super.handleOnDestroy()
    }

    @PluginMethod
    fun getStatus(call: PluginCall) {
        val snap = manager.getEntitlementSnapshot().toJson()
        call.resolve(JSObject.fromJSONObject(snap))
    }

    @PluginMethod
    fun redeemCard(call: PluginCall) {
        val code = call.getString("code").orEmpty()
        scope.launch {
            val res = manager.redeemCard(code)
            call.resolve(JSObject.fromJSONObject(res))
        }
    }

    @PluginMethod
    fun recoverAccount(call: PluginCall) {
        val recoveryCode = call.getString("recoveryCode").orEmpty()
        scope.launch {
            val res = manager.recoverAccount(recoveryCode)
            call.resolve(JSObject.fromJSONObject(res))
        }
    }

    @PluginMethod
    fun refreshStatus(call: PluginCall) {
        scope.launch {
            val res = manager.refreshStatus()
            call.resolve(JSObject.fromJSONObject(res))
        }
    }

    @PluginMethod
    fun unbindDevice(call: PluginCall) {
        scope.launch {
            val res = manager.unbindCurrentDevice()
            call.resolve(JSObject.fromJSONObject(res))
        }
    }

    @PluginMethod
    fun resetRecoveryCode(call: PluginCall) {
        scope.launch {
            val res = manager.resetRecoveryCode()
            call.resolve(JSObject.fromJSONObject(res))
        }
    }

    @PluginMethod
    fun getPromoStatus(call: PluginCall) {
        scope.launch {
            val res = manager.getPromoStatus()
            call.resolve(JSObject.fromJSONObject(res))
        }
    }

    @PluginMethod
    fun claimPromoCampaign(call: PluginCall) {
        val campaignId = call.getString("campaignId").orEmpty()
        scope.launch {
            val res = manager.claimPromoCampaign(campaignId)
            call.resolve(JSObject.fromJSONObject(res))
        }
    }

    @PluginMethod
    fun callCloudAi(call: PluginCall) {
        val raw = call.getString("payloadJson").orEmpty()
        val payload = try { JSONObject(raw) } catch (_: Throwable) {
            call.resolve(JSObject.fromJSONObject(JSONObject().put("ok", false).put("code", "invalid_json").put("message", "请求格式无效")))
            return
        }
        scope.launch {
            val res = manager.callProtectedAiTuner(payload)
            call.resolve(JSObject.fromJSONObject(res))
        }
    }

    @PluginMethod
    fun getCachedSharedAiStatus(call: PluginCall) {
        scope.launch {
            val (_, snap) = manager.loadInitialAuthoritativeState()
            call.resolve(JSObject.fromJSONObject(snap.toJson().put("ok", true)))
        }
    }

    @PluginMethod
    fun getSharedAiStatus(call: PluginCall) {
        scope.launch {
            try { call.resolve(JSObject.fromJSONObject(manager.sharedAiStatus())) }
            catch (_: Exception) { call.resolve(JSObject().put("ok", false)) }
        }
    }
}
