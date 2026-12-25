package io.github.huleixin.tingyu.workshop

import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.atomic.AtomicBoolean

internal interface WorkshopPersistence {
    fun read():ByteArray?
    /** Durably and atomically replace full document or throw; original remains on failure. */
    fun replace(bytes:ByteArray)
}
internal interface WorkshopTransport {
    fun getCatalog(canceled:()->Boolean):ByteArray
    fun getPackage(entry:WorkshopEntry,canceled:()->Boolean,progress:(Int)->Unit):ByteArray
    /** Local authorization only, not a connectivity probe. Called once per native snapshot. */
    fun catalogAccessBlockReason():String?=null
    fun packageAccessBlockReason(entry:WorkshopEntry):String?=null
    fun networkTrace():JSONObject?=null
}
internal data class WorkshopJob(val id:String,val phase:String,val transferred:Int=0,val total:Int=0,val errorCode:String?=null)
private data class Installed(val entry:WorkshopEntry,val proof:WorkshopCatalog,val zip:ByteArray,val pack:WorkshopPack)
private data class Selection(val id:String,val version:Int)
internal data class WorkshopTrackIdentity(val songKey:String,val sessionId:String,val epoch:String)
private data class AutoSelection(val selection:Selection?,val identity:WorkshopTrackIdentity,val directorScene:Long?=null,val directorSelectionGeneration:Long=-1L)
private data class Floor(val version:Int,val hash:String)

/** All trusted state and resource bytes in a single atomic ledger. Resource bytes are tiny and never executable.
 * Install publishes only after persist succeeds; screens receive immutable copies, no live file handles. */
internal class WorkshopRepository(
    private val policy:WorkshopPolicy?, private val transport:WorkshopTransport?,private val persistence:WorkshopPersistence,
    private val b64:WorkshopBase64,private val entitled:()->Boolean,private val clock:()->Long=System::currentTimeMillis,
    private val supportedTargets:Set<String> = setOf("front"),
    private val currentIdentity:()->WorkshopTrackIdentity?={null},
    private val notify:(JSONObject)->Unit={},
    private val targetAllowed:(String)->Boolean={true},
    private val entryTargetAllowed:(String,String)->Boolean={_,_->true},
    private val entryVersionAllowed:(String,String,Int,String)->Boolean={_,_,_,_->true},
    private val parameterAllowed:(String)->Boolean={true},
    private val entitlementPending:()->Boolean={false},
    private val legacyParameters:((String)->Map<String,JSONObject>)?=null,
    private val legacyCatalogueLedger:WorkshopPersistence?=null,
    private val legacyCataloguePolicy:WorkshopPolicy?=null,
    private val minimumCatalogueSequence:Long=1L,
    private val entryManifestAllowed:(String,JSONObject,JSONObject?)->Boolean={_,_,_->true}
) {
    companion object {private const val LIMIT=16*1024*1024}
    private val lock=Any()
    private var current:WorkshopCatalog?=null
    private var packs=linkedMapOf<Pair<String,Int>,Installed>()
    private var floors=linkedMapOf<String,Floor>()
    private var revocations=linkedSetOf<Pair<String,Int>>()
    private var selections=linkedMapOf<String,Selection>()
    private val autoSelections=linkedMapOf<String,AutoSelection>()
    private val manualTrackOverrides=HashMap<String,WorkshopTrackIdentity>()
    private var parameters=linkedMapOf<String,JSONObject>()
    private var jobs=linkedMapOf<String,WorkshopJob>()
    private var tokens=HashMap<String,AtomicBoolean>()
    private var generation=0L
    private var error:String?=null
    private data class CachedActive(val descriptor:JSONObject,val id:String,val version:Int,val access:String,val packageHash:String,val identity:WorkshopTrackIdentity?,val font:ByteArray?,val hash:String?,val crc:Long?)
    // Published only after verified atomic storage commit. Resource bytes are already verified
    // and owned by the registry. Native WebView requests read this immutable snapshot without
    // acquiring the disk/installer lock. Never decode an installed ZIP on a render request.
    @Volatile private var activeCache:Map<String,CachedActive> = emptyMap()
    @Volatile private var fixedCache=FixedBuiltinCandidates(-1L,emptyList())
    private fun allowed(target:String)=target in supportedTargets&&targetAllowed(target)
    private var inspecting=false
    private var inspected=false
    private fun ensureInitialized() {
        if(inspected||inspecting)return
        inspecting=true
        try{
            val activePolicy=policy?:return
            if(transport==null)return
            val primary=persistence.read()
            val migrating=primary==null&&legacyCatalogueLedger!=null
            val bytes=primary?:legacyCatalogueLedger?.read()?:return;demand(bytes.size<=LIMIT,"storage_limit")
            val doc=JSONObject(bytes.strictUtf8())
            demand(doc.optInt("schema")==1,"storage")
            val raw=doc.getJSONObject("catalogs")
            val proofs=raw.keys().asSequence().associateWith{h->
                val envelope=b64.decode(raw.getString(h))
                // Historic package proofs are read-only, not valid active catalogue inputs.
                val proof=runCatching{activePolicy.catalog(envelope,clock(),false).also{demand(it.sequence>=minimumCatalogueSequence,"catalog_namespace")}}
                    .getOrElse{legacyCataloguePolicy?.catalog(envelope,clock(),false)?.also{demand(it.sequence<minimumCatalogueSequence,"catalog_namespace")}?:throw it}
                demand(proof.payloadHash==h,"storage_integrity");proof
            }
            val storedCurrent=doc.optString("current").takeIf{it.isNotBlank()}?.let{proofs[it]?:throw WorkshopException("storage")}
            current=if(migrating)null else storedCurrent?.also{demand(it.sequence>=minimumCatalogueSequence,"catalog_namespace")}
            val revoked=doc.getJSONArray("revoked")
            demand(revoked.length()<=4096,"storage_limit")
            for(i in 0 until revoked.length()){
                val row=revoked.getJSONObject(i);val key=row.getString("id") to row.getInt("versionCode")
                demand(WORKSHOP_ID.matches(key.first)&&key.second>0,"storage")
                revocations.add(key)
            }
            storedCurrent?.revoked?.let{revocations.addAll(it)}
            val fl=doc.getJSONArray("floors");demand(fl.length()<=512,"storage_limit")
            for(i in 0 until fl.length()){
                val f=fl.getJSONObject(i);val id=f.getString("id");val ver=f.getInt("versionCode");val h=f.getString("hash")
                demand(WORKSHOP_ID.matches(id)&&ver>0&&WORKSHOP_HASH.matches(h),"storage");floors[id]=Floor(ver,h)
            }
            val ps=doc.getJSONArray("packs");demand(ps.length()<=48,"storage_limit")
            for(i in 0 until ps.length()){
                val p=ps.getJSONObject(i);val proof=proofs[p.getString("proof")]?:throw WorkshopException("storage")
                val entry=proof.entries.firstOrNull{it.id==p.getString("id")&&it.version==p.getInt("versionCode")}?:throw WorkshopException("storage")
                val zip=b64.decode(p.getString("zip"))
                // Future-app incompatibility is fail closed for read but preserving data through app rollback is not supported.
                val pack=activePolicy.unpack(entry,zip,true)
                val floor=floors[entry.id]?:throw WorkshopException("storage")
                demand(floor.version>=entry.version&&(floor.version!=entry.version||floor.hash==entry.hash),"storage_integrity")
                packs[entry.id to entry.version]=Installed(entry,proof,zip,pack)
            }
            val sel=doc.getJSONObject("selections");for(target in supportedTargets){
                val s=sel.optJSONObject(target)?:continue
                val key=Selection(s.getString("id"),s.getInt("versionCode"))
                if(packs.containsKey(key.id to key.version))selections[target]=key
            }
            val params=doc.optJSONObject("parameters")?:JSONObject();demand(params.length()<=96,"storage_limit")
            for(k in params.keys())params.optJSONObject(k)?.let{value->
                val target=k.substringBefore(":");val id=k.substringAfter(":");val schemas=packs.values.filter{it.entry.id==id}.map{it.pack.manifest}
                val limit=schemas.maxOfOrNull{it.json.getJSONArray("settings").length()}?:when(id){WORKSHOP_MOON_ID->69;"ext:tingyu.hz52"->10;"ext:tingyu.iron-time"->24;"ext:tingyu.word-tide"->20;"ext:tingyu.vinyl"->12;WORKSHOP_PIXEL_ID->16;WORKSHOP_SCENE_ID->14;else->8}
                if(target in supportedTargets&&WORKSHOP_ID.matches(id)&&value.length()<=limit)parameters[k]=copyJson(value)
            }
            // New namespace starts with no current catalogue, while hash-verified installed packs,
            // per-package rollback floors, revocations, selections and overrides survive offline.
            // The old ledger remains intact for older hosts; no network or entitlement is granted here.
            if(migrating)try{persist()}catch(e:Exception){error=(e as? WorkshopException)?.code?:"storage"}
        }catch(_:Exception){
            // Never replace unreadable state automatically; retain file for user recovery, refuse subsequent writes.
            current=null;packs.clear();floors.clear();revocations.clear();selections.clear();parameters.clear();error="storage_integrity"
        }finally{inspecting=false;inspected=true}
    }
    /** Only resource settings from previously verified, non-revoked local packs; no catalog or authorization transfer. */
    fun legacyParameterOverrides(id:String):Map<String,JSONObject> = synchronized(lock){
        ensureInitialized()
        if(error=="storage_integrity"||id !in FixedBuiltinReviewed.pins)return@synchronized emptyMap()
        val pack=packs.values.filter{it.entry.id==id&&(id to it.entry.version) !in revocations}.maxByOrNull{it.entry.version}?:return@synchronized emptyMap()
        supportedTargets.mapNotNull{target->
            val input=parameters["$target:$id"]?:return@mapNotNull null
            if(target !in pack.pack.manifest.targets)return@mapNotNull null
            val validated=WorkshopPolicy.parameters(pack.pack.manifest,input)
            target to JSONObject().also{out->input.keys().forEach{key->if(validated.has(key)&&sameJson(input.get(key),validated.get(key)))out.put(key,validated.get(key))}}
        }.toMap()
    }
    fun initialize(){synchronized(lock){ensureInitialized();publish()}}
    private fun checkConfigured(){demand(policy!=null&&transport!=null,"catalog_not_configured");demand(error!="storage_integrity","storage_integrity")}
    private fun persist(){
        val catalogs=JSONObject()
        current?.let{catalogs.put(it.payloadHash,b64.encode(it.envelope))}
        packs.values.forEach{catalogs.put(it.proof.payloadHash,b64.encode(it.proof.envelope))}
        val packed=JSONArray()
        packs.values.forEach{p->packed.put(JSONObject().put("id",p.entry.id).put("versionCode",p.entry.version).put("proof",p.proof.payloadHash).put("zip",b64.encode(p.zip)))}
        val fs=JSONArray();floors.forEach{(id,f)->fs.put(JSONObject().put("id",id).put("versionCode",f.version).put("hash",f.hash))}
        val revs=JSONArray();revocations.forEach{(id,v)->revs.put(JSONObject().put("id",id).put("versionCode",v))}
        val sel=JSONObject();selections.forEach{(t,s)->sel.put(t,JSONObject().put("id",s.id).put("versionCode",s.version))}
        val prm=JSONObject();parameters.forEach{(k,v)->prm.put(k,v)}
        val bytes=JSONObject().put("schema",1).put("catalogs",catalogs).put("current",current?.payloadHash?:"")
            .put("packs",packed).put("floors",fs).put("revoked",revs).put("selections",sel).put("parameters",prm).toString().toByteArray(Charsets.UTF_8)
        demand(bytes.size<=LIMIT,"storage_limit")
        persistence.replace(bytes)
    }
    private fun transaction(work:()->Unit) {
        val oldC=current;val oldP=LinkedHashMap(packs);val oldF=LinkedHashMap(floors);val oldR=LinkedHashSet(revocations)
        val oldS=LinkedHashMap(selections);val oldAuto=LinkedHashMap(autoSelections);val oldParams=LinkedHashMap(parameters)
        try{work();persist()}catch(e:Exception){current=oldC;packs=oldP;floors=oldF;revocations=oldR;selections=oldS;autoSelections.clear();autoSelections.putAll(oldAuto);parameters=oldParams;throw e}
    }
    private fun compatibilityReason(e:WorkshopEntry,target:String?=null):String?=when{
        !e.manifest.compatible->"host_incompatible"
        target!=null&&target !in e.manifest.targets->"target_not_declared"
        target!=null&&(!allowed(target)||!entryTargetAllowed(target,e.id)||!entryVersionAllowed(target,e.id,e.version,e.hash)||!entryManifestAllowed(target,e.manifest.json,packs[e.id to e.version]?.pack?.stage))->if(target=="rear")"rear_mode_unsupported" else "host_incompatible"
        target==null&&e.manifest.targets.none{allowed(it)&&entryTargetAllowed(it,e.id)&&entryVersionAllowed(it,e.id,e.version,e.hash)&&entryManifestAllowed(it,e.manifest.json,packs[e.id to e.version]?.pack?.stage)}->"incompatible"
        else->null
    }
    private fun availability(e:WorkshopEntry,target:String?=null,requireFresh:Boolean=false):String?=
        compatibilityReason(e,target)?:when{
            e.id to e.version in revocations->"revoked"
            !entitled()->if(entitlementPending()) "entitlement_pending" else "not_entitled"
            requireFresh&&current?.fresh(clock())!=true->"catalog_expired"
            else->null
        }
    private fun localInstalled(e:WorkshopEntry):Boolean=packs[e.id to e.version]?.entry?.hash==e.hash
    private fun catalogBlock():String?=when{
        policy==null||transport==null->"catalog_not_configured"
        error=="storage_integrity"->"storage_integrity"
        else->runCatching{transport?.catalogAccessBlockReason()}.getOrDefault("beta_authorization_required")
    }
    private fun downloadReason(e:WorkshopEntry,target:String?=null,catalogGate:String?=catalogBlock()):String?{
        availability(e,target)?.let{return it}
        catalogGate?.let{return it}
        transport?.packageAccessBlockReason(e)?.let{return it}
        val c=current?:return "catalog_required"
        if(!c.fresh(clock()))return "catalog_expired"
        if(c.entries.none{it.id==e.id&&it.version==e.version&&it.hash==e.hash})return "not_listed"
        val floor=floors[e.id]
        if(floor!=null&&e.version<floor.version)return "rollback"
        if(floor!=null&&e.version==floor.version&&e.hash!=floor.hash)return "version_conflict"
        return null
    }
    private fun currentDownload(id:String):WorkshopEntry {
        val c=current?:throw WorkshopException("catalog_required")
        val e=c.entries.firstOrNull{it.id==id}?:throw WorkshopException("not_listed")
        downloadReason(e)?.let{throw WorkshopException(it)}
        return e
    }
    /** The same resolver drives installed and directory rows. Directory expiry/IO never invalidate a verified local pack. */
    private fun targetAvailability(e:WorkshopEntry,target:String,catalogGate:String?):JSONObject{
        val installed=localInstalled(e)
        val reason=availability(e,target)?:if(installed)null else "not_installed"
        val download=downloadReason(e,target,catalogGate)
        val selected=effectiveSelection(target)?.takeIf{it.id==e.id}
        val selectedUsable=selected?.let{packs[it.id to it.version]}?.let{availability(it.entry,target)==null}==true
        return JSONObject().put("compatible",compatibilityReason(e,target)==null).put("installed",installed).put("canUse",reason==null)
            .put("canDownload",download==null&&!installed).put("reason",reason?:JSONObject.NULL)
            .put("downloadReason",download?:JSONObject.NULL).put("selectedVersion",selected?.version?:JSONObject.NULL).put("selectedUsable",selectedUsable)
    }
    private fun view(e:WorkshopEntry,installed:Boolean,catalogGate:String?):JSONObject{
        // Legacy available remains global for older clients, but a matching local entry is usable offline even in directory row.
        val local=localInstalled(e)
        val reason=if(local)availability(e) else downloadReason(e,catalogGate=catalogGate)
        val latest=current?.entries?.firstOrNull{it.id==e.id}
        return JSONObject().put("manifest",copyJson(e.manifest.json)).put("size",e.size).put("sha256",e.hash)
            .put("available",reason==null).put("blockedReason",reason?:JSONObject.NULL)
            .put("availability",JSONObject().also{row->listOf("front","rear").forEach{row.put(it,targetAvailability(e,it,catalogGate))}})
            .put("updateAvailable",installed&&latest!=null&&latest.version>e.version&&downloadReason(latest,catalogGate=catalogGate)==null)
            .also{row->(if(latest!=null&&latest.version==e.version&&latest.hash==e.hash)latest.preview else e.preview)?.let{row.put("preview",it.asJson())}}
    }
    private fun catalogNetworkStatus():String{
        val j=jobs["@catalog"]?:return "unknown"
        if(j.phase=="checking")return "checking";if(j.phase=="ready")return "reachable"
        val code=j.errorCode?:return "unknown"
        return when{
            code=="canceled"->"unknown"
            code.startsWith("network_")||code in setOf("catalog_io","beta_policy_network")->"network_error"
            code in setOf("beta_policy_invalid","beta_grant_invalid")->"integrity_error"
            code.startsWith("beta_")&&code !in setOf("beta_policy_service","beta_policy_unpublished")->"auth_error"
            code.startsWith("http_")||code in setOf("beta_policy_service","beta_policy_unpublished","catalog_not_configured")->"service_error"
            else->"integrity_error"
        }
    }
    private fun snapshotLocked():JSONObject{
        val catalogGate=catalogBlock()
        val catalog=JSONArray();current?.entries?.forEach{catalog.put(view(it,false,catalogGate))}
        val installed=JSONArray();packs.values.groupBy{it.entry.id}.values.forEach{ps->installed.put(view(ps.maxBy{it.entry.version}.entry,true,catalogGate))}
        val select=JSONObject()
        val selectionVersions=JSONObject()
        for(t in listOf("front","rear")){
            val s=effectiveSelection(t);val p=s?.let{packs[it.id to it.version]}
            val available=p?.takeIf{availability(it.entry,t)==null}
            select.put(t,available?.entry?.id?:JSONObject.NULL)
            selectionVersions.put(t,available?.entry?.version?:JSONObject.NULL)
        }
        val j=JSONArray();jobs.values.forEach{v->j.put(JSONObject().put("id",v.id).put("phase",v.phase).put("transferred",v.transferred).put("total",v.total).put("errorCode",v.errorCode?:JSONObject.NULL))}
        return JSONObject().put("configured",policy!=null&&transport!=null).put("catalogFresh",current?.fresh(clock())==true)
            .put("catalogExpiresAt",current?.expiresAt?:JSONObject.NULL).put("catalogNetworkStatus",catalogNetworkStatus())
            .put("catalogAccessBlockedReason",catalogGate?:JSONObject.NULL).put("lastNetworkTrace",transport?.networkTrace()?:JSONObject.NULL).put("supportedTargets",JSONArray(supportedTargets.filter{allowed(it)})).put("entitled",entitled())
            .put("catalogEntries",catalog).put("installed",installed).put("selections",select).put("selectionVersions",selectionVersions).put("jobs",j)
            // The foreground selection and its verified descriptor must describe the same generation.
            // Durable manual intent is separate from the currently usable descriptor. During cold
            // restore a compatible rear host/entitlement may not be ready yet; do not mistake
            // a null usable selection for no saved user choice. Never grants access by itself.
            .put("rearManualRequested",selections["rear"]?.id?:JSONObject.NULL)
            .put("rearManualReason",selections["rear"]?.let{val p=packs[it.id to it.version];if(p==null)"not_installed" else availability(p.entry,"rear")}?:JSONObject.NULL)
            .put("frontRequested",if(select.isNull("front"))JSONObject.NULL else effectiveSelection("front")?.id?:JSONObject.NULL)
            .put("frontActive",if(select.isNull("front"))JSONObject.NULL else
                (currentCached("front")?:buildActive("front"))?.descriptor?.let(::copyJson)?:JSONObject.NULL)
            .put("songSelections",JSONObject().also{root->autoSelections.forEach{(target,s)->if(currentIdentity()==s.identity)root.put(target,JSONObject().put("id",s.selection?.id?:JSONObject.NULL).put("songKey",s.identity.songKey).put("sessionId",s.identity.sessionId).put("epoch",s.identity.epoch))}})
            .put("manualOverrides",JSONObject().also{root->val identity=currentIdentity();manualTrackOverrides.forEach{(target,s)->if(identity==s)root.put(target,JSONObject().put("songKey",s.songKey).put("sessionId",s.sessionId).put("epoch",s.epoch))}})
            .put("parameters",JSONObject().also{root->parameters.forEach{(k,v)->val target=k.substringBefore(":");val id=k.substringAfter(":");val perTarget=root.optJSONObject(target)?:JSONObject().also{root.put(target,it)};perTarget.put(id,copyJson(v))}}).put("generation",generation).put("localBytes",packs.values.sumOf{it.zip.size.toLong()}).put("errorCode",error?:JSONObject.NULL)
    }
    fun snapshot():JSONObject=synchronized(lock){ensureInitialized();snapshotLocked()}
    private fun publish(changed:Boolean=true){
        if(changed){fixedCache=FixedBuiltinCandidates(-1L,emptyList());generation++}
        // Download progress doesn't alter the active renderer, but selection/authorization,
        // revocation, expiry or mode changes publish a new immutable descriptor.
        if(changed){activeCache=supportedTargets.mapNotNull{t->buildActive(t)?.let{t to it}}.toMap()
            fixedCache=FixedBuiltinCandidates(generation,packs.values.mapNotNull{p->
                val e=p.entry;val pin=FixedBuiltinReviewed.pinFor(e.id,e.version)?:return@mapNotNull null
                if(e.version!=pin.version||e.hash!=pin.sha||"rear" !in e.manifest.targets||availability(e,"front")!=null)return@mapNotNull null
                if(e.id==WORKSHOP_SWEET_ID&&(p.pack.fontHash!=WORKSHOP_SWEET_FONT_SHA256||p.pack.font?.size!=1119336))return@mapNotNull null
                FixedBuiltinCandidate(e.id,pin.mode,e.version,e.hash,e.manifest.access,generation,e.manifest.json.optString("name").take(80))
            })
        }
        notify(snapshotLocked())
    }
    /** Immutable cache from verified committed local packages; never consult caller JSON or authorize rear Workshop. */
    fun fixedBuiltinGeneration():Long=fixedCache.generation
    fun fixedBuiltinCandidates():FixedBuiltinCandidates {
        val state=fixedCache
        return FixedBuiltinCandidates(state.generation,state.rows.filter{entitled()})
    }
    fun fixedBuiltinCandidate(id:String,version:Int,sha:String,expectedGeneration:Long):FixedBuiltinCandidate? {
        val state=fixedCache
        if(state.generation!=expectedGeneration)return null
        return state.rows.singleOrNull{it.id==id&&it.version==version&&it.sha==sha&&entitled()}
    }
    /** Canonical rear selection only, exact current verified fixed mode. Never turns config strings into authority. */
    fun fixedSelectedRear():FixedBuiltinSelection? {
        val v=currentCached("rear")?:return null
        val gen=v.descriptor.optLong("generation",-1L)
        val c=fixedBuiltinCandidate(v.id,v.version,v.packageHash,gen)?:return null
        return FixedBuiltinSelection(c,v.identity,gen)
    }
    fun capabilityChanged(){synchronized(lock){ensureInitialized();publish()}}
    fun refresh(){
        val token=AtomicBoolean()
        synchronized(lock){ensureInitialized();try{checkConfigured()}catch(e:WorkshopException){if(error!="storage_integrity")error=e.code;publish();return}
            if(tokens.containsKey("@catalog"))return
            tokens["@catalog"]=token;error=null;jobs["@catalog"]=WorkshopJob("@catalog","checking");publish(false)}
        try{
            val response=transport!!.getCatalog{token.get()}
            val c=policy!!.catalog(response,clock())
            synchronized(lock){
                demand(!token.get(),"canceled")
                val previous=current
                demand(c.sequence>=minimumCatalogueSequence,"catalog_namespace")
                demand(previous==null||c.sequence>=previous.sequence,"catalog_rollback")
                demand(previous==null||c.sequence!=previous.sequence||c.payloadHash==previous.payloadHash,"catalog_conflict")
                transaction {
                    current=c; revocations.addAll(c.revoked);demand(revocations.size<=4096,"storage_limit")
                    selections.entries.removeAll { (_,s)->s.id to s.version in revocations };autoSelections.entries.removeAll{(_,v)->v.selection?.let{it.id to it.version in revocations}==true}
                }
                jobs["@catalog"]=WorkshopJob("@catalog","ready");publish()
            }
        }catch(e:Exception){synchronized(lock){val code=if(token.get())"canceled" else (e as? WorkshopException)?.code?:"catalog_io";error=code;jobs["@catalog"]=WorkshopJob("@catalog","failed",errorCode=code);publish(false)}}
        finally{synchronized(lock){tokens.remove("@catalog")}}
    }
    fun install(id:String){
        if(!WORKSHOP_ID.matches(id)||id.length>96)return
        val token=AtomicBoolean()
        val pair=synchronized(lock){
            ensureInitialized()
            if(tokens.containsKey(id))return
            val e=try{checkConfigured();currentDownload(id)}catch(ex:WorkshopException){jobs[id]=WorkshopJob(id,"failed",errorCode=ex.code);publish(false);return}
            if(packs.containsKey(e.id to e.version)){jobs[id]=WorkshopJob(id,"installed",e.size,e.size);publish(false);return}
            if(tokens.keys.count{it!="@catalog"}>=2){jobs[id]=WorkshopJob(id,"failed",errorCode="busy");publish(false);return}
            tokens[id]=token;jobs[id]=WorkshopJob(id,"downloading",0,e.size);publish(false);e to current!!
        }
        val(e,proof)=pair
        try{
            var last=0;var lastProgressAt=System.nanoTime()/1_000_000L
            val bytes=transport!!.getPackage(e,{token.get()||!entitled()}){n->
                val tick=System.nanoTime()/1_000_000L
                if(n==e.size||(n-last>=8192&&tick-lastProgressAt>=250)){
                    last=n;lastProgressAt=tick;synchronized(lock){jobs[id]=WorkshopJob(id,"downloading",n,e.size);publish(false)}
                }
            }
            synchronized(lock){demand(!token.get(),"canceled");jobs[id]=WorkshopJob(id,"verifying",bytes.size,e.size);publish(false)}
            val pack=policy!!.unpack(e,bytes)
            synchronized(lock){
                demand(!token.get(),"canceled")
                val now=currentDownload(id)
                demand(now.version==e.version&&now.hash==e.hash&&sameJson(now.manifest.json,e.manifest.json),"catalog_changed")
                transaction {
                    demand(packs.keys.map{it.first}.distinct().size<24||packs.keys.any{it.first==id},"storage_limit")
                    val retained=selections.values.any{it.id==id}||autoSelections.values.any{it.selection?.id==id}
                    val selectedVersions=(selections.values+autoSelections.values.mapNotNull{it.selection}).filter{it.id==id}.map{it.version}.toSet()
                    packs.keys.removeAll{it.first==id&&it.second!=e.version&&(!retained||it.second !in selectedVersions)}
                    demand(packs.size<48,"storage_limit")
                    // Never migrate a private ZIP or selection, nor override previous stable preferences.
                    // Only first successful explicit install of the reviewed exact stable Pro resource can copy compatible values.
                    val reviewed=FixedBuiltinReviewed.pinFor(id,e.version)
                    if(floors[id]==null&&reviewed!=null&&reviewed.version==e.version&&reviewed.sha==e.hash&&e.manifest.access=="pro"){
                        val old=runCatching{legacyParameters?.invoke(id).orEmpty()}.getOrDefault(emptyMap())
                        old.forEach{(target,input)->
                            val key="$target:$id"
                            if(target in supportedTargets&&target in e.manifest.targets&&!parameters.containsKey(key)){
                                val validated=WorkshopPolicy.parameters(pack.manifest,input)
                                val compatible=JSONObject()
                                input.keys().forEach{k->if(validated.has(k)&&sameJson(input.get(k),validated.get(k)))compatible.put(k,validated.get(k))}
                                if(compatible.length()>0)parameters[key]=compatible
                            }
                        }
                    }
                    packs[id to e.version]=Installed(e,proof,bytes.clone(),pack)
                    floors[id]=Floor(e.version,e.hash)
                    // A requested fidelity upgrade retains the user's manually selected stage identity.
                    // A still-old theme host cannot render v2: leave its verified v1 selection intact.
                    if(id in WORKSHOP_SECOND_BATCH_RENDERERS&&e.version==2){
                        for((target,choice) in selections.toMap()){
                            if(choice.id==id&&choice.version==1&&compatibilityReason(e,target)==null)
                                selections[target]=Selection(id,e.version)
                        }
                    }
                }
                jobs[id]=WorkshopJob(id,"installed",e.size,e.size);publish()
            }
        }catch(ex:Exception){
            synchronized(lock){val code=if(token.get())"canceled" else (ex as? WorkshopException)?.code?:"download_io"
                jobs[id]=WorkshopJob(id,if(code=="canceled")"canceled" else "failed",errorCode=code);publish(false)}
        }finally{synchronized(lock){tokens.remove(id)}}
    }
    fun cancel(id:String){synchronized(lock){tokens[id]?.set(true)}}
    fun remove(id:String):Boolean=synchronized(lock){
        ensureInitialized();checkConfigured()
        if(!WORKSHOP_ID.matches(id))return@synchronized false
        tokens[id]?.set(true)
        if(packs.keys.none{it.first==id})return@synchronized false
        try{transaction { selections.entries.removeAll{it.value.id==id};autoSelections.entries.removeAll{it.value.selection?.id==id};packs.keys.removeAll{it.first==id} }}catch(e:Exception){jobs[id]=WorkshopJob(id,"failed",errorCode=(e as? WorkshopException)?.code?:"storage");publish(false);return@synchronized false}
        jobs.remove(id);publish();true
    }
    fun select(target:String,id:String?):Boolean=synchronized(lock){
        ensureInitialized()
        if(!allowed(target)&&id!=null)return@synchronized false
        if(target !in supportedTargets)return@synchronized false
        if(id==null){val identity=currentIdentity();val newlyManual=identity!=null&&manualTrackOverrides[target]!=identity;identity?.let{manualTrackOverrides[target]=it};if(!selections.containsKey(target)&&!autoSelections.containsKey(target)){if(newlyManual)publish();return@synchronized true}
            checkConfigured();transaction{selections.remove(target);autoSelections.remove(target);prune()};publish();return@synchronized true}
        checkConfigured()
        val p=packs.values.filter{it.entry.id==id}.maxByOrNull{it.entry.version}?:return@synchronized false
        if(availability(p.entry,target)!=null)return@synchronized false
        transaction{selections[target]=Selection(id,p.entry.version);autoSelections.remove(target);prune()};currentIdentity()?.let{manualTrackOverrides[target]=it};publish();true
    }
    private fun effectiveSelection(target:String):Selection? {
        val auto=autoSelections[target]?:return selections[target]
        if(currentIdentity()!=auto.identity)return null
        return auto.selection
    }
    fun selectForSong(target:String,id:String?,identity:WorkshopTrackIdentity,expectedGeneration:Long,directorScene:Long?=null):Boolean=synchronized(lock){
        ensureInitialized()
        if(!allowed(target)||expectedGeneration!=generation||listOf(identity.songKey,identity.sessionId,identity.epoch).any{it.isBlank()||it.length>512})return@synchronized false
        if(currentIdentity()!=identity||manualTrackOverrides[target]==identity)return@synchronized false
        if(id==null){if(autoSelections[target]?.let{it.selection==null&&it.identity==identity}==true)return@synchronized true
            autoSelections[target]=AutoSelection(null,identity);publish();return@synchronized true}
        checkConfigured()
        val oldAuto=autoSelections[target]
        if(oldAuto?.identity==identity&&oldAuto.selection?.id==id&&oldAuto.directorScene==directorScene){val old=packs[id to oldAuto.selection.version];if(old!=null&&availability(old.entry,target)==null)return@synchronized true}
        val p=packs.values.filter{it.entry.id==id}.maxByOrNull{it.entry.version}?:return@synchronized false
        if(availability(p.entry,target)!=null||currentIdentity()!=identity)return@synchronized false
        val sel=AutoSelection(Selection(id,p.entry.version),identity,directorScene,if(directorScene!=null)generation+1L else -1L)
        if(autoSelections[target]==sel)return@synchronized true
        autoSelections[target]=sel;publish();true
    }
    /** Compare-and-clear only the failed automatic scene. A manual or newer scene cannot be retired
     * by a delayed renderer failure; a null selection deliberately suppresses the persisted manual stage for this song. */
    fun clearFailedDirector(target:String,id:String,identity:WorkshopTrackIdentity,expectedGeneration:Long,sceneId:Long):Boolean=synchronized(lock){
        ensureInitialized()
        val selected=autoSelections[target]?:return@synchronized false
        if(expectedGeneration!=selected.directorSelectionGeneration||currentIdentity()!=identity||manualTrackOverrides[target]==identity||
            selected.identity!=identity||selected.selection?.id!=id||selected.directorScene!=sceneId)return@synchronized false
        autoSelections[target]=AutoSelection(null,identity);publish();true
    }
    /** Renderer failure may retire only the exact descriptor still current. Preserve installed bytes and parameters. */
    fun clearFailedStage(target:String,id:String,version:Int,expectedGeneration:Long,scope:String,identity:WorkshopTrackIdentity?):Boolean=synchronized(lock){
        ensureInitialized()
        if(target !in supportedTargets||expectedGeneration!=generation||scope !in setOf("manual","song"))return@synchronized false
        val current=effectiveSelection(target)?:return@synchronized false
        if(current.id!=id||current.version!=version)return@synchronized false
        val auto=autoSelections[target]
        if(scope=="song"){
            if(identity==null||auto==null||auto.directorScene!=null||auto.identity!=identity||currentIdentity()!=identity||manualTrackOverrides[target]==identity)return@synchronized false
            autoSelections[target]=AutoSelection(null,identity);publish();return@synchronized true
        }
        if(auto!=null)return@synchronized false
        // Manual fallback is explicit only for this exact failed descriptor. Existing parameters and installation remain for retry.
        select(target,null)
    }
    /** Optional next-track host callback; no install event can auto-select a stage. */
    fun advance(target:String):Boolean=synchronized(lock){
        ensureInitialized();if(autoSelections.containsKey(target))return@synchronized false;val selected=selections[target]?:return@synchronized false
        select(target,selected.id)
    }
    private fun prune(){
        val latest=packs.values.groupBy{it.entry.id}.mapValues{(_,v)->v.maxOf{it.entry.version}}
        val referenced=(selections.values+autoSelections.values.mapNotNull{it.selection}).map{it.id to it.version}.toSet()
        packs.keys.removeAll{it !in referenced&&latest[it.first]!=it.second}
    }
    fun parameter(target:String,id:String,key:String,value:Any):Boolean=synchronized(lock){
        ensureInitialized();checkConfigured()
        val sel=effectiveSelection(target)?.takeIf{it.id==id}?:return@synchronized false
        val pack=packs[sel.id to sel.version]?:return@synchronized false
        if(!parameterAllowed(target)||availability(pack.entry,target)!=null)return@synchronized false
        val old=parameters["$target:$id"]?:JSONObject(); val draft=copyJson(old).put(key,value)
        val checked=WorkshopPolicy.parameters(pack.entry.manifest,draft)
        if(!checked.has(key)||!sameJson(checked.get(key),value))return@synchronized false
        if(sameJson(old,checked))return@synchronized true
        transaction{parameters["$target:$id"]=checked};publish();true
    }
    private fun buildActive(target:String,defaults:Boolean=false):CachedActive?{
        val s=effectiveSelection(target)?:return null
        val p=packs[s.id to s.version]?:return null
        if(availability(p.entry,target)!=null)return null
        val identity=autoSelections[target]?.identity
        val descriptor=JSONObject().put("manifest",copyJson(p.pack.manifest.json)).put("stage",copyJson(p.pack.stage))
            .put("parameters",WorkshopPolicy.parameters(p.pack.manifest,if(defaults)JSONObject() else parameters["$target:${s.id}"]?:JSONObject()))
            .put("generation",generation).put("songKey",identity?.songKey?:JSONObject.NULL).put("epoch",identity?.epoch?:JSONObject.NULL).put("sessionId",identity?.sessionId?:JSONObject.NULL)
            .put("scope",if(identity!=null)"song" else "manual")
            .put("directorSceneId",autoSelections[target]?.directorScene?:JSONObject.NULL)
            .put("directorSelectionGeneration",autoSelections[target]?.directorSelectionGeneration?:-1L)
            .put("songIdentity",identity?.let{JSONObject().put("songKey",it.songKey).put("sessionId",it.sessionId).put("epoch",it.epoch)}?:JSONObject.NULL)
        if(p.pack.font!=null&&p.pack.fontHash!=null)descriptor.put("fontAsset",JSONObject().put("sha256",p.pack.fontHash).put("size",p.pack.font.size))
        return CachedActive(descriptor,s.id,s.version,p.entry.manifest.access,p.entry.hash,identity,p.pack.font,p.pack.fontHash,p.pack.font?.let{bytes->java.util.zip.CRC32().also{it.update(bytes)}.value})
    }
    private fun currentCached(target:String):CachedActive?{
        if(!allowed(target))return null
        val v=activeCache[target]?:return null
        if(!entryTargetAllowed(target,v.id)||!entryVersionAllowed(target,v.id,v.version,v.packageHash))return null
        if(!entitled())return null
        if(v.identity!=null&&currentIdentity()!=v.identity)return null
        return v
    }
    /** UI callers can wait on asynchronous store initialization. Actual WebView read path must never do I/O. */
    fun activeStage(target:String):JSONObject?=synchronized(lock){
        ensureInitialized();buildActive(target)?.descriptor
    }
    /** App-owned preview only: reviewed fixed signed defaults, never saved per-stage parameters. */
    fun activeFixedDefaultRear():JSONObject?=synchronized(lock){
        ensureInitialized();val v=buildActive("rear",true)?:return@synchronized null
        val pin=FixedBuiltinReviewed.pinFor(v.id,v.version)?:return@synchronized null
        v.descriptor.takeIf{v.version==pin.version&&v.packageHash==pin.sha}
    }
    fun cachedStage(target:String):JSONObject?=currentCached(target)?.descriptor?.let{copyJson(it)}
    fun cachedFont(target:String,id:String,version:Int,sha256:String):ByteArray?{
        if(id!=WORKSHOP_SWEET_ID||!WORKSHOP_HASH.matches(sha256)||version<1)return null
        val v=currentCached(target)?:return null
        if(v.id!=id||v.version!=version||v.hash!=sha256)return null
        return v.font?.clone()
    }
    fun cachedFontPacket(target:String,id:String,version:Int,sha256:String,chunk:Int):JSONObject?{
        if(id!=WORKSHOP_SWEET_ID||sha256!=WORKSHOP_SWEET_FONT_SHA256||version<1||chunk<0)return null
        val v=currentCached(target)?:return null
        if(v.id!=id||v.version!=version||v.hash!=sha256)return null
        val bytes=v.font?:return null
        val count=(bytes.size+8191)/8192
        if(chunk>=count||bytes.size!=1119336||!bytes.copyOfRange(0,4).contentEquals(byteArrayOf(119,79,70,50)))return null
        val crc=v.crc?:return null
        val data=bytes.copyOfRange(chunk*8192,minOf(bytes.size,(chunk+1)*8192))
        return JSONObject().put("encoding","identity").put("mime","font/woff2").put("data",b64.encode(data)).put("chunk",chunk).put("chunks",count).put("rawBytes",bytes.size).put("wireBytes",bytes.size).put("crc32",crc).put("wireCrc32",crc).put("sha256",sha256)
    }
    fun entitlementChanged(){synchronized(lock){ensureInitialized();if(!entitled())tokens.filterKeys{it!="@catalog"}.values.forEach{it.set(true)};publish()}}
}
