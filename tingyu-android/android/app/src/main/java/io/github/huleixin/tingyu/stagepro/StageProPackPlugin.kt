package io.github.huleixin.tingyu.stagepro

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import io.github.huleixin.tingyu.pro.ProAuthManager
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import org.json.JSONObject

@CapacitorPlugin(name = "TingyuStageProPack")
class StageProPackPlugin : Plugin() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO.limitedParallelism(1))
    private var runtimeSubscription: java.io.Closeable? = null
    private var outputSubscription: java.io.Closeable? = null
    private val manager by lazy { StageProPackManager.get(context) }

    override fun load() {
        manager.initializeEnabled()
        scope.launch {
            ProAuthManager.entitlementState.map { ProAuthManager.stageProEntitled() }.distinctUntilChanged()
                .collect { manager.onEntitlementChanged() }
        }
        scope.launch {
            manager.state.map { it.smartEnabled to it.installedRevision }.distinctUntilChanged().collect {
                notifyListeners("packChanged", JSObject().put("smartEnabled", it.first))
            }
        }
    }

    @PluginMethod
    fun state(call: PluginCall) {
        call.resolve(JSObject().put("smartEnabled", manager.state.value.smartEnabled))
    }

    @PluginMethod
    fun inlinePackState(call: PluginCall) {
        if (!ProAuthManager.stageProEntitled()) { call.reject("not_entitled"); return }
        val pack = manager.state.value
        call.resolve(JSObject().put("phase", pack.phase)
            .put("resourceBytes", pack.resourceBytes ?: JSONObject.NULL)
            .put("installed", pack.installedRevision != null))
    }

    @PluginMethod
    fun inlinePackAction(call: PluginCall) {
        if (!ProAuthManager.stageProEntitled()) { call.reject("not_entitled"); return }
        when (call.getString("op")) {
            "refresh" -> manager.refresh()
            "download" -> manager.download()
            "cancel" -> manager.cancel()
            else -> { call.reject("unknown_operation"); return }
        }
        call.resolve()
    }

    @PluginMethod
    fun rules(call: PluginCall) {
        scope.launch {
            call.resolve(JSObject().put("rules", manager.installedRules() ?: JSONObject.NULL))
        }
    }

    @PluginMethod
    fun runtimeState(call: PluginCall) {
        scope.launch {
            ensureRuntimeEvents()
            call.resolve(JSObject(StageProRuntime.snapshotReady(context).toString()))
        }
    }

    @PluginMethod
    fun runtimeAction(call: PluginCall) {
        scope.launch {
            ensureRuntimeEvents()
            call.resolve(JSObject(StageProRuntime.action(context,call.data).toString()))
        }
    }

    @PluginMethod
    fun features(call: PluginCall) {
        val data = call.data
        StageProRuntime.offerFeatures(context,data.optString("trackId"),data.optDouble("bpm"),
            data.optDouble("energy"),data.optString("genre"))
        call.resolve()
    }

    private fun ensureRuntimeEvents() {
        if (runtimeSubscription == null) {
            runtimeSubscription = StageProRuntime.listen { state ->
                scope.launch { notifyListeners("runtimeChanged",JSObject(state.toString())) }
            }
        }
        if (outputSubscription == null) {
            outputSubscription = StageProRuntime.listenOutput { state ->
                scope.launch { notifyListeners("runtimeOutput",JSObject(state.toString())) }
            }
        }
    }

    override fun handleOnDestroy() {
        runtimeSubscription?.close()
        runtimeSubscription = null
        outputSubscription?.close()
        outputSubscription = null
        if (io.github.huleixin.tingyu.pro.ProAuthManager.stageProEntitled()) {
            StageProRuntime.setScreenActive(context,"front",false,false)
        }
        scope.cancel()
        super.handleOnDestroy()
    }
}

