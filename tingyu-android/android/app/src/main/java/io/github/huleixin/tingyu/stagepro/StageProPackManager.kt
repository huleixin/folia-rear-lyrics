package io.github.huleixin.tingyu.stagepro

import android.content.Context
import android.system.Os
import io.github.huleixin.tingyu.BuildConfig
import io.github.huleixin.tingyu.pro.ProAuthManager
import io.github.huleixin.tingyu.update.UpdateTrustAnchors
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import okhttp3.Call
import org.json.JSONObject
import java.io.File

data class PackState(
    val phase: String = "idle",
    val installedRevision: Int? = null,
    val availableRevision: Int? = null,
    val resourceBytes: Long? = null,
    val localBytes: Long = 0L,
    val transferredBytes: Long = 0L,
    val errorCode: String? = null,
    val smartEnabled: Boolean = false,
    val lastNetworkTrace:StageProNetworkTrace?=null,
)

class StageProPackManager internal constructor(
    context: Context,
    private val transport: StageProPackTransport = StageProPackTransport(
        StageProPackTransport.rawBase("stable"),
        { pack -> StageProPackTransport.releaseAssetUrl("stable", pack) },
        rawMirrorEnabled = true, // Existing reviewed CNB raw mirror; identical signed resource bytes, no public workshop packages.
    ),
    private val policy: StageProPackPolicy = StageProPackPolicy.forChannel(BuildConfig.VERSION_CODE, "stable"),
    storageChannel: String = "private_beta",
    private val entitled: () -> Boolean = { ProAuthManager.stageProEntitled() },
) {
    private val app = context.applicationContext
    private val isStableStorage = storageChannel == "stable"
    private val dataDir = File(app.noBackupFilesDir, if (isStableStorage) "stage-pro-stable" else "stage-pro")
    private val installed = File(dataDir, "installed.json")
    private val floor = app.getSharedPreferences(if (isStableStorage) "stage-pro-pack-version-stable" else "stage-pro-pack-version", Context.MODE_PRIVATE)
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val lock = Any()
    private val mutableState = MutableStateFlow(PackState())
    val state = mutableState.asStateFlow()
    private var busy = false
    private var canceled = false
    private var active: Call? = null
    private var remote: StageProDescriptor? = null
    private var current: StageProDescriptor? = null
    private var data: JSONObject? = null
    private var inspected = false
    private var localError: String? = null


    // Call on an IO dispatcher. Rules never leave native storage when entitlement is absent.
    fun installedRules(): JSONObject? = synchronized(lock) {
        if (!entitled() || !floor.getBoolean("smart-enabled", false)) return@synchronized null
        readInstalled()
        data?.let { JSONObject(it.toString()) }
    }

    // Signed resources are independent from which display currently chooses smart mode.
    internal fun rulesForRuntime(): JSONObject? = synchronized(lock) {
        if (!entitled()) return@synchronized null
        readInstalled()
        data?.let { JSONObject(it.toString()) }
    }

    fun initializeEnabled() {
        if (entitled() && floor.getBoolean("smart-enabled", false)) loadLocal()
    }

    fun setSmartEnabled(enabled: Boolean) {
        scope.launch {
            synchronized(lock) {
                if (enabled) {
                    if (!entitled() || busy) return@launch
                    readInstalled()
                    if (current == null) return@launch
                }
                floor.edit().putBoolean("smart-enabled", enabled).apply()
                val snapshot = state.value
                mutableState.value = snapshot.copy(smartEnabled = enabled && entitled() && current != null)
            }
        }
    }

    fun onEntitlementChanged() {
        if (entitled()) {
            initializeEnabled()
        } else synchronized(lock) {
            active?.cancel()
            mutableState.value = state.value.copy(smartEnabled = false)
        }
    }

    fun loadLocal() {
        scope.launch {
            synchronized(lock) {
                if (!busy) {
                    readInstalled()
                    report(when {
                        remote != null && current == null -> "ready"
                        (remote?.revision ?: 0) > (current?.revision ?: 0) -> "update_available"
                        current != null -> "installed"
                        localError != null -> "failed"
                        else -> "idle"
                    }, error = localError)
                }
            }
        }
    }

    fun refresh() = task("checking", true) {
        val candidate = policy.descriptor(transport.manifest(::track))
        synchronized(lock) {
            availableCheck(candidate)
            remote = candidate
            if (current == null) "ready" else if (candidate.revision > current!!.revision)
                "update_available" else "installed"
        }
    }

    fun download() = task("downloading", true) {
        val candidate = synchronized(lock) {
            (remote ?: throw PackException("manifest_required")).also(::availableCheck)
        }
        if (!dataDir.isDirectory && !dataDir.mkdirs()) throw PackException("storage")
        val partial = File(dataDir, "${candidate.filename}.part")
        dataDir.listFiles()?.filter { it.name.endsWith(".part") && it != partial }?.forEach { it.delete() }
        requirePack(dataDir.usableSpace >= (candidate.bytes - partial.length()).coerceAtLeast(0L) +
            PACK_FILE_LIMIT + 65536L, "no_space")
        try {
            transport.fetch(candidate, partial, ::track) { bytes ->
                synchronized(lock) { checkRunning(); report("downloading", bytes) }
            }
            synchronized(lock) { checkRunning(); report("verifying", candidate.bytes.toLong()) }
            val bytes = partial.inputStream().use { it.boundedBytes(RULES_LIMIT) }
            val rules = policy.rules(candidate, bytes)
            val document = JSONObject().put("manifest", candidate.raw)
                .put("rules", StageProPackPolicy.encode(bytes)).toString().toByteArray()
            synchronized(lock) {
                availableCheck(candidate)
                val staging = File(dataDir, "install.tmp")
                try {
                    staging.outputStream().use { stream -> stream.write(document); stream.fd.sync() }
                    Os.rename(staging.absolutePath, installed.absolutePath)
                } finally { staging.delete() }
                floor.edit().putInt("revision", candidate.revision).putString("sha256", candidate.sha256).commit()
                current = candidate
                data = rules
                localError = null
                partial.delete()
                "installed"
            }
        } catch (error: PackException) {
            if (error.code == "data_integrity" || error.code == "data_schema" || error.code == "data_oversize") partial.delete()
            throw error
        }
    }

    fun cancel() {
        synchronized(lock) {
            if (!busy || state.value.phase !in setOf("checking", "downloading", "verifying")) return
            canceled = true
            active?.cancel()
        }
    }

    fun remove() = task("removing", false) {
        synchronized(lock) {
            installed.delete()
            dataDir.listFiles()?.filter { (it.name.endsWith(".part") || it.name == "install.tmp") }?.forEach { it.delete() }
            requirePack(!installed.exists() && dataDir.listFiles()?.none { it.name.endsWith(".part") } != false,
                "storage")
            floor.edit().putBoolean("smart-enabled", false).apply()
            current = null
            data = null
            localError = null
            "removed"
        }
    }

    private fun readInstalled() {
        if (inspected) return
        inspected = true
        if (!installed.exists()) {localError=null;return}
        try {
            val doc = installed.inputStream().use { JSONObject(it.boundedBytes(PACK_FILE_LIMIT).decodeToString()) }
            val manifest = policy.descriptor(doc.getString("manifest"))
            verifyFloor(manifest)
            val verified = policy.rules(manifest, StageProPackPolicy.decode(doc.getString("rules")))
            current = manifest
            data = verified
            localError = null
        } catch (e: Exception) {
            // Never use unverified local bytes, but distinguish damaged/incompatible from never downloaded.
            current=null;data=null
            localError=(e as? PackException)?.code?:"storage_integrity"
        }
    }

    private fun report(phase: String, bytes: Long = 0L, error: String? = null) {
        val stored = dataDir.listFiles()?.filter { it.isFile }?.sumOf { it.length() } ?: 0L
        mutableState.value = PackState(phase, current?.revision, remote?.revision,
            remote?.bytes?.toLong(), stored, bytes, error, entitled() && current != null && floor.getBoolean("smart-enabled", false),transport.networkTrace)
    }

    private fun verifyFloor(candidate: StageProDescriptor) {
        val revision = maxOf(floor.getInt("revision", 0), current?.revision ?: 0)
        requirePack(candidate.revision >= revision, "pack_rollback")
        val expected = if (current?.revision == revision) current?.sha256 else floor.getString("sha256", null)
        requirePack(candidate.revision != revision || expected == null || expected == candidate.sha256, "pack_revision_conflict")
    }

    private fun checkRunning() {
        requirePack(!canceled, "canceled")
        requirePack(entitled(), "not_entitled")
    }

    private fun availableCheck(candidate: StageProDescriptor) {
        checkRunning()
        verifyFloor(candidate)
    }

    private fun track(call: Call) {
        synchronized(lock) { checkRunning(); active = call }
    }

    private fun task(phase: String, needsEntitlement: Boolean, work: () -> String) {
        synchronized(lock) {
            if (busy) return
            busy = true
            canceled = false
        }
        scope.launch {
            var end = "failed"
            var errorCode: String? = null
            try {
                synchronized(lock) {
                    if (needsEntitlement) checkRunning()
                    readInstalled()
                    report(phase)
                }
                end = work()
            } catch (error: Exception) {
                errorCode = (error as? PackException)?.code ?: "pack_io"
            } finally {
                synchronized(lock) {
                    if (phase == "checking" && end == "failed") remote = null
                    val didCancel = canceled && end == "failed"
                    active = null
                    busy = false
                    report(if (didCancel) "canceled" else end, error = if (didCancel) null else errorCode)
                }
            }
        }
    }
    companion object {
        @Volatile private var instance: StageProPackManager? = null
        @Volatile private var instanceChannel: String? = null

        private fun resolveChannel(context: Context): String {
            val app = context.applicationContext
            val preferred = io.github.huleixin.tingyu.update.UpdateStateStore(app).getPreferredChannel("stable")
            val validBeta = preferred in setOf("private_beta", "testing") &&
                io.github.huleixin.tingyu.update.BetaAuthStore(app).loadAuthorization()?.isCurrentlyValid() == true
            return if (validBeta) "private_beta" else "stable"
        }

        @JvmStatic fun get(context: Context): StageProPackManager {
            val existing = instance
            if (existing != null && instanceChannel == null) return existing
            val channel = resolveChannel(context)
            if (existing != null && instanceChannel == channel) return existing
            return synchronized(this) {
                val again = instance
                if (again != null && (instanceChannel == null || instanceChannel == channel)) again
                else StageProPackManager(
                    context,
                    transport = StageProPackTransport(
                        StageProPackTransport.rawBase(channel),
                        { pack -> StageProPackTransport.releaseAssetUrl(channel, pack) },
                        rawMirrorEnabled = true,
                    ),
                    policy = StageProPackPolicy.forChannel(BuildConfig.VERSION_CODE, channel),
                    storageChannel = channel,
                ).also {
                    instance = it
                    instanceChannel = channel
                }
            }
        }
    }
}
