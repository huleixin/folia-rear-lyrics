package io.github.huleixin.tingyu.workshop

import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.net.URI
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.charset.CodingErrorAction
import java.nio.charset.StandardCharsets
import java.security.KeyFactory
import java.security.MessageDigest
import java.security.Signature
import java.security.interfaces.ECPublicKey
import java.security.spec.X509EncodedKeySpec
import java.security.spec.ECGenParameterSpec
import java.security.AlgorithmParameters
import java.security.spec.ECParameterSpec
import java.util.zip.ZipInputStream

internal class WorkshopException(val code: String): Exception(code)
internal fun demand(value:Boolean, code:String="schema") { if(!value) throw WorkshopException(code) }
internal fun ByteArray.sha256():String=MessageDigest.getInstance("SHA-256").digest(this).joinToString("") { "%02x".format(it.toInt() and 255) }
internal fun InputStream.bounded(limit:Int):ByteArray {
    val out=ByteArrayOutputStream()
    val buf=ByteArray(8192)
    while(true){ val n=read(buf); if(n<0)break; demand(n>0 && out.size()+n<=limit,"oversize"); out.write(buf,0,n) }
    return out.toByteArray()
}
internal fun ByteArray.strictUtf8():String=StandardCharsets.UTF_8.newDecoder()
    .onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(this)).toString()

/** Strict, bounded RFC 8259 validation before Android's permissive JSONObject parser. Reject duplicate keys. */
internal object StrictWorkshopJson {
    fun objectOf(bytes:ByteArray, limit:Int):JSONObject {
        demand(bytes.size in 2..limit,"json_size")
        val s=try{bytes.strictUtf8()}catch(_:Exception){throw WorkshopException("json_utf8")}
        Reader(s).validate()
        return try{JSONObject(s)}catch(_:Exception){throw WorkshopException("json_schema")}
    }
    private class Reader(private val s:String) {
        private var i=0; private var nodes=0
        private fun ws(){while(i<s.length && s[i] in charArrayOf(' ','\t','\r','\n')) i++}
        private fun take(c:Char):Boolean {ws(); if(i<s.length&&s[i]==c){i++;return true};return false}
        private fun need(c:Char){demand(take(c),"json_schema")}
        private fun code():Char { demand(i<s.length,"json_schema"); return s[i++] }
        private fun str():String{
            need('"'); val b=StringBuilder()
            while(true){val c=code(); if(c=='"')break
                demand(c.code>=32,"json_schema")
                if(c!='\\'){b.append(c);continue}
                when(val e=code()){
                    '"','\\','/'->b.append(e)
                    'b'->b.append('\b'); 'f'->b.append('\u000c'); 'n'->b.append('\n'); 'r'->b.append('\r'); 't'->b.append('\t')
                    'u'->{demand(i+4<=s.length,"json_schema"); val u=s.substring(i,i+4);demand(u.all{it in "0123456789abcdefABCDEF"},"json_schema");b.append(u.toInt(16).toChar());i+=4}
                    else->throw WorkshopException("json_schema")
                }
            }
            val t=b.toString(); var j=0
            while(j<t.length){val c=t[j++];if(c.isHighSurrogate()){demand(j<t.length&&t[j++].isLowSurrogate(),"json_schema")}else demand(!c.isLowSurrogate(),"json_schema")}
            return t
        }
        private fun value(depth:Int){
            demand(depth<=16 && ++nodes<=16000,"json_complexity"); ws(); demand(i<s.length,"json_schema")
            when(s[i]){
                '{'->{i++;val keys=HashSet<String>(); if(take('}'))return; do {demand(keys.add(str()),"json_duplicate"); need(':');value(depth+1)}while(take(','));need('}')}
                '['->{i++;if(take(']'))return;do{value(depth+1)}while(take(','));need(']')}
                '"'->str()
                't','f','n'->{val literal=when(s[i]){'t'->"true";'f'->"false";else->"null"};demand(s.startsWith(literal,i),"json_schema");i+=literal.length}
                else->{val start=i;while(i<s.length&&s[i] in "-+0123456789.eE")i++
                    demand(i-start in 1..40&&Regex("-?(0|[1-9][0-9]*)(\\.[0-9]+)?([eE][+-]?[0-9]+)?").matches(s.substring(start,i)),"json_number")
                    demand(s.substring(start,i).toDoubleOrNull()?.isFinite()==true,"json_number")}
            }
        }
        fun validate(){value(0);ws();demand(i==s.length,"json_schema")}
    }
}

internal const val WORKSHOP_CATALOG_LIMIT=384*1024
internal const val WORKSHOP_V4_CATALOG_LIMIT=768*1024
internal const val WORKSHOP_ZIP_LIMIT=96*1024
internal const val WORKSHOP_V2_ZIP_LIMIT=1400*1024
internal const val WORKSHOP_FONT_LIMIT=1258292
internal const val WORKSHOP_FONT_LICENSE_LIMIT=16*1024
internal const val WORKSHOP_SWEET_ID="ext:wjk.sweet-lyrics"
internal const val WORKSHOP_SWEET_RENDERER="sweet-lyrics-v1"
internal const val WORKSHOP_SCENE_ID="ext:cloudy.huanjing"
internal const val WORKSHOP_SCENE_RENDERER="scene-shift-v1"
internal const val WORKSHOP_PIXEL_ID="ext:zilux.pixel-journey"
internal const val WORKSHOP_PIXEL_RENDERER="pixel-journey-v1"
internal const val WORKSHOP_MOON_ID="ext:folium.moonfall"
internal const val WORKSHOP_MOON_RENDERER="moonfall-canvas-v1"
internal const val WORKSHOP_ABI2_SETTINGS_LIMIT=72
internal val WORKSHOP_COLOR=Regex("#[a-fA-F0-9]{6}")
internal val WORKSHOP_SECOND_BATCH_RENDERERS=mapOf(
    "ext:tingyu.hz52" to "hz52-canvas-v1",
    "ext:tingyu.iron-time" to "iron-time-canvas-v1",
    "ext:tingyu.word-tide" to "word-tide-canvas-v1",
    "ext:tingyu.vinyl" to "vinyl-canvas-v1")
private val WORKSHOP_DATA_RENDERERS=WORKSHOP_SECOND_BATCH_RENDERERS+WorkshopThirdBatch.renderers+mapOf(WORKSHOP_SCENE_ID to WORKSHOP_SCENE_RENDERER,WORKSHOP_PIXEL_ID to WORKSHOP_PIXEL_RENDERER,WORKSHOP_MOON_ID to WORKSHOP_MOON_RENDERER)
private fun workshopFileLimits(abi:Int,id:String):Map<String,Int>{
    val basic=mapOf("stage.json" to WORKSHOP_STAGE_LIMIT)
    return if(abi==1||id in WORKSHOP_DATA_RENDERERS)basic else {
        demand(abi==2&&id==WORKSHOP_SWEET_ID,"renderer_id")
        basic+mapOf(WORKSHOP_FONT_NAME to WORKSHOP_FONT_LIMIT,WORKSHOP_FONT_LICENSE_NAME to WORKSHOP_FONT_LICENSE_LIMIT)
    }
}
private fun workshopZipLimit(abi:Int,id:String)=if(abi==1||id in WORKSHOP_DATA_RENDERERS)WORKSHOP_ZIP_LIMIT else WORKSHOP_V2_ZIP_LIMIT
internal const val WORKSHOP_FONT_NAME="font.woff2"
internal const val WORKSHOP_SWEET_FONT_SHA256="325bce3f530ffcccdfe672b5a9aede2cd9554b67a0867b93d5bf99278f96f3b4"
internal const val WORKSHOP_FONT_LICENSE_NAME="font-LICENSE.txt"
internal const val WORKSHOP_SWEET_LICENSE_SHA256="89f66f87f055b4aed8cac1777f15ad990bef22d3bb721318705ebc5b10809bc8"
internal const val WORKSHOP_MANIFEST_LIMIT=32*1024
internal const val WORKSHOP_STAGE_LIMIT=2048
internal const val WORKSHOP_PREVIEW_LIMIT=24*1024
internal const val WORKSHOP_PREVIEW_WIDTH=320
internal const val WORKSHOP_PREVIEW_HEIGHT=200
internal val WORKSHOP_ID=Regex("ext:[a-z][a-z0-9]*(?:[.][a-z][a-z0-9-]*){1,5}")
internal val WORKSHOP_HASH=Regex("[a-f0-9]{64}")
internal fun JSONObject.keysSet()=keys().asSequence().toSet()
internal fun JSONObject.exact(required:Set<String>,optional:Set<String> = emptySet()) {
    demand(keysSet().containsAll(required)&&keysSet().all{it in required||it in optional})
}
internal fun JSONObject.text(key:String,max:Int=256):String {
    val s=get(key) as? String?:throw WorkshopException("schema")
    demand(s.length in 1..max && s.none{it.code<32||it.code==127},"schema")
    return s
}
internal fun JSONObject.integer(key:String):Int {
    val n=get(key)
    demand(n is Int || n is Long)
    val v=(n as Number).toLong();demand(v in 1..Int.MAX_VALUE.toLong());return v.toInt()
}
internal fun JSONObject.longInt(key:String):Long {
    val n=get(key); demand(n is Int || n is Long)
    val v=(n as Number).toLong();demand(v>=0);return v
}
internal fun JSONObject.number(key:String):Double {
    val n=get(key) as? Number?:throw WorkshopException("schema")
    val v=n.toDouble();demand(v.isFinite()&&v in -10000.0..10000.0);return v
}
internal fun JSONObject.strings(key:String,allowed:Set<String>,min:Int=1,max:Int=allowed.size):Set<String> {
    val a=getJSONArray(key);demand(a.length() in min..max)
    val values=linkedSetOf<String>()
    for(i in 0 until a.length()){val v=a.get(i) as? String?:throw WorkshopException("schema");demand(v in allowed&&values.add(v))}
    return values
}
internal fun copyJson(x:JSONObject)=JSONObject(x.toString())
internal fun sameJson(a:Any?,b:Any?):Boolean = when {
    a is JSONObject && b is JSONObject -> a.keysSet()==b.keysSet()&&a.keysSet().all{sameJson(a.get(it),b.get(it))}
    a is JSONArray && b is JSONArray -> a.length()==b.length()&&(0 until a.length()).all{sameJson(a.get(it),b.get(it))}
    a is Number && b is Number -> a.toDouble()==b.toDouble()
    else->a==b
}

internal data class WorkshopManifest(val json:JSONObject,val id:String,val version:Int,val access:String,val targets:Set<String>,val compatible:Boolean,val abi:Int=1)
internal class WorkshopPreview(val mime:String,val width:Int,val height:Int,val hash:String,val base64:String){
    fun asJson()=JSONObject().put("mime",mime).put("width",width).put("height",height).put("sha256",hash).put("base64",base64)
}
internal data class WorkshopEntry(val manifest:WorkshopManifest,val url:String,val size:Int,val hash:String,val preview:WorkshopPreview?=null) {
    val id get()=manifest.id
    val version get()=manifest.version
}
internal data class WorkshopCatalog(val envelope:ByteArray,val payloadHash:String,val sequence:Long,val expiresAt:Long,val issuedAt:Long,val entries:List<WorkshopEntry>,val revoked:Set<Pair<String,Int>>) {
    fun fresh(now:Long)=now>=issuedAt-300000 && now<expiresAt
}
internal data class WorkshopPack(val manifest:WorkshopManifest,val stage:JSONObject,val font:ByteArray?=null,val fontHash:String?=null)
internal interface WorkshopBase64 {fun encode(bytes:ByteArray):String;fun decode(value:String):ByteArray}

/** No executable formats or runtime URLs; product download origin and trust root are injected by reviewed host configuration. */
internal class WorkshopPolicy(
    private val hostVersion:Int, private val channel:String,
    publicKeySpki:String, private val b64:WorkshopBase64, private val approvedUrl:(String)->Boolean,
    private val supportedTargets:Set<String> = setOf("front"),
    private val privateV4Catalogue:Boolean=false,
    private val stableV4Catalogue:Boolean=false
) {
    private val key:ECPublicKey=(KeyFactory.getInstance("EC").generatePublic(X509EncodedKeySpec(b64.decode(publicKeySpki))) as? ECPublicKey?:throw WorkshopException("trust"))
        .also { val parameters=AlgorithmParameters.getInstance("EC");parameters.init(ECGenParameterSpec("secp256r1"));val p=parameters.getParameterSpec(ECParameterSpec::class.java)
            demand(it.params.curve==p.curve&&it.params.generator==p.generator&&it.params.order==p.order&&it.params.cofactor==p.cofactor,"trust") }
    fun manifest(root:JSONObject):WorkshopManifest {
        root.exact(setOf("schemaVersion","id","versionCode","versionName","hostApi","minAppVersionCode","entryType","entryPath","targets","backends","access","name","description","author","sourceUrl","license","sourceCommit","reviewed","files","settings","visual","quality","changelog"),setOf("maxAppVersionCode"))
        val abi=root.integer("schemaVersion")
        demand(abi in setOf(1,2)&&root.text("entryType")=="declarative-v$abi"&&root.text("entryPath")=="stage.json"&&root.get("reviewed")==true)
        val id=root.text("id",96);demand(WORKSHOP_ID.matches(id))
        if(abi==1)demand(id!=WORKSHOP_SWEET_ID&&id !in WORKSHOP_DATA_RENDERERS,"renderer_id")
        if(abi==2)demand((id==WORKSHOP_SWEET_ID&&root.text("license")=="MIT")||(id in setOf(WORKSHOP_SCENE_ID,WORKSHOP_PIXEL_ID)&&root.text("license")=="AGPL-3.0")||(id==WORKSHOP_MOON_ID&&root.text("license")=="AGPL-3.0-only")||((id in WORKSHOP_SECOND_BATCH_RENDERERS||id in WorkshopThirdBatch.renderers)&&root.text("license")=="AGPL-3.0"),"renderer_id")
        val ver=root.integer("versionCode");root.text("versionName",48)
        val host=root.integer("hostApi");val min=root.integer("minAppVersionCode");val max=if(root.has("maxAppVersionCode"))root.integer("maxAppVersionCode")else Int.MAX_VALUE
        demand(max>=min)
        val targets=root.strings("targets",setOf("front","rear"))
        root.strings("backends",setOf("web"))
        val access=root.text("access",8);demand(access in setOf("free","pro"))
        if(id in WorkshopThirdBatch.renderers)demand(abi==2&&host==2&&ver==1&&min>=WorkshopThirdBatch.minHost(id)&&access=="pro"&&targets==setOf("front","rear"),"third_batch_policy")
        if(id in WORKSHOP_SECOND_BATCH_RENDERERS)demand(abi==2&&host==2&&access=="pro"&&((ver==1&&min>=601)||(ver==2&&min>=602))&&targets==setOf("front","rear"),"preview_policy")
        root.text("name",64);root.text("description",300);root.text("author",100);root.text("license",100);root.text("sourceCommit",128);root.text("changelog",1500)
        val source=try{URI(root.text("sourceUrl",512))}catch(_:Exception){throw WorkshopException("schema")}
        demand(source.scheme=="https"&&source.host!=null&&source.userInfo==null&&source.fragment==null)
        val files=root.getJSONArray("files")
        val fileLimits=workshopFileLimits(abi,id)
        demand(files.length()==fileLimits.size)
        val fileNames=HashSet<String>()
        for(i in 0 until files.length()){
            val file=files.getJSONObject(i);file.exact(setOf("path","sha256","size"));val name=file.text("path")
            demand(fileNames.add(name)&&name in fileLimits&&WORKSHOP_HASH.matches(file.text("sha256"))&&file.integer("size")<=fileLimits.getValue(name))
        }
        demand(fileNames==fileLimits.keys)
        if(abi==2&&id==WORKSHOP_SWEET_ID){
            val entries=(0 until files.length()).map{files.getJSONObject(it)}
            demand(entries.single{it.text("path")==WORKSHOP_FONT_NAME}.text("sha256")==WORKSHOP_SWEET_FONT_SHA256,"font_not_reviewed")
            demand(entries.single{it.text("path")==WORKSHOP_FONT_LICENSE_NAME}.text("sha256")==WORKSHOP_SWEET_LICENSE_SHA256,"font_license")
        }
        val settings=root.getJSONArray("settings");demand(settings.length() in 0..(if(abi==1)8 else WORKSHOP_ABI2_SETTINGS_LIMIT))
        if(abi==2)when(id){
            WORKSHOP_SWEET_ID->validateSweetSettings(settings)
            WORKSHOP_PIXEL_ID->validatePixelSettings(settings)
            WORKSHOP_SCENE_ID->validateSceneSettings(settings)
            WORKSHOP_MOON_ID->validateMoonSettings(settings)
            in WORKSHOP_SECOND_BATCH_RENDERERS->validateSecondBatchSettings(id,ver,settings)
            in WorkshopThirdBatch.renderers->WorkshopThirdBatch.validate(id,ver,settings)
            else->throw WorkshopException("renderer_id")
        }
        val ids=HashSet<String>()
        if(abi==1)for(i in 0 until settings.length()){
            val setting=settings.getJSONObject(i)
            val sid=setting.text("id",32)
            demand(Regex("[a-z][a-zA-Z0-9]{0,31}").matches(sid)&&ids.add(sid))
            when(setting.text("type")){
                "bool"->{setting.exact(setOf("id","type","default"));demand(sid in setOf("audioReactive","showLyrics")&&setting.get("default")is Boolean)}
                "number"->{setting.exact(setOf("id","type","default","min","max","step"));demand(sid=="scale")
                    val low=setting.number("min");val high=setting.number("max");val step=setting.number("step");val default=setting.number("default")
                    demand(low>=0.5&&high<=2.0&&low<high&&step in 0.01..1.0&&default in low..high)
                    demand(stepAligned(default,low,step)&&stepAligned(high,low,step))}
                "enum"->{setting.exact(setOf("id","type","default","values"));demand(sid=="shape");val values=setting.strings("values",setOf("circle","square","diamond"));demand(setting.text("default") in values)}
                else->throw WorkshopException("schema")
            }
        }
        root.getJSONObject("visual").also{it.exact(setOf("styles","audioReactive"));it.strings("styles",setOf("calm","lyrical","dynamic","romantic","dreamy","rhythmic","minimal","atmospheric"),0,8);demand(it.get("audioReactive") is Boolean)}
        root.strings("quality",setOf("low","normal"))
        return WorkshopManifest(copyJson(root),id,ver,access,targets,host==abi&&hostVersion in min..max&&targets.any{it in supportedTargets},abi)
    }
    fun entry(root:JSONObject):WorkshopEntry {
        root.exact(setOf("manifest","downloadUrl","size","sha256"),setOf("preview"))
        val url=root.text("downloadUrl",768);demand(approvedUrl(url),"url")
        val m=manifest(root.getJSONObject("manifest"))
        val size=root.integer("size");demand(size in 1..workshopZipLimit(m.abi,m.id),"zip_size")
        val hash=root.text("sha256");demand(WORKSHOP_HASH.matches(hash))
        if(channel=="stable"&&WorkshopThirdBatch.isFourth(m.id)) {
            val path=runCatching{java.net.URI(url).rawPath.replace("ext%3A","ext:").replace("ext%3a","ext:")}.getOrNull()
            demand(stableV4Catalogue&&hostVersion>=627&&m.access=="pro"&&m.version==1&&
                path=="/api/stage-workshop/stable-v4/packages/${m.id}/1"&&
                FixedBuiltinReviewed.pinFor(m.id,m.version)?.sha==hash,"fourth_stable_pin")
        }
        val preview=if(root.has("preview")){
            demand((m.abi==2&&(m.id==WORKSHOP_SWEET_ID||m.id in WORKSHOP_DATA_RENDERERS))||(m.abi==1&&m.access=="pro"&&m.json.integer("minAppVersionCode")>=608),"preview_target")
            val p=root.getJSONObject("preview");p.exact(setOf("mime","width","height","sha256","base64"))
            val mime=p.text("mime",16);val width=p.integer("width");val height=p.integer("height");val digest=p.text("sha256",64)
            demand(mime=="image/webp"&&width==WORKSHOP_PREVIEW_WIDTH&&height==WORKSHOP_PREVIEW_HEIGHT&&WORKSHOP_HASH.matches(digest),"preview_format")
            val encoded=p.text("base64",4*((WORKSHOP_PREVIEW_LIMIT+2)/3));demand(encoded.length%4==0&&encoded.matches(Regex("[A-Za-z0-9+/]+={0,2}")),"preview_base64")
            val bytes=try{b64.decode(encoded)}catch(_:Exception){throw WorkshopException("preview_base64")}
            demand(bytes.size<=WORKSHOP_PREVIEW_LIMIT&&b64.encode(bytes)==encoded,"preview_base64")
            demand(bytes.sha256()==digest,"preview_integrity");validateWorkshopPreviewWebP(bytes)
            WorkshopPreview(mime,width,height,digest,encoded)
        }else null
        return WorkshopEntry(m,url,size,hash,preview)
    }
    fun catalog(envelope:ByteArray, now:Long, requireFresh:Boolean=true):WorkshopCatalog {
        try{
            val limit=if(privateV4Catalogue||stableV4Catalogue)WORKSHOP_V4_CATALOG_LIMIT else WORKSHOP_CATALOG_LIMIT
            val root=StrictWorkshopJson.objectOf(envelope,limit)
            root.exact(setOf("payload","signature"))
            val payload=b64.decode(root.text("payload",limit));val signature=b64.decode(root.text("signature",256))
            demand(signature.size in 8..72,"signature")
            demand(Signature.getInstance("SHA256withECDSA").run{initVerify(key);update(payload);verify(signature)},"signature")
            val c=StrictWorkshopJson.objectOf(payload,if(privateV4Catalogue||stableV4Catalogue)512*1024 else 256*1024)
            c.exact(setOf("schemaVersion","sequence","issuedAt","expiresAt","channel","entries","revoked"))
            demand(c.integer("schemaVersion")==1&&c.text("channel")==channel,"channel")
            val seq=c.longInt("sequence");val issued=c.longInt("issuedAt");val expires=c.longInt("expiresAt")
            demand(seq>0&&issued>0&&expires>issued&&expires-issued<=86400000,"catalog_clock")
            if(stableV4Catalogue)demand(channel=="stable"&&hostVersion>=627&&seq>=5_000_000_000L,"catalog_namespace")
            if(requireFresh)demand(issued<=now+300000&&expires>now,"catalog_expired")
            val entries=c.getJSONArray("entries");demand(entries.length()<=64)
            val result=ArrayList<WorkshopEntry>()
            val ids=HashSet<String>()
            for(i in 0 until entries.length()){val e=entry(entries.getJSONObject(i));demand(ids.add(e.id),"catalog_duplicate");result.add(e)}
            val revoked=c.getJSONArray("revoked");demand(revoked.length()<=512)
            val rev=HashSet<Pair<String,Int>>()
            for(i in 0 until revoked.length()){val r=revoked.getJSONObject(i);r.exact(setOf("id","versionCode"));val id=r.text("id",96);demand(WORKSHOP_ID.matches(id));demand(rev.add(id to r.integer("versionCode")))}
            return WorkshopCatalog(envelope.clone(),payload.sha256(),seq,expires,issued,result,rev)
        }catch(e:WorkshopException){throw e}catch(_:Exception){throw WorkshopException("catalog_invalid")}
    }
    fun unpack(entry:WorkshopEntry, bytes:ByteArray, allowIncompatibleStored:Boolean=false):WorkshopPack {
        demand(entry.manifest.compatible||allowIncompatibleStored,"host_incompatible")
        demand(bytes.size==entry.size&&bytes.sha256()==entry.hash,"package_integrity")
        val files=WorkshopZip.read(bytes,entry.manifest.abi,entry.id)
        val actual=StrictWorkshopJson.objectOf(files.getValue("manifest.json"),WORKSHOP_MANIFEST_LIMIT)
        val manifest=manifest(actual)
        demand(sameJson(actual,entry.manifest.json),"manifest_mismatch")
        val expected=actual.getJSONArray("files")
        for(i in 0 until expected.length()){
            val file=expected.getJSONObject(i);val data=files.getValue(file.text("path"))
            demand(data.size==file.integer("size")&&data.sha256()==file.text("sha256"),"file_integrity")
        }
        val stage=StrictWorkshopJson.objectOf(files.getValue("stage.json"),WORKSHOP_STAGE_LIMIT)
        if(manifest.abi==1){
            if(stage.opt("renderer")=="lyrics-scene-v1"){
                demand(manifest.access=="pro"&&manifest.json.integer("minAppVersionCode")>=608&&manifest.targets==setOf("front","rear"),"scene_contract")
                validateDeclarativeWorkshopScene(stage)
                return WorkshopPack(manifest,stage)
            }
            stage.exact(setOf("renderer","color","accentColor","backgroundColor","shape"))
            demand(stage.text("renderer")=="lyrics-geometry-v1")
            for(k in listOf("color","accentColor","backgroundColor"))demand(Regex("#[a-fA-F0-9]{6}").matches(stage.text(k)))
            demand(stage.text("shape") in setOf("circle","square","diamond"))
            return WorkshopPack(manifest,stage)
        }
        if(manifest.id in WORKSHOP_DATA_RENDERERS){
            stage.exact(setOf("renderer"))
            demand(stage.text("renderer")==WORKSHOP_DATA_RENDERERS.getValue(manifest.id),"renderer")
            return WorkshopPack(manifest,stage)
        }
        stage.exact(setOf("renderer","font"))
        demand(stage.text("renderer")==WORKSHOP_SWEET_RENDERER&&stage.text("font")==WORKSHOP_FONT_NAME,"renderer")
        val font=files.getValue(WORKSHOP_FONT_NAME)
        validateWorkshopWoff2(font)
        demand(font.sha256()==WORKSHOP_SWEET_FONT_SHA256,"font_not_reviewed")
        val license=try{files.getValue(WORKSHOP_FONT_LICENSE_NAME).strictUtf8()}catch(_:Exception){throw WorkshopException("font_license")}
        demand(license.contains("SIL OPEN FONT LICENSE Version 1.1")&&license.contains("PREAMBLE")&&license.contains("PERMISSION & CONDITIONS")&&license.contains("DISCLAIMER"),"font_license")
        return WorkshopPack(manifest,stage,font,font.sha256())
    }
    companion object {
        private fun validateSweetSettings(settings:JSONArray){
            val numbers=mapOf("heartCount" to listOf(6.0,12.0,1.0,8.0),"density" to listOf(0.3,2.5,0.1,1.2),"textScale" to listOf(0.7,1.6,0.05,1.0),"bounce" to listOf(0.0,1.0,0.05,0.75))
            val enums=setOf("stageLight","decor","nextLine")
            demand(settings.length()==numbers.size+enums.size)
            val ids=HashSet<String>()
            for(i in 0 until settings.length()){
                val x=settings.getJSONObject(i);val id=x.text("id");demand(ids.add(id))
                if(id in numbers){
                    x.exact(setOf("id","type","min","max","step","default"));demand(x.text("type")=="number")
                    demand(listOf(x.number("min"),x.number("max"),x.number("step"),x.number("default"))==numbers.getValue(id))
                }else{
                    demand(id in enums);x.exact(setOf("id","type","values","default"));demand(x.text("type")=="enum"&&x.strings("values",setOf("on","off")).size==2&&x.text("default")=="on")
                }
            }
        }
        // Finite reviewed parameter schema, not a generic user-declared executable interface.
        private fun verifyFixedSettings(settings:JSONArray,numbers:Map<String,List<Double>>,bools:Map<String,Boolean>,enums:Map<String,Pair<Set<String>,String>>,colors:Map<String,String> = emptyMap()){
            demand(settings.length()==numbers.size+bools.size+enums.size+colors.size)
            val ids=HashSet<String>()
            for(i in 0 until settings.length()){
                val s=settings.getJSONObject(i);val id=s.text("id",32);demand(ids.add(id))
                when(id){
                    in numbers->{s.exact(setOf("id","type","min","max","step","default"));demand(s.text("type")=="number"&&listOf(s.number("min"),s.number("max"),s.number("step"),s.number("default"))==numbers.getValue(id))}
                    in bools->{s.exact(setOf("id","type","default"));demand(s.text("type")=="bool"&&s.get("default")==bools.getValue(id))}
                    in enums->{val e=enums.getValue(id);s.exact(setOf("id","type","values","default"));demand(s.text("type")=="enum"&&s.strings("values",e.first)==e.first&&s.text("default")==e.second)}
                    in colors->{s.exact(setOf("id","type","default"));demand(s.text("type")=="color"&&s.text("default")==colors.getValue(id)&&WORKSHOP_COLOR.matches(s.text("default")))}
                    else->throw WorkshopException("schema")
                }
            }
        }
        private fun validateSecondBatchSettings(id:String,version:Int,settings:JSONArray){
            if(version==2){
                when(id){
                "ext:tingyu.hz52" -> verifyFixedSettings(settings, mapOf("reach" to listOf(0.4,2.0,0.05,1.0),"beatSensitivity" to listOf(0.4,2.5,0.05,1.0),"sensitivity" to listOf(0.2,3.0,0.05,1.0),"opacity" to listOf(0.1,1.0,0.05,0.8),"fontScale" to listOf(0.6,1.6,0.05,1.0)), mapOf("transparentBackground" to false), emptyMap())
                "ext:tingyu.iron-time" -> verifyFixedSettings(settings, mapOf("lyricScale" to listOf(70.0,140.0,5.0,100.0),"glow" to listOf(0.0,2.0,0.01,2.0),"peak" to listOf(0.0,1.0,0.01,1.0),"cool" to listOf(0.5,2.0,0.01,0.7),"density" to listOf(0.0,3.0,0.01,2.1),"gravity" to listOf(200.0,1000.0,10.0,200.0),"speed" to listOf(0.5,1.8,0.01,0.5),"life" to listOf(0.5,2.0,0.01,2.0),"shake" to listOf(0.0,1.0,0.01,1.0),"shock" to listOf(0.0,1.5,0.01,1.5),"rhythm" to listOf(0.0,1.0,0.01,1.0),"asym" to listOf(0.0,1.0,0.01,1.0),"vig" to listOf(0.0,1.0,0.01,0.6),"bloomStrength" to listOf(0.0,1.5,0.01,0.75),"vlift" to listOf(-10.0,20.0,1.0,8.0),"fscale" to listOf(0.6,1.6,0.05,1.0),"fjitter" to listOf(0.0,0.5,0.01,0.22)), mapOf("transparentBackground" to false,"bloom" to true,"ambient" to true,"firstToss" to true,"reduce" to false,"flashLimit" to false), mapOf("palette" to (setOf("standard","whitehot","quench") to "standard")))
                "ext:tingyu.word-tide" -> verifyFixedSettings(settings, mapOf("lyricsLead" to listOf(0.0,1.0,0.05,0.2),"tempo" to listOf(0.0,1.0,0.05,0.5),"texture" to listOf(0.0,1.0,0.05,0.5),"emphasis" to listOf(0.0,1.0,0.05,0.75),"camera" to listOf(0.0,3.0,0.1,1.6),"bounce" to listOf(0.0,0.6,0.05,0.35),"perspective" to listOf(0.1,1.5,0.05,1.0),"lutAmount" to listOf(0.0,1.0,0.05,0.5),"cometSize" to listOf(0.4,3.0,0.05,1.0),"grainRate" to listOf(1.0,24.0,1.0,6.0),"defocus" to listOf(0.0,1.0,0.01,0.05),"drift" to listOf(0.0,3.0,0.1,1.0),"glowSaturation" to listOf(0.0,2.0,0.05,0.2)), mapOf("transparentBackground" to false,"cinema" to false,"comets" to true), mapOf("layout" to (setOf("rich","simple") to "rich"),"grade" to (setOf("none","neutral","cinema","retro","vivid") to "neutral"),"cinemaAspect" to (setOf("none","academy","imax","flat","scope") to "scope"),"cinemaStyle" to (setOf("none","detached","linger","classic","pure") to "none")))
                "ext:tingyu.vinyl" -> verifyFixedSettings(settings, mapOf("discSize" to listOf(30.0,100.0,1.0,62.0),"spinSeconds" to listOf(6.0,60.0,1.0,20.0),"labelRatio" to listOf(50.0,85.0,1.0,60.0),"textScale" to listOf(60.0,180.0,5.0,125.0)), mapOf("transparentBackground" to false,"showSpindle" to false,"showArm" to true,"sheen" to true,"showNext" to true), mapOf("discSide" to (setOf("left","right") to "right"),"textAlign" to (setOf("left","center") to "left"),"halo" to (setOf("off","cover","theme") to "cover")))
                    else -> throw WorkshopException("renderer_id")
                }
                return
            }
            demand(version==1,"preview_policy")
            val numbers=mutableMapOf("lyricScale" to listOf(70.0,140.0,5.0,100.0))
            val enums=mutableMapOf<String,Pair<Set<String>,String>>()
            val accent=when(id){
                "ext:tingyu.hz52"->{numbers["intensity"]=listOf(0.0,150.0,5.0,100.0);numbers["rings"]=listOf(1.0,8.0,1.0,4.0);numbers["reach"]=listOf(0.4,2.0,0.05,1.0);numbers["beatSensitivity"]=listOf(0.4,2.5,0.05,1.0);numbers["sensitivity"]=listOf(0.2,3.0,0.05,1.0);numbers["opacity"]=listOf(0.1,1.0,0.05,0.8);numbers["fontScale"]=listOf(0.6,1.6,0.05,1.0);"#7894AE"}
                "ext:tingyu.iron-time"->{numbers["intensity"]=listOf(0.0,150.0,5.0,100.0);numbers["sparkDensity"]=listOf(0.0,100.0,5.0,70.0);"#E67B47"}
                "ext:tingyu.word-tide"->{numbers["intensity"]=listOf(0.0,150.0,5.0,100.0);enums["layout"]=setOf("auto","editorial","kinetic") to "auto";"#CBBEF3"}
                "ext:tingyu.vinyl"->{numbers["discScale"]=listOf(65.0,120.0,5.0,100.0);numbers["speed"]=listOf(20.0,60.0,5.0,35.0);"#C69B69"}
                else->throw WorkshopException("renderer_id")
            }
            verifyFixedSettings(settings,numbers,mapOf("transparentBackground" to false),enums,mapOf("accentColor" to accent))
        }
        private fun validatePixelSettings(settings:JSONArray){
            val numbers=mapOf(
                "scenes" to listOf(0.0,63.0,1.0,0.0),"acts" to listOf(0.0,7.0,1.0,0.0),"speed" to listOf(0.0,200.0,5.0,100.0),"motion" to listOf(0.0,150.0,5.0,100.0),
                "fox" to listOf(0.0,1.0,1.0,1.0),"size" to listOf(65.0,140.0,5.0,100.0),"translation" to listOf(0.0,1.0,1.0,1.0),"sparks" to listOf(0.0,180.0,5.0,100.0),
                "scan" to listOf(0.0,60.0,5.0,0.0),"contrast" to listOf(0.0,75.0,5.0,15.0),"interval" to listOf(10.0,60.0,1.0,24.0),"magic" to listOf(0.0,1.0,1.0,1.0),
                "detail" to listOf(0.0,2.0,1.0,1.0),"camera" to listOf(0.0,3.0,1.0,0.0),"depth" to listOf(0.0,150.0,5.0,100.0))
            verifyFixedSettings(settings,numbers,mapOf("transparentBackground" to false),emptyMap())
        }
        private fun validateSceneSettings(settings:JSONArray){
            val numbers=mapOf("scrollSpeed" to listOf(0.0,200.0,5.0,100.0),"lyricScale" to listOf(75.0,130.0,5.0,100.0))
            val bools=mapOf("transparentBackground" to false,"countdown" to true,"showImpression" to true,"showMarks" to true,"showFolio" to true,"showDecor" to true,"showGrain" to true,"showLight" to true)
            val enums=mapOf("sceneSet" to (setOf("auto","note","strands","clip","cycle") to "auto"),"transitions" to (setOf("auto","wipe","pull","blinds","glitch","off") to "auto"),"intensity" to (setOf("calm","normal","chaotic") to "normal"))
            verifyFixedSettings(settings,numbers,bools,enums,mapOf("accentColor" to "#c7362f"))
        }
        private fun validateMoonSettings(settings:JSONArray){
            // Exact audited 1.4.0 schema: 47 numeric controls, 21 enum choices, one boolean.
            val numbers=mapOf(
                "zoom" to listOf(72.0, 140.0, 2.0, 100.0),
                "tilt" to listOf(-14.0, 14.0, 1.0, 0.0),
                "descent" to listOf(0.0, 140.0, 5.0, 60.0),
                "roll" to listOf(-8.0, 8.0, 0.5, 0.0),
                "eccentricity" to listOf(0.0, 100.0, 5.0, 0.0),
                "sweep" to listOf(0.0, 150.0, 5.0, 45.0),
                "sway" to listOf(0.0, 100.0, 5.0, 0.0),
                "bank" to listOf(0.0, 100.0, 5.0, 0.0),
                "breath" to listOf(0.0, 100.0, 5.0, 0.0),
                "fontSize" to listOf(65.0, 135.0, 5.0, 100.0),
                "letterGap" to listOf(0.0, 200.0, 5.0, 100.0),
                "inset" to listOf(30.0, 170.0, 5.0, 100.0),
                "arc" to listOf(65.0, 125.0, 5.0, 100.0),
                "slide" to listOf(0.0, 150.0, 5.0, 100.0),
                "entrance" to listOf(100.0, 1500.0, 20.0, 780.0),
                "exit" to listOf(100.0, 1500.0, 20.0, 840.0),
                "highlight" to listOf(0.0, 150.0, 5.0, 80.0),
                "contrast" to listOf(0.0, 100.0, 5.0, 90.0),
                "spin" to listOf(-10.0, 10.0, 0.5, 4.0),
                "rise" to listOf(0.0, 100.0, 5.0, 65.0),
                "width" to listOf(65.0, 140.0, 5.0, 100.0),
                "base" to listOf(10.0, 100.0, 2.0, 52.0),
                "strength" to listOf(0.0, 160.0, 5.0, 95.0),
                "speed" to listOf(0.0, 200.0, 5.0, 100.0),
                "breadth" to listOf(25.0, 180.0, 5.0, 95.0),
                "spacing" to listOf(55.0, 180.0, 5.0, 105.0),
                "line" to listOf(40.0, 160.0, 5.0, 90.0),
                "threads" to listOf(0.0, 130.0, 5.0, 70.0),
                "runners" to listOf(0.0, 100.0, 5.0, 75.0),
                "runnerSpeed" to listOf(0.0, 180.0, 5.0, 85.0),
                "moonSize" to listOf(35.0, 150.0, 5.0, 75.0),
                "moonPhase" to listOf(0.0, 360.0, 5.0, 125.0),
                "lunarSpeed" to listOf(0.0, 200.0, 5.0, 80.0),
                "orbitRadius" to listOf(0.0, 140.0, 5.0, 100.0),
                "moonOrbit" to listOf(0.0, 170.0, 5.0, 45.0),
                "moonHalo" to listOf(0.0, 150.0, 5.0, 75.0),
                "smallSize" to listOf(45.0, 160.0, 5.0, 100.0),
                "smallSpeed" to listOf(0.0, 180.0, 5.0, 90.0),
                "stars" to listOf(0.0, 100.0, 5.0, 75.0),
                "dust" to listOf(0.0, 100.0, 5.0, 55.0),
                "bloom" to listOf(0.0, 150.0, 5.0, 80.0),
                "sky" to listOf(10.0, 150.0, 5.0, 100.0),
                "echo" to listOf(0.0, 150.0, 5.0, 80.0),
                "astrolabe" to listOf(0.0, 150.0, 5.0, 75.0),
                "aurora" to listOf(0.0, 150.0, 5.0, 65.0),
                "sparks" to listOf(0.0, 150.0, 5.0, 75.0),
                "bass" to listOf(0.0, 150.0, 5.0, 65.0))
            val enums=mapOf(
                "quality" to (setOf("0", "1", "2") to "1"),
                "camera" to (setOf("0", "1", "2") to "0"),
                "travelDirection" to (setOf("0", "1") to "0"),
                "intro" to (setOf("0", "1") to "0"),
                "showLyrics" to (setOf("0", "1") to "1"),
                "arcSide" to (setOf("0", "1", "2") to "0"),
                "font" to (setOf("0", "1", "2") to "1"),
                "lyricColor" to (setOf("0", "1", "2", "3") to "0"),
                "lyricWave" to (setOf("0", "1") to "1"),
                "waveDirection" to (setOf("0", "1") to "0"),
                "rail" to (setOf("0", "1") to "1"),
                "mainMoon" to (setOf("0", "1") to "1"),
                "satellites" to (setOf("0", "1") to "1"),
                "smallMoons" to (setOf("0", "1") to "1"),
                "followCover" to (setOf("0", "1") to "1"),
                "palette" to (setOf("0", "1", "2", "3") to "0"),
                "decor" to (setOf("0", "1") to "1"),
                "constellation" to (setOf("0", "1") to "1"),
                "ocean" to (setOf("0", "1") to "1"),
                "showEcho" to (setOf("0", "1") to "1"),
                "showAstrolabe" to (setOf("0", "1") to "1"))
            verifyFixedSettings(settings,numbers,mapOf("transparentBackground" to false),enums)
        }
        fun stepAligned(v:Double,lo:Double,step:Double):Boolean {val n=(v-lo)/step;return kotlin.math.abs(n-kotlin.math.round(n))<1e-6}
        fun parameters(manifest:WorkshopManifest,input:JSONObject):JSONObject {
            val out=JSONObject()
            val schema=manifest.json.getJSONArray("settings")
            for(i in 0 until schema.length()){
                val s=schema.getJSONObject(i);val id=s.text("id");val v=input.opt(id)?:s.get("default")
                val ok=when(s.text("type")){
                    "bool"->v is Boolean
                    "color"->manifest.abi==2&&v is String&&WORKSHOP_COLOR.matches(v)
                    "enum"->v is String && (0 until s.getJSONArray("values").length()).any{v==s.getJSONArray("values").get(it)}
                    "number"->v is Number&&v.toDouble().isFinite()&&v.toDouble() in s.number("min")..(if(manifest.id in WorkshopThirdBatch.renderers)s.getDouble("max")else s.number("max"))&&stepAligned(v.toDouble(),s.number("min"),s.number("step"))
                    else->false
                }
                out.put(id,if(ok)v else s.get("default"))
            }
            return out
        }
    }
}

/** Strict ZIP with only two fixed entries; no extraction or filesystem paths at all. Validate central directory,
 * local headers and descriptor sizes before bounded inflation. Reject links, directories, non-regular Unix type. */
internal object WorkshopZip {
    private data class Rec(val name:String,val flags:Int,val method:Int,val crc:Long,val compressed:Int,val size:Int,val offset:Int)
    fun read(bytes:ByteArray,abi:Int=1,id:String=WORKSHOP_SWEET_ID):Map<String,ByteArray>{
        try {
            demand(abi in 1..2,"zip_invalid")
            val limits=mapOf("manifest.json" to WORKSHOP_MANIFEST_LIMIT)+workshopFileLimits(abi,id)
            demand(bytes.size in 80..workshopZipLimit(abi,id),"zip_size")
            val b=ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
            fun u16(i:Int)=b.getShort(i).toInt() and 65535
            fun u32(i:Int)=b.getInt(i).toLong() and 0xffffffffL
            fun size(i:Int):Int{val v=u32(i);demand(v<=bytes.size,"zip_bounds");return v.toInt()}
            val e=bytes.size-22
            demand(u32(e)==0x06054b50L&&u16(e+4)==0&&u16(e+6)==0&&u16(e+8)==limits.size&&u16(e+10)==limits.size&&u16(e+20)==0,"zip_directory")
            val cSize=size(e+12);val cOffset=size(e+16)
            demand(cOffset+cSize==e,"zip_directory")
            val names=HashSet<String>();val records=ArrayList<Rec>();var p=cOffset
            repeat(limits.size){
                demand(p+46<=e&&u32(p)==0x02014b50L,"zip_directory")
                val creator=u16(p+4) ushr 8;val flags=u16(p+8);val method=u16(p+10)
                demand(flags and (8 or 2048).inv()==0&&method in setOf(0,8),"zip_method")
                val crc=u32(p+16);val compressed=size(p+20);val expanded=u32(p+24)
                val nl=u16(p+28);val xl=u16(p+30);val cl=u16(p+32)
                demand(p+46+nl+xl+cl<=e&&xl==0&&cl==0&&u16(p+34)==0,"zip_metadata")
                val name=bytes.copyOfRange(p+46,p+46+nl).strictUtf8()
                demand(name in limits&&names.add(name),"zip_path")
                val limit=limits.getValue(name)
                demand(expanded in 1..limit.toLong()&&compressed>0&&expanded<=compressed.toLong()*100+1024,"zip_ratio")
                val attr=u32(p+38)
                demand(attr and 0x10L==0L,"zip_type")
                if(creator==3){val type=(attr ushr 16).toInt() and 0xf000;demand(type==0||type==0x8000,"zip_type")}
                records.add(Rec(name,flags,method,crc,compressed,expanded.toInt(),size(p+42)));p+=46+nl
            }
            demand(p==e&&names==limits.keys&&records.sumOf{it.size.toLong()}<=limits.values.sumOf{it.toLong()},"zip_directory")
            var cursor=0
            for(r in records.sortedBy{it.offset}){
                val o=r.offset;demand(o==cursor&&o+30<=cOffset&&u32(o)==0x04034b50L,"zip_local")
                demand(u16(o+6)==r.flags&&u16(o+8)==r.method,"zip_local")
                val n=u16(o+26);val x=u16(o+28)
                demand(x==0&&o+30+n<=cOffset,"zip_metadata")
                demand(bytes.copyOfRange(o+30,o+30+n).strictUtf8()==r.name,"zip_path")
                val start=o+30+n;val end=start+r.compressed
                demand(end<=cOffset,"zip_bounds")
                cursor=end
                if(r.flags and 8 !=0){
                    demand(end+12<=cOffset,"zip_descriptor")
                    if(u32(cursor)==0x08074b50L)cursor+=4
                    demand(cursor+12<=cOffset&&u32(cursor)==r.crc&&u32(cursor+4)==r.compressed.toLong()&&u32(cursor+8)==r.size.toLong(),"zip_descriptor")
                    cursor+=12
                }else demand(u32(o+14)==r.crc&&u32(o+18)==r.compressed.toLong()&&u32(o+22)==r.size.toLong(),"zip_local")
            }
            demand(cursor==cOffset,"zip_padding")
            val out=LinkedHashMap<String,ByteArray>()
            ZipInputStream(ByteArrayInputStream(bytes)).use{zip->
                while(true){
                    val z=zip.nextEntry?:break
                    demand(!z.isDirectory&&z.name in names&&!out.containsKey(z.name),"zip_path")
                    val rec=records.first{it.name==z.name};val v=zip.bounded(rec.size)
                    demand(v.size==rec.size,"zip_size");zip.closeEntry();out[z.name]=v
                }
            }
            demand(out.keys==names,"zip_entries");return out
        }catch(e:WorkshopException){throw e}catch(_:Exception){throw WorkshopException("zip_invalid")}
    }
}

/** Bounded fixed renderer font format only. Never hand arbitrary bytes or arbitrary paths to a font consumer.
 * WOFF2's sandboxed WebView FontFace parser validates Brotli/table content before use; native checks container budgets and
 * exact per-file signed digest first. Metadata/private blocks are disallowed, as are transformed or duplicate tables. */
internal fun validateWorkshopWoff2(data:ByteArray){
    try{
        demand(data.size in 48..WORKSHOP_FONT_LIMIT,"font_size")
        val b=ByteBuffer.wrap(data).order(ByteOrder.BIG_ENDIAN)
        fun u16(i:Int)=b.getShort(i).toInt() and 65535
        fun u32(i:Int)=b.getInt(i).toLong() and 0xffffffffL
        demand(u32(0)==0x774f4632L&&u32(4)==0x4f54544fL&&u32(8)==data.size.toLong(),"font_format")
        val tables=u16(12)
        demand(tables==10&&u16(14)==0&&u32(16) in 1..(16L*1024*1024),"font_bounds")
        val compressed=u32(20)
        demand(compressed>0&&compressed<data.size-48,"font_bounds")
        demand((28..44 step 4).all{u32(it)==0L},"font_metadata")
        var pos=48
        fun base128():Long {
            var n=0L
            repeat(5){i->
                demand(pos<data.size,"font_bounds");val x=data[pos++].toInt() and 255
                demand(!(i==0&&x==128)&&n<=0x01ffffff,"font_bounds")
                n=(n shl 7) or (x and 127).toLong()
                if(x and 128==0)return n
            }
            throw WorkshopException("font_bounds")
        }
        val tags=HashSet<Int>();var sum=12L+16L*tables
        repeat(tables){
            demand(pos<data.size,"font_bounds")
            val flags=data[pos++].toInt() and 255;val tag=flags and 63
            // The reviewed OTTO/CFF font uses known tags only, no transformed glyf/loca.
            demand(tag in setOf(13,27,6,0,1,2,3,4,5,7)&&flags ushr 6==0&&tags.add(tag),"font_table")
            val size=base128()
            demand(size in 1..(16L*1024*1024),"font_bounds")
            sum+=(size+3L) and 3L.inv()
            demand(sum<=16L*1024*1024,"font_bounds")
        }
        demand(sum==u32(16)&&pos+compressed<=data.size&&data.size-pos-compressed in 0..3,"font_bounds")
        demand((pos+compressed).toInt().let{start->(start until data.size).all{data[it]==0.toByte()}},"font_bounds")
    }catch(e:WorkshopException){throw e}catch(_:Exception){throw WorkshopException("font_invalid")}
}

/** Bounded static WebP envelope validation. No animation, metadata, external references or arbitrary image types.
 * Decode header dimensions for both container and actual codec; the UI decoder may safely decline a malformed frame. */
internal fun validateWorkshopPreviewWebP(bytes:ByteArray){
    demand(bytes.size in 25..WORKSHOP_PREVIEW_LIMIT,"preview_size")
    fun u8(i:Int)=bytes[i].toInt() and 255
    fun u16(i:Int)=u8(i) or (u8(i+1) shl 8)
    fun u24(i:Int)=u16(i) or (u8(i+2) shl 16)
    fun u32(i:Int)=u24(i).toLong() or (u8(i+3).toLong() shl 24)
    fun tag(i:Int)=String(bytes,i,4,Charsets.US_ASCII)
    try{
        demand(tag(0)=="RIFF"&&u32(4)==bytes.size.toLong()-8&&tag(8)=="WEBP","preview_format")
        var cursor=12;var extended=false;var containerAlpha=false;var alphaChunk=false;var seenFrame=false;var frameAlpha=false
        while(cursor<bytes.size){
            demand(!seenFrame&&cursor+8<=bytes.size,"preview_chunks")
            val kind=tag(cursor);val size=u32(cursor+4);val p=cursor+8
            demand(size in 1..(bytes.size-p).toLong(),"preview_chunks")
            val n=size.toInt();val end=p+n;val padded=end+(n and 1)
            demand(padded<=bytes.size&&(n and 1==0||u8(end)==0),"preview_chunks")
            when(kind){
                "VP8X"->{
                    demand(cursor==12&&n==10,"preview_chunks");val flags=u8(p)
                    demand(flags and 0x10.inv()==0&&u24(p+1)==0,"preview_format")
                    demand(u24(p+4)+1==WORKSHOP_PREVIEW_WIDTH&&u24(p+7)+1==WORKSHOP_PREVIEW_HEIGHT,"preview_dimensions")
                    extended=true;containerAlpha=flags and 0x10!=0
                }
                "ALPH"->{
                    demand(extended&&containerAlpha&&!alphaChunk&&n>=2,"preview_chunks")
                    val h=u8(p);demand(h and 0xc0==0&&(h and 3)<=1&&((h shr 4) and 3)<=1,"preview_format")
                    alphaChunk=true
                }
                "VP8 "->{
                    demand(n>=10&&u8(p) and 1==0&&u8(p+3)==0x9d&&u8(p+4)==0x01&&u8(p+5)==0x2a,"preview_format")
                    demand(u16(p+6)==WORKSHOP_PREVIEW_WIDTH&&u16(p+8)==WORKSHOP_PREVIEW_HEIGHT,"preview_dimensions")
                    frameAlpha=alphaChunk;seenFrame=true
                }
                "VP8L"->{
                    demand(!alphaChunk&&n>=5&&u8(p)==0x2f,"preview_format")
                    val bits=u32(p+1)
                    demand(bits shr 29==0L,"preview_format")
                    val w=((bits and 0x3fff)+1).toInt();val h=(((bits shr 14) and 0x3fff)+1).toInt()
                    demand(w==WORKSHOP_PREVIEW_WIDTH&&h==WORKSHOP_PREVIEW_HEIGHT,"preview_dimensions")
                    frameAlpha=(bits shr 28) and 1==1L;seenFrame=true
                }
                else->throw WorkshopException("preview_chunks")
            }
            cursor=padded
        }
        demand(cursor==bytes.size&&seenFrame&&(!extended||containerAlpha==frameAlpha),"preview_chunks")
    }catch(e:WorkshopException){throw e}catch(_:Exception){throw WorkshopException("preview_format")}
}
