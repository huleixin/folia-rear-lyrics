package io.github.huleixin.tingyu.stagepro

import android.content.Context
import android.os.SystemClock
import io.github.huleixin.tingyu.playback.NativeAudioEngine
import io.github.huleixin.tingyu.playback.PlaybackDiagnostics
import io.github.huleixin.tingyu.pro.ProAuthManager
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.io.Closeable
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicLong
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference
import java.util.function.Consumer

/** Process-level owner. No Activity, WebView, Context of a view, or renderer is retained. */
object StageProRuntime {
    private val lock = Any()
    private val inputGate = Any()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val listeners = CopyOnWriteArrayList<Consumer<JSONObject>>()
    private val outputListeners = CopyOnWriteArrayList<Consumer<JSONObject>>()
    private val generation = AtomicLong()
    private val bootRequested = AtomicBoolean()
    private val musicSequence = AtomicLong()
    private data class MusicSample(
        val sequence: Long, val values: List<Double>, val show: StageProShowTimeline.Event?,
        val observedAt: Long, val positionMs: Long?,
    ) {
        fun json(scale: Double) = JSONObject().put("sequence", sequence)
            .put("observedElapsedMs", observedAt).put("positionMs", positionMs)
            .put("ageMs", (SystemClock.elapsedRealtime() - observedAt).coerceAtLeast(0)).also { json ->
            StageProRuntime.musicSignals.forEachIndexed { index, name ->
                json.put(name, kotlin.math.round(values[index] * scale * 1000) / 1000)
            }
            show?.let {
                json.put("phase",it.phase()).put("intensity",kotlin.math.round(it.intensity() * scale * 1000) / 1000)
            }
        }
    }
    private val musicSignals = listOf("rms","low","mid","high","transient","shortEnergy","longEnergy")
    private val music = mutableMapOf<String, MusicSample>()
    private val musicAt = mutableMapOf<String, Long>()
    private val musicDiagnostics = StageProMusicDiagnostics()
    private val decisionDetails = mutableMapOf<String, JSONObject>()
    private var cacheHit = false
    private var lastObservation = ""
    private data class InitialScene(
        val playInstance: Long, val id: Long, val mode: String, val choice: StageProDecision.Choice,
        val fallback: String, val presented: Boolean = false, val retryUsed: Boolean = false,
        val abandoned: Boolean = false,
        val workshopPending:Boolean=false,val workshopReady:Boolean=false,val workshopReceipt:StageProDecision.Receipt?=null,
        val workshopGeneration:Long=-1L,val workshopRebound:Boolean=false,
    )
    private val initialScenes = mutableMapOf<String, InitialScene>()
    private val sceneSequence = AtomicLong()
    private val lastDisplayedPlayInstance = mutableMapOf<String, Long>()
    private val recentRendererFailure = mapOf("front" to mutableMapOf<String,Long>(), "rear" to mutableMapOf<String,Long>())
    private var inputPlayInstance = 0L // guarded by inputGate
    private var inputTrack = ""     // Keep consecutive repeats / output swaps on one decision.
    private var playInstance = 0L   // guarded by lock; can skip hidden intervening tracks
    private var featureKey = ""
    private var availabilityExpiry: Job? = null
    private val showEvents = ArrayDeque<JSONObject>()
    private var showEvent: StageProShowTimeline.Event? = null
    @Volatile private var pulseDemand: StageProDecision.Receipt? = null
    private fun clearMusic() { music.clear(); musicAt.clear() }
    private val visibilityTickets = mapOf("front" to AtomicLong(),"rear" to AtomicLong())
    @Volatile private var trackWork = false
    @Volatile private var latest: MediaInput? = null
    private val screens = listOf("front", "rear")
    internal val styles = listOf("cadenza","cappella","claddagh","classic","diorama","fume","hanabi","nebbia",
        "machi","metaphor","miro","lumiere","monet","partita","pendolo","sonnet","still","tempera","tilt","tune")
    private val allStyles = styles.toSet()
    private var rearAllowed = allStyles
    private var rearNativeModulation = true
    private var rearCapabilityInitialized = false
    private val rearCapabilityRequest = AtomicLong()
    private data class Tunable(val key: String, val name: String, val min: Double, val max: Double, val default: Double, val step: Double, val ordinary: Boolean) {
        fun json() = JSONObject().put("key", key).put("name", name).put("min", min).put("max", max).put("default", default).put("step",step)
    }
    private var tuning = emptyMap<String,List<Tunable>>()
    private val previews = mutableMapOf<String,Pair<String,JSONObject>>()
    private val previewOwners = mutableMapOf<String,String>()

    private fun clearTuningPreview(screen: String) {
        previews.remove(screen)
        previewOwners.remove(screen)
    }
    @Volatile private var app: Context? = null
    private var data = JSONObject()
    private var pack: StageProPackManager? = null
    private var tags = emptyMap<String, Set<String>>()
    private var track = ""
    private var epoch = ""
    private var outputSession = ""
    private var outputGeneration = 0L
    @Volatile private var latestTrack = ""
    private var descriptor = ""
    private var revision = 0L
    private val active = mutableMapOf("front" to false, "rear" to false)
    private var rearEco = false
    @Volatile private var liveAnalysis = false
    @Volatile private var rhythmDemand = false
    @Volatile private var outputUnavailable: String? = null
    @Volatile private var blockedSmartDemand = false
    private val outputCapability = AtomicReference<Pair<StageProDecision.Receipt, String?>?>()
    private var playing = false
    private var previousCanonical = ""
    private data class MediaInput(val key:String,val epoch:String,val outputSession:String,val tag:JSONObject?,val playing:Boolean,val generation:Long,val compatible:Boolean,val playInstance:Long,val assetVersion:String)
    private fun analysisKey(key: String, assetVersion: String) = if (assetVersion.isEmpty()) "track:$key"
        else "pcm-v1:$key:$assetVersion"
    private fun MediaInput.receipt() = StageProDecision.Receipt(key, epoch, outputSession, generation)
    private fun outputReceipt() = StageProDecision.Receipt(track, epoch, outputSession, outputGeneration)
    private val manual = mutableMapOf<String, StageProDecision.Manual>()
    private val diagnosticStates = mutableMapOf<String, String>()
    @Volatile private var featureDemand: StageProDecision.Receipt? = null
    private var featureTerminal: String? = null
    private var featureTimeout: Job? = null
    private val features = LinkedHashMap<String, StageProDecision.Features>(16, .75f, true)
    private val choices = screens.associateWith { LinkedHashMap<String, StageProDecision.Choice>(16, .75f, true) }
    private val shuffle = screens.associateWith { StageProDecision.Shuffle() }
    private val recents = screens.associateWith { ArrayDeque<String>() }
    @Volatile private var published = Published(emptyMap(), "{}")
    private data class Published(val outputs: Map<String, String>, val snapshot: String, val revision: Long = 0L)

    private fun JSONObject.strings(key: String): List<String> = optJSONArray(key)?.let { arr ->
        (0 until arr.length()).map { arr.optString(it) }.distinct()
    }.orEmpty()
    private fun profile(screen: String) = data.getJSONObject("screens").getJSONObject(screen)
    private fun pools() = data.getJSONArray("pools")
    private fun presets() = data.getJSONArray("presets")
    private fun items(list: JSONArray) = (0 until list.length()).mapNotNull(list::optJSONObject)
    private fun find(list: JSONArray, id: String) = items(list).find { it.optString("id") == id }
    private fun findOwned(list: JSONArray, id: String, screen: String) =
        find(list, id)?.takeIf { it.optString("screen") == screen }
    private fun allowed(screen: String) = if (screen == "rear") styles.filter { it in rearAllowed } else styles
    private val spectrumStrengths = setOf("soft", "balanced", "strong")
    private fun spectrumStrength(config: JSONObject) =
        config.optString("spectrumStrength").takeIf { it in spectrumStrengths } ?: "balanced"
    private fun defaultProfile() = JSONObject().put("mode", "fixed").put("style", "classic")
        .put("preference", "balanced").put("poolId", "default").put("rhythm", false).put("spectrumStrength", "balanced")
        .put("tuning", JSONObject()).put("presetId", "").put("configured", false)
    private fun init(context: Context) {
        if (app != null) return
        val local = context.applicationContext
        app = local
        // Avoid an optimistic Tune/rhythm UI before the installed theme proves its capability.
        if (!rearCapabilityInitialized && local.getSharedPreferences("rear_lyrics",0).getString("backend","shizuku")=="theme") {
            rearAllowed = allStyles - setOf("tune","miro")
            rearNativeModulation = false
        }
        WorkshopDirector.prepare(local){scope.launch{synchronized(lock){if(app!=null)publish()}}}
        pack = StageProPackManager.get(local)
        bootRequested.set(true)
        tuning = runCatching {
            val raw = local.assets.open("stage-pro-tuning-v1.json").bufferedReader(Charsets.UTF_8).use { JSONObject(it.readText()) }
            styles.associateWith { style ->
                val fields = raw.optJSONObject(style)
                fields?.keys()?.asSequence()?.mapNotNull { key ->
                    val field = fields.optJSONObject(key) ?: return@mapNotNull null
                    val min = field.optDouble("min")
                    val max = field.optDouble("max")
                    val default = field.optDouble("default")
                    if (!min.isFinite() || !max.isFinite() || !default.isFinite() || max <= min || default !in min..max) null
                    else Tunable(key,field.optString("label",key),min,max,default,field.optDouble("step",.05),field.optBoolean("ordinary"))
                }?.toList().orEmpty()
            }
        }.getOrDefault(emptyMap())
        val prefs = local.getSharedPreferences("stage-pro-v2", Context.MODE_PRIVATE)
        data = runCatching { JSONObject(prefs.getString("configuration", null) ?: "{}") }.getOrDefault(JSONObject())
        val p = data.optJSONObject("screens") ?: JSONObject().also { data.put("screens", it) }
        screens.forEach { name ->
            if (p.optJSONObject(name) == null) p.put(name, defaultProfile())
            val entry = p.getJSONObject(name)
            entry.remove("showSwitch")
            if (entry.optJSONObject("tuning") == null) entry.put("tuning", JSONObject())
            entry.put("spectrumStrength", spectrumStrength(entry))
        }
        if (data.optJSONArray("pools") == null) data.put("pools", JSONArray())
        if (data.optJSONArray("presets") == null) data.put("presets", JSONArray())
        if (!data.optBoolean("migrated")) {
            val legacy = local.getSharedPreferences("stage-pro-pack-version", Context.MODE_PRIVATE)
            if (legacy.getBoolean("smart-enabled", false)) profile("front").put("mode","smart").put("configured",true)
            data.put("migrated", true)
            save()
        }
        if (!data.optBoolean("screenCollectionsMigrated")) {
            fun split(collection: JSONArray, profileKey: String) {
                items(collection).filter { it.optString("screen") !in screens }.forEach { entry ->
                    entry.put("screen", "front")
                    if (entry.optString("id").isBlank()) return@forEach
                    val rearId = UUID.randomUUID().toString()
                    collection.put(JSONObject(entry.toString()).put("screen", "rear").put("id", rearId))
                    val rear = profile("rear")
                    if (rear.optString(profileKey) == entry.optString("id")) rear.put(profileKey, rearId)
                }
            }
            split(pools(), "poolId")
            split(presets(), "presetId")
            data.put("screenCollectionsMigrated", true)
            save()
        }
        scope.launch {
            ProAuthManager.entitlementState.map { it.hasStagePro() to it.stageProExpiresAtMs }.distinctUntilChanged()
                .collect { (entitled, _) -> synchronized(lock) {
                    if (!entitled) retireEntitlementLocked()
                    choices.values.forEach { map -> map.clear() }
                    scheduleAvailabilityExpiryLocked()
                    refreshRules()
                } }
        }
        scope.launch {
            pack!!.state.map { it.installedRevision }.distinctUntilChanged().collect { synchronized(lock) {
                choices.values.forEach { map -> map.clear() }
                refreshRules()
            } }
        }
        // Reading the signed local pack is asynchronous and only needed for existing owners.
        if (ProAuthManager.stageProEntitled()) pack?.loadLocal()
        publish()
    }

    private fun refreshRules() {
        tags = if (!ProAuthManager.stageProEntitled()) emptyMap() else {
            val raw = pack?.rulesForRuntime()?.optJSONObject("styles")
            val signed = raw?.keys()?.asSequence()?.filter { it in allStyles }?.associateWith { raw.strings(it).toSet() }.orEmpty()
            // New built-in's locally audited style tags are available to users of a valid existing
            // rule pack. Existing signed entries take precedence; absent/invalid/unauthorized packs stay empty.
            if(signed.isNotEmpty() && "miro" !in signed) signed + ("miro" to setOf("calm","lyrical","atmospheric","minimal")) else signed
        }
        publish()
    }

    private fun save() {
        app?.getSharedPreferences("stage-pro-v2", Context.MODE_PRIVATE)?.edit()
            ?.putString("configuration", data.toString())?.apply()
    }
    private fun params(style: String, value: JSONObject?) = JSONObject().also { result ->
        tuning[style].orEmpty().forEach { field ->
            value?.optDouble(field.key)?.takeIf { it.isFinite() }?.let { result.put(field.key, it.coerceIn(field.min, field.max)) }
        }
    }
    private fun outputParams(screen: String, style: String): JSONObject =
        params(style, profile(screen).optJSONObject("tuning")?.optJSONObject(style)).also { values ->
            previews[screen]?.takeIf { it.first == style }?.second?.let { patch ->
                patch.keys().forEach { key -> if (patch.isNull(key)) values.remove(key) else values.put(key,patch.opt(key)) }
            }
        }

    private fun pool(screen: String): List<String> {
        val entry = findOwned(pools(), profile(screen).optString("poolId"), screen)
        val included = entry?.strings("styles") ?: styles
        val excluded = entry?.strings("excluded").orEmpty()
        return included.filter { it in allowed(screen) && it !in excluded }
    }
    private fun retireEntitlementLocked() {
        features.clear(); manual.clear(); initialScenes.clear(); lastDisplayedPlayInstance.clear(); clearMusic(); resetShow()
        previews.clear(); previewOwners.clear()
        lastObservation = ""
    }

    /** No polling or networking. Finite create/redeem grants may expire without any state-flow emission. */
    private fun scheduleAvailabilityExpiryLocked() {
        availabilityExpiry?.cancel()
        availabilityExpiry = null
        val now = System.currentTimeMillis()
        val proUntil = ProAuthManager.entitlementState.value.stageProExpiresAtMs
        val earliest = proUntil.takeIf { it > now } ?: return
        availabilityExpiry = scope.launch {
            delay(earliest - now)
            synchronized(lock) {
                availabilityExpiry = null
                refreshExpiredAvailabilityLocked()
                scheduleAvailabilityExpiryLocked()
            }
        }
    }

    private fun refreshExpiredAvailabilityLocked() {
        if (!ProAuthManager.stageProEntitled() && tags.isNotEmpty()) {
            retireEntitlementLocked()
            refreshRules()
        }
    }

    private fun discardScene(screen: String) { initialScenes.remove(screen) }

    private fun resetShow() {
        showEvents.clear()
        showEvent = null
    }
    private fun <K, V> LinkedHashMap<K, V>.store(key: K, value: V, limit: Int) {
        put(key, value)
        if (size > limit) keys.iterator().let { it.next(); it.remove() }
    }
    private fun recent(screen: String, style: String) {
        val items = recents.getValue(screen)
        items.remove(style)
        items.addFirst(style)
        while (items.size > 6) items.removeLast()
    }
    private fun runtimeReady() = ProAuthManager.stageProEntitled() && tags.isNotEmpty()
    /** Extension activation is not performed under this runtime's lock. A hard initial-receipt
     * deadline settles the existing builtin fallback; a late store reply cannot change the song. */
    private fun prepareWorkshopInitial(screen:String,scene:InitialScene,media:StageProDecision.Receipt,candidates:WorkshopDirector.Candidates) {
        val identity=io.github.huleixin.tingyu.workshop.WorkshopTrackIdentity(media.track,media.lease,media.epoch)
        fun settle(ready:Boolean):Boolean=synchronized(lock) {
            val current=initialScenes[screen]?:return@synchronized false
            if(current.id!=scene.id||current.playInstance!=scene.playInstance||!current.workshopPending||outputReceipt()!=media)return@synchronized false
            initialScenes[screen]=if(ready)current.copy(workshopPending=false,workshopReady=true)
            else current.copy(workshopPending=false,workshopReady=false,choice=StageProDecision.Choice(current.fallback,"工坊舞台未及时准备，使用已支持的原有舞台"),retryUsed=true)
            publish()
            true
        }
        suspend fun discardUnaccepted(){
            val descriptor=WorkshopDirector.activeDescriptor(screen,scene.choice.style,identity,scene.id)?:return
            val committed=descriptor.optLong("directorSelectionGeneration",-1L)
            if(committed>=0L)WorkshopDirector.clearFailed(screen,scene.choice.style,identity,committed,scene.id)
        }
        scope.launch {
            val ready=runCatching{WorkshopDirector.activate(screen,scene.choice.style,identity,candidates,scene.id)}.getOrDefault(false)
            val accepted=settle(ready)
            if(!ready||!accepted)discardUnaccepted()
        }
        scope.launch { delay(300);if(settle(false))discardUnaccepted() }
    }
    private fun publish() {
        val entitled = ProAuthManager.stageProEntitled()
        val record = ProAuthManager.entitlementState.value
        val installed = tags.isNotEmpty()
        val resource = pack?.state?.value
        val outputs = linkedMapOf<String, String>()
        val ready = entitled && installed
        trackWork = ready && screens.any { active[it] == true && (profile(it).optBoolean("configured") || previews.containsKey(it)) }
        val input = latest
        if (trackWork && input != null && input.generation == generation.get() && outputGeneration != input.generation) take(input)
        val current = track.takeIf { it.isNotBlank() && it == latestTrack && outputGeneration == generation.get() }
        var analysis = false
        decisionDetails.clear()
        var smartOutput = false
        val media = outputReceipt()
        val storedFeatures = current?.let { features[featureKey] ?: features[analysisKey(it, "")]?.takeUnless { f -> f.source == "native_pcm" } }
        if (ready && current != null && screens.any { active[it] == true }) {
            screens.forEach { screen ->
                val config = profile(screen)
                if (active[screen] != true || (!config.optBoolean("configured") && !previews.containsKey(screen))) return@forEach
                val mode = config.optString("mode")
                val allowed = allowed(screen)
                val preferred = if (!config.optBoolean("configured")) previews[screen]?.first ?: config.optString("style") else config.optString("style")
                val fallback = preferred.takeIf { it in allowed } ?: allowed.firstOrNull() ?: return@forEach
                val candidates = pool(screen)
                val manualStyle = manual[screen]?.forTrack(media, allowed)
                if (mode == "smart") smartOutput = true
                val auto = manualStyle == null && mode in setOf("smart", "random")
                // An output-lease epoch (decoder/quality changes) is not a new song. A decision
                // already displayed is never redrawn from late PCM, pack reload or preferences.
                // An unpresented scene may survive the foreground player's genuine Media3 adoption,
                // once, with the exact same verified style. Already presented/rebound scenes retain
                // the conservative builtin fallback on decoder/lease changes.
                initialScenes[screen]?.takeIf{(it.workshopReady||it.workshopPending)&&it.workshopReceipt!=media}?.let{old->
                    val rebound=if(WorkshopDirector.canRebind(old.workshopReceipt,media,old.presented||old.abandoned||old.retryUsed,old.workshopRebound,
                        old.playInstance==playInstance,old.mode==mode,auto)&&latest?.compatible==false)
                        WorkshopDirector.candidates(screen,setOf(old.choice.style),
                            io.github.huleixin.tingyu.workshop.WorkshopTrackIdentity(media.track,media.lease,media.epoch))
                    else null
                    if(rebound!=null&&old.choice.style in rebound.ids){
                        val next=old.copy(id=sceneSequence.incrementAndGet(),workshopPending=true,workshopReady=false,
                            workshopReceipt=media,workshopGeneration=-1L,workshopRebound=true)
                        initialScenes[screen]=next
                        recordScene(screen,"initial_rebind",next.choice.style,next.id)
                        prepareWorkshopInitial(screen,next,media,rebound)
                    }else{
                        initialScenes[screen]=old.copy(choice=StageProDecision.Choice(old.fallback,"播放会话已变化，使用原生舞台"),
                            workshopPending=false,workshopReady=false,retryUsed=true)
                    }
                }
                val preliminary = if (auto) initialScenes[screen]?.takeIf {
                    it.playInstance == playInstance && it.mode == mode && (it.choice.style in allowed || it.workshopPending || it.workshopReady)
                } ?: run {
                    val extPool=if(profile(screen).optString("poolId")=="default")null else findOwned(pools(),profile(screen).optString("poolId"),screen)?.let{it.strings("workshopIds").toSet()-it.strings("workshopExcludedIds").toSet()}.orEmpty()
                    val extension=latest?.takeUnless{it.compatible}?.let{WorkshopDirector.candidates(screen,extPool,io.github.huleixin.tingyu.workshop.WorkshopTrackIdentity(current,outputSession,epoch))}
                    val extensionIds=extension?.ids.orEmpty()
                    val joinedTags=tags+extension?.tags.orEmpty()
                    val applicable = if (mode == "smart") (candidates+extensionIds).filter { it in joinedTags && it != "still" } else (candidates+extensionIds)
                    val now = SystemClock.elapsedRealtime()
                    val failure = recentRendererFailure.getValue(screen)
                    failure.entries.removeAll { it.value <= now }
                    val options = if (mode == "smart") applicable.filter { it !in failure }.ifEmpty { applicable } else applicable
                    val base = preferred.takeIf { it in options } ?: options.firstOrNull() ?: fallback
                    val memory = choices.getValue(screen)
                    val remembered = if (mode == "smart" && storedFeatures?.source == "native_pcm")
                        memory[featureKey]?.takeIf { it.style in options } else null
                    val picked = if (mode == "random") StageProDecision.Choice(shuffle.getValue(screen).next(options) ?: fallback,
                        if (options.isEmpty()) "随机池无可用舞台，使用默认舞台" else "从当前随机池按轮选择")
                    else remembered ?: StageProDecision.choose(
                        "$current#$screen", config.optString("preference"), options, joinedTags,
                        storedFeatures?.copy(descriptor = descriptor) ?: StageProDecision.Features(null, null, "", descriptor), base,
                        recents.getValue(screen).toList(), eco = screen == "rear" && rearEco,
                        phaseCapable = if (config.optBoolean("rhythm")) allowed.filter { it != "still" && (screen != "rear" || rearNativeModulation) }.toSet() else emptySet(),
                        extensionProfiles=WorkshopDirector.profiles,
                    ).copy(source = storedFeatures?.source ?: "none")
                    val backup = if(picked.style in extensionIds) fallback else if (mode == "smart") picked.ranked.firstOrNull { it.stage != picked.style && it.stage in options && it.stage in allowed }?.stage
                        ?: fallback.takeIf { it in options && it != picked.style }
                        ?: options.firstOrNull { it != picked.style }.orEmpty()
                    else fallback.takeIf { it in options && it != picked.style }.orEmpty()
                    InitialScene(playInstance, sceneSequence.incrementAndGet(), mode, picked, backup,
                        workshopPending=picked.style in extensionIds,workshopReceipt=media).also {
                        initialScenes[screen] = it
                        recordScene(screen, "initial_selected", picked.style, it.id)
                        if(it.workshopPending&&extension!=null)prepareWorkshopInitial(screen,it,media,extension)
                    }
                } else null
                if(preliminary?.workshopPending==true)return@forEach
                val workshopDescriptor=preliminary?.takeIf{it.workshopReady}?.let{
                    WorkshopDirector.activeDescriptor(screen,it.choice.style,
                        io.github.huleixin.tingyu.workshop.WorkshopTrackIdentity(current,outputSession,epoch),it.id)
                }
                val selected=preliminary?.takeIf{it.workshopReady&&workshopDescriptor==null}?.let{old->
                    // Revocation, uninstall, manual override or stale lease: fail closed permanently
                    // for this initial scene, never select a new extension mid-song.
                    old.copy(workshopReady=false,workshopPending=false,retryUsed=true,
                        choice=StageProDecision.Choice(old.fallback,"舞台资源已不可用，恢复原生舞台")).also{initialScenes[screen]=it}
                }?:preliminary?.let{old->
                    val g=workshopDescriptor?.optLong("directorSelectionGeneration",-1L)?:-1L
                    if(old.workshopReady&&old.workshopGeneration!=g)old.copy(workshopGeneration=g).also{initialScenes[screen]=it}else old
                }
                val choice = manualStyle?.let { StageProDecision.Choice(it, "手动选择") } ?: selected?.choice
                    ?: StageProDecision.Choice(fallback, "固定舞台")
                // Existing frame/quality policies remain in renderer. Eco uses a smaller update envelope.
                val style = choice.style
                val values = outputParams(screen, style)
                val rhythmAvailable = style in StageProMusicDiagnostics.channelsByStage &&
                    (screen != "rear" || rearNativeModulation)
                val rhythmEnabled = config.optBoolean("rhythm") && playing && rhythmAvailable
                if (rhythmEnabled) analysis = true
                if (!rhythmEnabled || outputUnavailable != null) { music.remove(screen); musicAt.remove(screen) }
                val status = when {
                    manualStyle != null -> "manual"
                    mode == "smart" && choice.score > 0 -> "matched"
                    mode == "smart" -> "fallback"
                    else -> mode
                }
                if (mode == "smart") {
                    val source = choice.source
                    val why = when {
                        manualStyle != null -> "manual_override"
                        selected?.abandoned == true -> "initial_renderer_unavailable"
                        selected?.retryUsed == true -> "initial_renderer_fallback"
                        choice.score > 0 -> "rule_match"
                        else -> "basic_match"
                    }
                    val state = "$outputGeneration:$status:$source:$why:${choice.style}:${choice.score}"
                    val details = JSONObject().put("screen", screen).put("song", PlaybackDiagnostics.anonKey(current))
                        .put("source", source).put("status", status).put("selected", choice.style)
                        .put("ruleScore", choice.score).put("reason", why).put("fallback", choice.score == 0 && manualStyle == null)
                        .put("manual", manualStyle != null).put("strategy", config.optString("preference"))
                        .put("availableStages", if (manualStyle != null) candidates.count { it in tags } else choice.candidateCount)
                        .put("top5", JSONArray(choice.ranked.map { JSONObject().put("style",it.stage).put("score",it.score) }))
                        .put("recent", JSONArray(recents.getValue(screen).toList()))
                        .put("basis", choice.reason).put("cacheHit", cacheHit)
                        .put("playInstance",playInstance).put("presented",selected?.presented == true)
                    decisionDetails[screen] = details
                    if (diagnosticStates.put(screen, state) != state) PlaybackDiagnostics.note("stage-pro-decision",details)
                }
                outputs[screen] = JSONObject().put("trackId",current).put("stage",if(selected?.workshopReady==true)selected.fallback else choice.style)
                    .also{if(selected?.workshopReady==true){it.put("workshopStageId",choice.style);if(screen=="front")it.put("workshopDescriptor",workshopDescriptor)}}
                    .put("reason",choice.reason)
                    .put("status",status).put("rhythmSupported", rhythmAvailable && outputUnavailable == null)
                    .put("musicSupported", rhythmAvailable && outputUnavailable == null)
                    .put("music", music[screen]?.json(musicScale(screen)))
                    .put("rhythmUnavailable", outputUnavailable.orEmpty())
                    .put("params",values).put("mode",mode).put("rhythm",config.optBoolean("rhythm"))
                    .put("spectrumStrength",spectrumStrength(config))
                    .put("showSwitch",false)
                    .put("playInstance",playInstance)
                    .put("sceneId",selected?.id ?: 0L)
                    .put("epoch",epoch).put("outputSessionId",outputSession).put("generation",outputGeneration).toString()
            }
        }
        val nextDemand = media.takeIf { current != null && StageProDecision.needsPlaybackFeatures(
            smartOutput, playing, featureTerminal != null, storedFeatures?.source == "native_pcm") }
        val featureDemandChanged = nextDemand != featureDemand
        if (featureDemandChanged) {
            featureDemand = nextDemand
            featureTimeout?.cancel()
            featureTimeout = nextDemand?.let { receipt -> scope.launch {
                // Some output paths never deliver PCM. Don't tell the UI to analyze forever.
                delay(24_000)
                synchronized(lock) {
                    if (featureDemand == receipt && latest?.receipt() == receipt) {
                        featureTerminal = "no_pcm_observed"
                        publish()
                    }
                }
            } }
        }
        blockedSmartDemand = smartOutput && outputUnavailable != null
        val wantsLive = analysis && outputUnavailable == null
        pulseDemand = media.takeIf { current != null && wantsLive }
        if (wantsLive != liveAnalysis || analysis != rhythmDemand || featureDemandChanged) {
            rhythmDemand = analysis
            liveAnalysis = wantsLive
            if (!wantsLive) clearMusic()
            NativeAudioEngine.updateStageProAnalysis(wantsLive)
        }
        val config = data.getJSONObject("screens")
        val json = JSONObject().put("screens",config).put("outputs",JSONObject(outputs.mapValues { JSONObject(it.value) }))
            .put("entitled",entitled).put("installed",installed).put("entitlementUntil",record.stageProExpiresAtMs)
            .put("resourceBytes",resource?.resourceBytes ?: JSONObject.NULL).put("localBytes",resource?.localBytes ?: 0L)
            .put("packPhase",resource?.phase ?: "idle")
            .put("pools",JSONArray(listOf(JSONObject().put("id","default").put("name","默认池").put("styles",JSONArray(styles))
                .put("excluded",JSONArray())) + items(pools())))
            .put("presets",presets()).put("styles",JSONArray(styles))
            .put("tuningSpecs",JSONObject(tuning.mapValues { JSONArray(it.value.map { field -> field.json() }) }))
            .put("supportedStyles",JSONObject(screens.associateWith { JSONArray(allowed(it)) }))
            .put("workshopSupportedStyles",JSONObject(screens.associateWith{JSONArray(WorkshopDirector.uiCandidates(it))}))
            .put("rearNativeModulationSupported",rearNativeModulation)
            .put("showSwitchAvailable",false)
        // Compare actual content first, before generating revision; ordinary repeated requests emit nothing.
        val canonical = json.toString()
        if (previousCanonical == canonical && published.outputs == outputs) return
        previousCanonical = canonical
        published = Published(outputs, json.put("revision",++revision).toString(),revision)
        for (listener in listeners) runCatching { listener.accept(JSONObject(published.snapshot)) }
    }

    private fun bootstrap(context: Context) {
        if (!bootRequested.compareAndSet(false,true)) return
        val local = context.applicationContext
        scope.launch { synchronized(lock) { init(local) } }
    }
    @JvmStatic fun snapshot(context: Context): JSONObject {
        bootstrap(context)
        return currentSnapshot()
    }
    private fun currentSnapshot(): JSONObject {
        val value = published
        return JSONObject(value.snapshot).put("revision",value.revision)
            .put("outputs",JSONObject(value.outputs.mapValues { JSONObject(it.value) }))
    }
    /** For IO-bound initial bridge reads and tests. Renderer uses the cached snapshot instead. */
    @JvmStatic fun snapshotReady(context: Context): JSONObject = synchronized(lock) { init(context); currentSnapshot() }
    @JvmStatic fun listen(listener: Consumer<JSONObject>): Closeable {
        listeners.add(listener)
        return Closeable { listeners.remove(listener) }
    }

    @JvmStatic fun listenOutput(listener: Consumer<JSONObject>): Closeable {
        outputListeners.add(listener)
        return Closeable { outputListeners.remove(listener) }
    }

    @JvmStatic fun output(context: Context, screen: String): JSONObject {
        bootstrap(context)
        val current = published.outputs[screen]?.let { JSONObject(it) } ?: return JSONObject()
        current.optJSONObject("music")?.let { pulse ->
            val age = SystemClock.elapsedRealtime() - pulse.optLong("observedElapsedMs", -1)
            if (age !in 0L..450L) current.remove("music") else pulse.put("ageMs", age)
        }
        return current.takeIf { it.optLong("generation",-1L) == generation.get() && it.optString("trackId") == latestTrack
            && ProAuthManager.stageProEntitled() } ?: JSONObject()
    }
    @JvmStatic fun setRearAllowedStyles(allowed: Set<String>, nativeModulation: Boolean) {
        val validated = allowed.intersect(allStyles)
        val request = rearCapabilityRequest.incrementAndGet()
        scope.launch { synchronized(lock) {
            if (request != rearCapabilityRequest.get()) return@synchronized
            rearCapabilityInitialized = true
            if (validated == rearAllowed && nativeModulation == rearNativeModulation) return@synchronized
            val modeChanged = nativeModulation != rearNativeModulation
            rearAllowed = validated
            rearNativeModulation = nativeModulation
            if (app != null) {
                if (modeChanged) choices.getValue("rear").clear()
                else choices.getValue("rear").entries.removeAll { it.value.style !in validated && it.value.style in allStyles }
                publish()
            }
        } }
    }

    @JvmStatic fun rearSelection(trackKey: String, epoch: String, outputSessionId: String): JSONObject? {
        if (trackKey.isEmpty() || trackKey != latestTrack || !ProAuthManager.stageProEntitled()) return null
        val value = published
        val output = value.outputs["rear"]?.let { JSONObject(it) } ?: return null
        return output.takeIf { StageProDecision.matchesRearReceipt(trackKey,epoch,outputSessionId,generation.get(),
            it.optString("trackId"),it.optString("epoch"),it.optString("outputSessionId"),it.optLong("generation",-1L)) }
            ?.put("revision",value.revision)
    }

    @JvmStatic fun setScreenActive(context: Context, screen: String, enabled: Boolean, eco: Boolean) {
        val ticket = visibilityTickets[screen] ?: return
        if (!ProAuthManager.stageProEntitled() && app == null) return
        val sequence = ticket.incrementAndGet()
        val local = context.applicationContext
        scope.launch { synchronized(lock) {
            if (sequence != ticket.get()) return@synchronized
            init(local)
            if (active[screen] == enabled && (screen != "rear" || rearEco == eco)) return@synchronized
            if (!enabled) {
                rememberDiagnosticsLocked()
            }
            active[screen] = enabled
            if (screen == "rear") {
                rearEco = eco
            }
            publish()
        } }
    }

    @JvmStatic fun endTuningPreview(@Suppress("UNUSED_PARAMETER") context: Context, screen: String) {
        scope.launch { synchronized(lock) {
            if (app == null) return@synchronized
            if (previews.containsKey(screen)) { clearTuningPreview(screen); publish() }
        } }
    }

    /** Only committed authoritative playback leases reach the matcher. */
    @JvmStatic fun compatibleTrack(context: Context, key: String, epoch: String, outputSessionId: String, tag: JSONObject?, isPlaying: Boolean) =
        acceptTrack(context,key,epoch,outputSessionId,tag,isPlaying,compatible=true)

    @JvmStatic @JvmOverloads fun mediaTrack(context: Context, key: String, epoch: String, outputSessionId: String,
        tag: JSONObject?, isPlaying: Boolean, assetVersion: String = "") =
        acceptTrack(context,key,epoch,outputSessionId,tag,isPlaying,compatible=false,assetVersion=assetVersion)


    private fun acceptTrack(
        context: Context, key:String, epoch:String, outputSessionId: String, tag:JSONObject?, isPlaying:Boolean, compatible:Boolean, assetVersion:String = "",
    ) {
        if (key.isBlank() || key.length > 512) return
        val input = synchronized(inputGate) {
            val previous = latest
            if (previous?.key == key && previous.epoch == epoch && previous.outputSession == outputSessionId &&
                previous.compatible == compatible && previous.assetVersion == assetVersion) {
                if (previous.playing != isPlaying) mediaPlaying(key,isPlaying)
                return
            }
            if (key != inputTrack) { inputTrack = key; inputPlayInstance++ }
            MediaInput(key,epoch,outputSessionId,tag,isPlaying,generation.incrementAndGet(),
                compatible,inputPlayInstance,assetVersion).also { latestTrack=key; latest=it }
        }
        if (!trackWork) return
        scope.launch { synchronized(lock) {
            if (input.generation != generation.get() || key != latestTrack) return@synchronized
            init(context)
            publish()
        } }
    }

    private fun take(input: MediaInput) {
        if (outputGeneration != input.generation) {
            previews.clear(); previewOwners.clear()
            rememberDiagnosticsLocked()
            if (playInstance != input.playInstance) {
                manual.clear()
                initialScenes.clear()
                resetShow()
            } else {
                // Renderer callbacks still match a fresh receipt after an output rebind.
                manual.replaceAll { _, previous -> previous.copy(receipt = input.receipt()) }
            }
            playInstance = input.playInstance
            featureTerminal = if (input.compatible) "compatible_output" else null
            outputUnavailable = featureTerminal
            clearMusic()
            showEvent = null
            featureKey = analysisKey(input.key,input.assetVersion)
            cacheHit = features[featureKey]?.source == "native_pcm"
        }
        val tag = input.tag
        val title = tag?.optString("title","").orEmpty().take(128)
        val album = tag?.optString("album","").orEmpty().take(128)
        val genre = tag?.optString("genre","").orEmpty().take(120)
        val bpm = tag?.optDouble("bpm")?.takeIf { it.isFinite() && it in 45.0..230.0 }
        track = input.key
        epoch = input.epoch
        outputSession = input.outputSession
        outputGeneration = input.generation
        descriptor = "$title $album"
        playing = input.playing
        if (bpm != null || genre.isNotEmpty()) {
            val metadataKey = analysisKey(track,"")
            val stored = features[metadataKey]
            features.store(metadataKey, stored?.copy(bpm = stored.bpm ?: bpm, genre = genre.ifEmpty { stored.genre })
                ?: StageProDecision.Features(bpm, null, genre, source = "metadata"),256)
        }
    }

    @JvmStatic fun mediaPlaying(key: String, isPlaying: Boolean) {
        val current = synchronized(inputGate) {
            if (key.isBlank() || key != latestTrack) return
            val previous = latest ?: return
            if (previous.key != key || previous.playing == isPlaying) return
            previous.copy(playing=isPlaying).also { latest = it }
        }
        if (!trackWork) return
        scope.launch { synchronized(lock) {
            if (current !== latest || key != latestTrack || key != track) return@synchronized
            playing = isPlaying
            if (!playing) {
                clearMusic()
                showEvent = null
            }
            publish()
        } }
    }

    @JvmStatic fun mediaStopped() = stopTrack(null)
    @JvmStatic fun compatibleStopped(lease: String) = stopTrack(lease)

    private fun stopTrack(compatibleLease: String?) {
        synchronized(inputGate) {
            val previous = latest
            if (compatibleLease != null && (previous?.compatible != true || previous.outputSession != compatibleLease)) return
            if (compatibleLease == null && previous?.compatible == true) return
            generation.incrementAndGet()
            latestTrack = ""
            latest = null
        }
        if (app == null || !trackWork) return
        scope.launch { synchronized(lock) {
            if (latestTrack.isNotEmpty()) return@synchronized
            rememberDiagnosticsLocked()
            previews.clear(); previewOwners.clear()
            track = ""
            featureTerminal = null
            outputUnavailable = null
            playing = false
            clearMusic()
            resetShow()
            publish()
        } }
    }

    @Suppress("UNUSED_PARAMETER")
    @JvmStatic fun offerFeatures(context: Context, trackId: String, bpm: Double?, energy: Double?, genre: String) {
        val metadata = genre.trim().take(120)
        if (!ProAuthManager.stageProEntitled() || trackId.isBlank() || trackId.length > 512 || metadata.isEmpty()) return
        // The Web hint only names the logical song, not the active rendition. Until
        // the bridge can prove the same audio fingerprint, trust only genre metadata.
        // Tempo and energy are read from this rendition's native PCM or Media3 tags.
        scope.launch { synchronized(lock) {
            init(context)
            if (!runtimeReady() || screens.none { active[it] == true && profile(it).optString("mode") == "smart" }) return@synchronized
            val id = analysisKey(trackId,"")
            val old = features[id]
            if (old?.source != "native_pcm" && old?.genre.isNullOrBlank()) {
                features.store(id, StageProDecision.Features(old?.bpm,null,metadata,source="metadata"),256)
                if (trackId == track) publish()
            }
        } }
    }

    @JvmStatic fun wantsPlaybackFeatures() = featureDemand?.generation == generation.get()
    @JvmStatic fun wantsPlaybackFeatures(key: String, epoch: String, lease: String): Boolean {
        val demand = featureDemand ?: return false
        return demand.generation == generation.get() && demand.track == key && demand.epoch == epoch && demand.lease == lease
    }

    @JvmStatic fun offerPlaybackFeatures(key: String, epoch: String, lease: String, bpm: Double?, energy: Double?) =
        completePlaybackFeatures(key, epoch, lease, StageProDecision.Features(bpm,energy,"",source="native_pcm"), "uncertain_pcm")

    @JvmStatic fun offerPlaybackFeatures(
        key: String, epoch: String, lease: String, bpm: Double?, energy: Double?, bpmConfidence: Double?,
        low: Double?, mid: Double?, high: Double?, transient: Double?, dynamicRange: Double?, rhythmStability: Double?,
        analysisMs: Long,
    ) = completePlaybackFeatures(key, epoch, lease, StageProDecision.Features(
        bpm, energy, "", source="native_pcm", bpmConfidence=bpmConfidence, low=low, mid=mid, high=high,
        transient=transient, dynamicRange=dynamicRange, rhythmStability=rhythmStability, analysisMs=analysisMs,
    ), "uncertain_pcm")

    @JvmStatic fun mediaPlaybackFeaturesUnavailable(key: String, epoch: String, lease: String, reason: String) =
        completePlaybackFeatures(key, epoch, lease, null,
            if (reason in setOf("offload", "usb_exclusive", "compatible_output", "unsupported_output")) reason else "unsupported_output")

    private fun Double?.validUnit() = this?.takeIf { it.isFinite() && it in 0.0..1.0 }

    private fun completePlaybackFeatures(key: String, epoch: String, lease: String, result: StageProDecision.Features?, failure: String) {
        if (!wantsPlaybackFeatures(key, epoch, lease)) return
        val input = latest ?: return
        if (input.key != key || input.epoch != epoch || input.outputSession != lease) return
        scope.launch { synchronized(lock) {
            if (!runtimeReady() || input.receipt() != latest?.receipt() || input.receipt() != featureDemand ||
                input.receipt() != outputReceipt()) return@synchronized
            val b = result?.bpm?.takeIf { it.isFinite() && it in 45.0..230.0 }
            val e = result?.energy.validUnit()
            if (result == null || (b == null && e == null)) featureTerminal = failure
            else {
                val old = features[analysisKey(key,"")]
                // Without a verifiable version, the sample may inform diagnostics only; we do
                // not promote it to the cache for a mutable local file or change the current scene.
                if (input.assetVersion.isEmpty()) featureTerminal = "unversioned_pcm"
                else features.store(featureKey, result.copy(bpm=b, energy=e, genre=old?.genre.orEmpty(),
                    bpmConfidence=result.bpmConfidence.validUnit(), low=result.low.validUnit(), mid=result.mid.validUnit(),
                    high=result.high.validUnit(), transient=result.transient.validUnit(), dynamicRange=result.dynamicRange.validUnit(),
                    rhythmStability=result.rhythmStability.validUnit(), analysisMs=result.analysisMs?.coerceIn(0,120_000)), 256)
            }
            publish()
            PlaybackDiagnostics.note("stage-pro-analysis",analysisDiagnosticsLocked())
        } }
    }

    @JvmStatic fun mediaOutputCapability(key: String, epoch: String, lease: String, reason: String) {
        if (!wantsOutputCapability()) return
        val input = latest ?: return
        if (input.key != key || input.epoch != epoch || input.outputSession != lease) return
        if (input.compatible) return
        val unavailable = reason.takeIf { it in setOf("offload","usb_exclusive","compatible_output","unsupported_output") }
        val offered = input.receipt() to unavailable
        if (outputCapability.get() == offered) return
        outputCapability.set(offered)
        scope.launch { synchronized(lock) {
            if (outputCapability.get() !== offered || offered.first != latest?.receipt() || offered.first != outputReceipt()) return@synchronized
            if (outputUnavailable == unavailable) return@synchronized
            if (unavailable == null && featureTerminal == outputUnavailable) featureTerminal = null
            outputUnavailable = unavailable
            if (unavailable != null) {
                clearMusic()
                showEvent = null
            }
            publish()
        } }
    }

    @JvmStatic fun wantsOutputCapability() = rhythmDemand || wantsPlaybackFeatures() || blockedSmartDemand
    // Existing FFT belongs to free visualizers, not to the new measured Pro link.
    @JvmStatic fun wantsSpectrum() = false
    @JvmStatic fun mediaSpectrum(@Suppress("UNUSED_PARAMETER") key: String, @Suppress("UNUSED_PARAMETER") bins: IntArray) = Unit

    /** Retire the previous audible segment's signals after seek without changing its decision. */
    @JvmStatic fun mediaPlaybackPulseReset(key: String, epoch: String, lease: String) {
        if (!wantsPlaybackPulse(key,epoch,lease)) return
        val accepted = latest?.receipt() ?: return
        scope.launch { synchronized(lock) {
            if (accepted != pulseDemand || accepted != latest?.receipt() || accepted != outputReceipt()) return@synchronized
            rememberDiagnosticsLocked()
            previews.clear(); previewOwners.clear()
            clearMusic()
            showEvent = null
            publish()
        } }
    }

    @JvmStatic fun wantsPlaybackPulse(key: String, epoch: String, lease: String): Boolean {
        val demand = pulseDemand ?: return false
        return demand.generation == generation.get() && demand.track == key && demand.epoch == epoch && demand.lease == lease
    }
    private fun musicScale(screen: String) = when {
        screen != "rear" -> 1.0
        // Reduce geometry count/cadence on eco, not the principal waveform amplitude.
        rearEco -> .88
        else -> 1.0
    }

    @JvmStatic @JvmOverloads fun offerPlaybackPulse(
        key: String, epoch: String, lease: String, rms: Double, low: Double, mid: Double, high: Double,
        transient: Double, shortEnergy: Double, longEnergy: Double, show: StageProShowTimeline.Event? = null,
        observedAtMs: Long = SystemClock.elapsedRealtime(),
        positionMs: Long? = show?.positionMs(),
    ) {
        if (!wantsPlaybackPulse(key, epoch, lease)) return
        val input = latest ?: return
        val supplied = listOf(rms,low,mid,high,transient,shortEnergy,longEnergy)
        if (supplied.any { it.validUnit() == null }) return
        synchronized(lock) {
            refreshExpiredAvailabilityLocked()
            if (input.receipt() != pulseDemand || input.receipt() != latest?.receipt() || input.receipt() != outputReceipt() ||
                !playing || latest?.playing != true || outputUnavailable != null) return
            val now = SystemClock.elapsedRealtime()
            if (now - observedAtMs !in 0L..300L) return
            val sample = MusicSample(musicSequence.incrementAndGet(), supplied, show, observedAtMs,
                positionMs?.takeIf { it >= 0 })
            if (show != null && show.phase() != showEvent?.phase()) {
                showEvents.addLast(JSONObject().put("positionMs",show.positionMs()).put("phase",show.phase())
                    .put("confidence",show.confidence()).put("intensity",show.intensity()).put("reason","section"))
                while (showEvents.size > 24) showEvents.removeFirst()
            }
            showEvent = show
            val updated = LinkedHashMap(published.outputs)
            for ((screen, encoded) in published.outputs) {
                val interval = if (screen == "rear") if (rearEco) 180 else 90 else 75
                if (now - (musicAt[screen] ?: -1000) < interval || active[screen] != true) continue
                val output = JSONObject(encoded)
                if (!output.optBoolean("rhythm") || !output.optBoolean("musicSupported")) continue
                musicAt[screen] = now
                music[screen] = sample
                updated[screen] = output.put("music", sample.json(musicScale(screen))).toString()
                musicDiagnostics.sent(screen, input.generation, output.optString("stage"))
            }
            if (updated == published.outputs) return
            val changedFront = updated["front"] != published.outputs["front"]
            published = published.copy(outputs=updated,revision=++revision)
            // Rear receives the same signal from its existing native snapshot polling.
            if (changedFront && outputListeners.isNotEmpty()) {
                val delta = JSONObject().put("revision",revision).put("outputs",JSONObject(updated.mapValues { JSONObject(it.value) }))
                for (listener in outputListeners) runCatching { listener.accept(delta) }
            }
        }
    }

    private fun analysisDiagnosticsLocked(): JSONObject {
        val f = features[featureKey] ?: features[analysisKey(track,"")]
        fun number(name: String, value: Number?) = name to (value ?: JSONObject.NULL)
        val bands = JSONObject(listOf(number("low",f?.low),number("mid",f?.mid),number("high",f?.high)).toMap())
        val fields = JSONObject(listOf(
            number("bpm",f?.bpm), number("bpmConfidence",f?.bpmConfidence), number("energy",f?.energy),
            number("dynamicRange",f?.dynamicRange), number("transient",f?.transient),
            number("rhythmStability",f?.rhythmStability), number("analysisMs",f?.analysisMs),
            number("decodedAnalysisWindowMs",if (f?.analysisMs != null) 10_000 else null),
        ).toMap())
        return fields.put("song", PlaybackDiagnostics.anonKey(track)).put("source", f?.source ?: "none")
            .put("frequencyBands",bands).put("cacheHit", cacheHit)
            .put("playbackPath", outputUnavailable ?: if (f?.source == "native_pcm") "media3_pcm" else "unconfirmed")
            .put("reason", featureTerminal ?: outputUnavailable ?: if (f?.source == "native_pcm") "measured" else "not_measured")
    }

    private fun rememberDiagnosticsLocked() {
        if (track.isNotEmpty() && published.outputs.isNotEmpty() && ProAuthManager.stageProEntitled()) {
            lastObservation = buildDiagnosticsLocked().put("previousObservation",true).toString()
        }
    }

    @JvmStatic fun diagnosticsSnapshot(): JSONObject = synchronized(lock) {
        if (app == null || !ProAuthManager.stageProEntitled()) return@synchronized JSONObject()
        if (generation.get() == outputGeneration && track.isNotEmpty() && published.outputs.isNotEmpty()) buildDiagnosticsLocked()
        else if (lastObservation.isNotEmpty()) JSONObject(lastObservation)
        else JSONObject()
    }

    private fun buildDiagnosticsLocked(): JSONObject {
        val render = JSONObject()
        for (screen in screens) {
            val out = published.outputs[screen]?.let { JSONObject(it) }
            val style = out?.optString("stage").orEmpty()
            render.put(screen, musicDiagnostics.snapshot(screen, outputGeneration,style)
                .put("active", active[screen] == true).put("style",style).put("supported",out?.optBoolean("musicSupported") == true)
                .put("enabled",out?.optBoolean("rhythm") == true).put("ecoLimited",screen == "rear" && rearEco)
                .put("path", if (screen == "rear" && !rearNativeModulation) "legacy_theme_static" else "app_renderer"))
        }
        return JSONObject().put("analysis",analysisDiagnosticsLocked()).put("decisions",JSONObject(decisionDetails)).put("render",render)
            .put("show",JSONObject().put("phase",showEvent?.phase()).put("mediaMs",showEvent?.positionMs())
                .put("confidence",showEvent?.confidence()).put("intensity",showEvent?.intensity())
                .put("replayed",showEvent?.replayed()).put("frontSwitches",0).put("rearSwitches",0)
                .put("playInstance",playInstance)
                .put("frontReason",if (manual.containsKey("front")) "manual_override" else "song_locked")
                .put("rearReason",if (manual.containsKey("rear")) "manual_override" else "song_locked")
                .put("rearPolicy",if (rearEco) "in_stage_only_eco" else "active_app_renderer")
                .put("events",JSONArray(showEvents.toList())))
    }

    private fun recordScene(screen: String, reason: String, style: String, sceneId: Long) {
        showEvents.addLast(JSONObject().put("screen",screen).put("positionMs",showEvent?.positionMs())
            .put("confidence",showEvent?.confidence()).put("reason",reason).put("stage",style).put("sceneId",sceneId))
        while (showEvents.size > 24) showEvents.removeFirst()
    }

    // Legacy renderer registration is a no-op. Candidate filtering uses the real all-style / rear
    // capability projections, never the obsolete six-scene live swapping allowlist.
    @JvmStatic fun setRearSceneRenderers(@Suppress("UNUSED_PARAMETER") supported: Set<String>) = Unit

    private fun validInitialScene(screen: String, trackId: String, outputEpoch: String, lease: String,
        version: Long, sceneId: Long, style: String): InitialScene? {
        val input = latest ?: return null
        if (screen !in screens || active[screen] != true || version != generation.get() || version != outputGeneration ||
            trackId != track || outputEpoch != epoch || lease != outputSession || input.receipt() != outputReceipt() ||
            manual[screen]?.forTrack(outputReceipt(),allowed(screen)) != null) return null
        return initialScenes[screen]?.takeIf { it.playInstance == playInstance && it.id == sceneId && it.choice.style == style }
    }

    @JvmStatic @JvmOverloads fun reportSceneRenderOutcome(
        screen: String, trackId: String, outputEpoch: String, lease: String, version: Long, sceneId: Long,
        style: String, ready: Boolean, retainedStyle: String = "", cause: String = "",
    ): Boolean = synchronized(lock) {
        val initial = validInitialScene(screen,trackId,outputEpoch,lease,version,sceneId,style) ?: return@synchronized false
        if (ready || initial.presented || initial.abandoned) return@synchronized false
        if (initial.retryUsed) {
            initialScenes[screen] = initial.copy(abandoned = true)
            recordScene(screen, "initial_fallback_failed", style, sceneId)
            publish()
            return@synchronized false // No third renderer or late success can acquire this song.
        }
        // This receipt has already passed the active scene and exact playback generation checks.
        // Queue a native CAS clear outside the StagePro lock: no stale badge, no clearing newer/manual selections.
        if(initial.workshopReady&&initial.workshopGeneration>=0L){
            val identity=io.github.huleixin.tingyu.workshop.WorkshopTrackIdentity(trackId,lease,outputEpoch)
            scope.launch{WorkshopDirector.clearFailed(screen,style,identity,initial.workshopGeneration,initial.id)}
        }
        val lateDecision = cause == "decision_delivery_timeout"
        if (!lateDecision) {
            choices.getValue(screen).remove(featureKey)
            recentRendererFailure.getValue(screen)[style] = SystemClock.elapsedRealtime() + 45_000L
        }
        // A renderer can keep its already painted scene rather than warming another
        // GPU instance, but the retained style still must be eligible for this screen.
        val alternate = retainedStyle.takeIf { it != style && it in pool(screen) &&
                (initial.mode != "smart" || (it in tags && it != "still")) }
            ?: initial.fallback.takeIf { it != style && it in allowed(screen) }
        recordScene(screen, if (lateDecision) "decision_delivery_timeout" else "initial_renderer_failed", style, sceneId)
        initialScenes[screen] = if (alternate == null) initial.copy(retryUsed = true, abandoned = true) else initial.copy(
            id = sceneSequence.incrementAndGet(), retryUsed = true, workshopPending=false,workshopReady=false,choice = initial.choice.copy(
                style = alternate, reason = "首选舞台加载失败，沿用本曲备选", score = 0, source = "none"))
        publish()
        true
    }

    @JvmStatic fun reportScenePresented(
        screen: String, trackId: String, outputEpoch: String, lease: String, version: Long, sceneId: Long,
        style: String, elapsedMs: Long,
    ): Boolean = synchronized(lock) {
        val initial = validInitialScene(screen,trackId,outputEpoch,lease,version,sceneId,style) ?: return@synchronized false
        if (initial.presented || initial.abandoned) return@synchronized false
        initialScenes[screen] = initial.copy(presented = true)
        if (lastDisplayedPlayInstance.put(screen,playInstance) != playInstance) recent(screen,style)
        if (initial.mode == "smart" && !initial.retryUsed && initial.choice.source == "native_pcm" && !initial.choice.provisional) {
            choices.getValue(screen).store(featureKey, initial.choice, 128)
        }
        recordScene(screen, "first_frame_presented", style, sceneId)
        if (elapsedMs in 0..5_000L) showEvents.last().put("transitionMs",elapsedMs)
        publish()
        true
    }

    @JvmStatic fun reportRenderApplied(
        screen: String, trackId: String, outputEpoch: String, lease: String, version: Long, style: String, values: JSONObject,
    ) = synchronized(lock) {
        if (screen !in screens || active[screen] != true || outputGeneration != generation.get() || outputGeneration != version ||
            trackId != track || outputEpoch != epoch || lease != outputSession || !playing || outputUnavailable != null) return@synchronized
        val output = published.outputs[screen]?.let { JSONObject(it) } ?: return@synchronized
        if (style != output.optString("stage") || !output.optBoolean("rhythm") || !output.optBoolean("musicSupported")) return@synchronized
        musicDiagnostics.applied(screen,version,style,values,SystemClock.elapsedRealtime(),music[screen]?.observedAt)
    }

    @JvmStatic fun action(context: Context, request: JSONObject): JSONObject = synchronized(lock) {
        init(context)
        refreshExpiredAvailabilityLocked()
        val op = request.optString("op")
        val screen = request.optString("screen","front").takeIf { it in screens }
            ?: return@synchronized JSONObject().put("error","invalid_screen")
        if (op == "renderApplied") {
            if (screen == "front" && ProAuthManager.stageProEntitled()) request.optJSONObject("channels")?.let {
                reportRenderApplied(screen,request.optString("trackId"),request.optString("epoch"),request.optString("outputSessionId"),
                    request.optLong("generation",-1),request.optString("style"),it)
            }
            return@synchronized JSONObject()
        }
        if (op == "visibility" && screen != "front") return@synchronized JSONObject().put("error","not_authoritative")
        if (op == "clear-preview") {
            val owner = request.optString("editId")
            if (owner.isEmpty() || previewOwners[screen] == owner) {
                clearTuningPreview(screen)
                publish()
            }
            return@synchronized currentSnapshot()
        }
        if (op != "visibility" && !ProAuthManager.stageProEntitled()) return@synchronized JSONObject().put("error","not_entitled")
        val config = profile(screen)
        val name = request.optString("name").trim()
        fun duplicatePresetName() = items(presets()).any {
            it.optString("screen") == screen && it.optString("id") != request.optString("id") &&
                it.optString("name").trim().equals(name, ignoreCase = true)
        }
        val id = request.optString("id")
        when (op) {
            "configure" -> {
                fun decisionKey() = listOf("mode","style","preference","poolId").map(config::optString)
                val before = decisionKey()
                val mode = request.optString("mode").takeIf { it in listOf("fixed","random","smart") }
                if (mode != null) {
                    if (mode != config.optString("mode")) manual.remove(screen)
                    config.put("mode",mode).put("configured",true)
                }
                request.optString("style").takeIf { it in allowed(screen) }?.let {
                    config.put("style",it).put("configured",true).put("explicitStyle",true)
                }
                if (!config.optBoolean("explicitStyle")) request.optString("fallbackStyle").takeIf { it in allowed(screen) }?.let {
                    config.put("style",it)
                }
                request.optString("preference").takeIf { it in listOf("balanced","atmosphere","rhythm") }?.let { config.put("preference",it) }
                request.optString("poolId").takeIf { it == "default" || findOwned(pools(), it, screen) != null }?.let { config.put("poolId",it) }
                if (request.has("rhythm")) config.put("rhythm",request.optBoolean("rhythm")).put("configured",true)
                request.optString("spectrumStrength").takeIf { it in spectrumStrengths }?.let {
                    config.put("spectrumStrength",it)
                }
                config.remove("showSwitch")
                if (before != decisionKey()) {
                    clearTuningPreview(screen)
                    choices.getValue(screen).clear()
                    if (before.first() != config.optString("mode")) {
                        manual.remove(screen)
                        discardScene(screen)
                    }
                }
            }
            "select-style" -> {
                val style = request.optString("style").takeIf { it in allowed(screen) }
                    ?: return@synchronized JSONObject().put("error", "unsupported_style")
                val input = latest
                val mode = config.optString("mode")
                if (runtimeReady() && mode in setOf("random","smart") && config.optBoolean("configured") && input != null) {
                    // WebView requests can queue across a track boundary. Native callers already run here synchronously.
                    if (request.has("trackId") && (request.optString("trackId") != input.key ||
                        (request.has("epoch") && request.optString("epoch") != input.epoch) ||
                        (request.has("outputSessionId") && request.optString("outputSessionId") != input.outputSession) ||
                        (request.has("generation") && request.optLong("generation", -1L) != input.generation))) {
                        return@synchronized JSONObject().put("error", "stale_track")
                    }
                    if (outputGeneration != input.generation) take(input)
                    manual[screen] = StageProDecision.Manual(input.receipt(),style)
                    discardScene(screen)
                } else {
                    config.put("style",style).put("explicitStyle",true)
                }
                clearTuningPreview(screen)
            }
            "pool-save" -> {
                if (name.length > 64) return@synchronized JSONObject().put("error","name_too_long")
                if (name.isEmpty()) return@synchronized JSONObject().put("error","name_required")
                if (id.isNotEmpty() && findOwned(pools(),id,screen) == null)
                    return@synchronized JSONObject().put("error","unknown_pool")
                val record = findOwned(pools(),id,screen) ?: JSONObject().put("id",UUID.randomUUID().toString()).put("screen",screen).also {
                    if (items(pools()).count { it.optString("screen") == screen } >= 32)
                        return@synchronized JSONObject().put("error","pool_limit")
                    pools().put(it)
                }
                record.put("name",name).put("styles",JSONArray(request.strings("styles").filter { it in allStyles }))
                    .put("excluded",JSONArray(request.strings("excluded").filter { it in allStyles }))
                if(request.has("workshopIds"))record.put("workshopIds",JSONArray(request.strings("workshopIds").filter{it in WorkshopDirector.profiles}))
                if(request.has("workshopExcludedIds"))record.put("workshopExcludedIds",JSONArray(request.strings("workshopExcludedIds").filter{it in WorkshopDirector.profiles}))
                choices.getValue(screen).clear()
            }
            "pool-delete" -> {
                if (findOwned(pools(),id,screen) == null) return@synchronized JSONObject().put("error","unknown_pool")
                data.put("pools",JSONArray(items(pools()).filter { it.optString("id") != id }))
                if (config.optString("poolId") == id) config.put("poolId","default")
                choices.getValue(screen).clear()
            }
            "preset-save" -> {
                if (!runtimeReady()) return@synchronized JSONObject().put("error","resources_unavailable")
                if (previews.containsKey(screen)) return@synchronized JSONObject().put("error","unfinished_tuning")
                if (name.length > 64) return@synchronized JSONObject().put("error","name_too_long")
                if (duplicatePresetName()) return@synchronized JSONObject().put("error","duplicate_name")
                if (name.isEmpty()) return@synchronized JSONObject().put("error","name_required")
                val style = request.optString("style").takeIf { it in allowed(screen) }
                    ?: return@synchronized JSONObject().put("error","unsupported_style")
                if (id.isNotEmpty() && !request.optBoolean("overwrite"))
                    return@synchronized JSONObject().put("error","confirm_overwrite")
                if (id.isNotEmpty() && findOwned(presets(),id,screen) == null)
                    return@synchronized JSONObject().put("error","unknown_preset")
                val record = findOwned(presets(),id,screen) ?: JSONObject().put("id",UUID.randomUUID().toString()).put("screen",screen).also {
                    if (items(presets()).count { it.optString("screen") == screen } >= 48)
                        return@synchronized JSONObject().put("error","preset_limit")
                    presets().put(it)
                }
                val existingStyle = record.optString("style")
                val snapshot = JSONObject()
                val base = request.optJSONObject("baseParams")
                val applied = config.optJSONObject("tuning")?.optJSONObject(style)
                tuning[style].orEmpty().forEach { field ->
                    val value = applied?.optDouble(field.key)?.takeIf { it.isFinite() }
                        ?: if (field.ordinary) base?.optDouble(field.key)?.takeIf { it.isFinite() } else null
                    if (value != null) snapshot.put(field.key,value.coerceIn(field.min,field.max))
                }
                record.put("version",1).put("name",name).put("style",style).put("params",snapshot)
                if (id.isNotEmpty() && config.optString("presetId") == id) {
                    val active = params(style,applied)
                    if (existingStyle != style || active.toString() != snapshot.toString()) config.put("presetId","")
                }
            }
            "preset-rename" -> {
                if (name.length > 64) return@synchronized JSONObject().put("error","name_too_long")
                if (duplicatePresetName()) return@synchronized JSONObject().put("error","duplicate_name")
                if (name.isEmpty()) return@synchronized JSONObject().put("error","name_required")
                val record = findOwned(presets(),id,screen) ?: return@synchronized JSONObject().put("error","unknown_preset")
                record.put("name",name)
            }
            "preset-apply" -> {
                if (!runtimeReady()) return@synchronized JSONObject().put("error","resources_unavailable")
                val preset = findOwned(presets(),id,screen) ?: return@synchronized JSONObject().put("error","unknown_preset")
                val style = preset.optString("style")
                if (preset.optInt("version") != 1 || style !in allowed(screen))
                    return@synchronized JSONObject().put("error","incompatible_preset")
                val input = latest
                if (runtimeReady() && config.optString("mode") in setOf("random", "smart") && input != null) {
                    if (outputGeneration != input.generation) take(input)
                    manual[screen] = StageProDecision.Manual(input.receipt(), style)
                    discardScene(screen)
                } else {
                    config.put("style", style).put("configured", true).put("explicitStyle", true)
                }
                clearTuningPreview(screen)
                config.put("presetId", id)
                config.getJSONObject("tuning").put(style,params(style,preset.optJSONObject("params")))
                choices.getValue(screen).clear()
            }
            "preset-delete" -> {
                if (findOwned(presets(),id,screen) == null) return@synchronized JSONObject().put("error","unknown_preset")
                data.put("presets",JSONArray(items(presets()).filter { it.optString("id") != id }))
                if (config.optString("presetId") == id) config.put("presetId","")
            }
            "clear" -> {
                config.put("configured",false).put("mode","fixed").put("rhythm",false)
                choices.getValue(screen).clear()
                manual.remove(screen)
                clearTuningPreview(screen)
                discardScene(screen)
            }
            "tune", "reset-tuning", "preview-tuning", "release-base-tuning" -> {
                if (!runtimeReady()) return@synchronized JSONObject().put("error","resources_unavailable")
                val style = request.optString("style").takeIf { it in allowed(screen) }
                    ?: return@synchronized JSONObject().put("error","unsupported_style")
                val input = latest
                if (request.has("trackId") && (input == null || request.optString("trackId") != input.key ||
                    request.optString("epoch") != input.epoch || request.optString("outputSessionId") != input.outputSession ||
                    request.optLong("generation",-1L) != input.generation))
                    return@synchronized JSONObject().put("error","stale_track")
                val editId = request.optString("editId")
                val store = config.getJSONObject("tuning")
                fun removePreviewField(key: String) {
                    if (previews[screen]?.first != style || (editId.isNotEmpty() && previewOwners[screen] != editId)) return
                    val patch = previews[screen]?.second ?: return
                    patch.remove(key)
                    if (patch.length() == 0) clearTuningPreview(screen)
                }
                when (op) {
                    "reset-tuning" -> {
                        store.remove(style)
                        clearTuningPreview(screen)
                    }
                    "release-base-tuning" -> request.strings("keys").filter { key ->
                        tuning[style].orEmpty().any { it.key == key && it.ordinary }
                    }.forEach { key ->
                        store.optJSONObject(style)?.remove(key)
                        removePreviewField(key)
                    }
                    else -> {
                        val preview = op == "preview-tuning"
                        val patch = if (preview) request.optJSONObject("values")
                            ?: JSONObject().put(request.optString("key"),request.opt("value") ?: JSONObject.NULL)
                            else JSONObject().put(request.optString("key"),request.opt("value") ?: JSONObject.NULL)
                        val fields = tuning[style].orEmpty().associateBy { it.key }
                        val checked = JSONObject()
                        for (key in patch.keys()) {
                            val field = fields[key] ?: return@synchronized JSONObject().put("error","unsupported_parameter")
                            if (patch.isNull(key)) checked.put(key,JSONObject.NULL)
                            else {
                                val value = patch.optDouble(key).takeIf { it.isFinite() }
                                    ?: return@synchronized JSONObject().put("error","invalid_value")
                                checked.put(key,value.coerceIn(field.min,field.max))
                            }
                        }
                        if (preview) {
                            if (previews[screen]?.first != style || previewOwners[screen] != editId) {
                                previews[screen] = style to JSONObject()
                                previewOwners[screen] = editId
                            }
                            val next = previews.getValue(screen).second
                            checked.keys().forEach { next.put(it,checked.get(it)) }
                        } else {
                            val next = store.optJSONObject(style) ?: JSONObject().also { store.put(style,it) }
                            checked.keys().forEach { key ->
                                if (checked.isNull(key)) next.remove(key) else next.put(key,checked.get(key))
                                removePreviewField(key)
                            }
                            if (!config.optBoolean("configured")) config.put("style",style).put("explicitStyle",true)
                            config.put("configured",true)
                        }
                    }
                }
                if (op != "preview-tuning") {
                    val selected = findOwned(presets(),config.optString("presetId"),screen)
                    if (selected?.optString("style") == style) config.put("presetId","")
                }
            }
            "visibility" -> {
                visibilityTickets.getValue(screen).incrementAndGet()
                if (!request.optBoolean("active")) {
                    clearTuningPreview(screen)
                    rememberDiagnosticsLocked()
                }
                active[screen] = request.optBoolean("active")
                if (screen == "rear") rearEco = request.optBoolean("eco")
            }
            "show-renderers" -> {
                if (screen != "front") return@synchronized JSONObject().put("error","unsupported_screen")
                return@synchronized JSONObject().put("accepted",true)
            }
            "show-render-presented" -> {
                if (screen != "front") return@synchronized JSONObject().put("error","unsupported_screen")
                return@synchronized JSONObject().put("accepted",reportScenePresented(screen,
                    request.optString("trackId"),request.optString("epoch"),request.optString("outputSessionId"),
                    request.optLong("generation",-1),request.optLong("sceneId",-1),request.optString("style"),
                    request.optLong("elapsedMs",-1)))
            }
            "show-render-ready", "show-render-failed" -> {
                if (screen != "front") return@synchronized JSONObject().put("error","unsupported_screen")
                if (!reportSceneRenderOutcome(screen, request.optString("trackId"),request.optString("epoch"),
                        request.optString("outputSessionId"),request.optLong("generation",-1),request.optLong("sceneId",-1),
                        request.optString("style"),op == "show-render-ready",request.optString("retainedStyle"),request.optString("reason")))
                    return@synchronized JSONObject().put("error","stale_scene")
                return@synchronized JSONObject().put("accepted",true)
            }
            else -> return@synchronized JSONObject().put("error","unknown_action")
        }
        if (op !in setOf("visibility","preview-tuning","clear-preview","show-renderers","show-render-failed") &&
            !(op == "select-style" && manual[screen] != null)) save()
        publish()
        currentSnapshot()
    }
}
