package io.github.huleixin.tingyu.workshop

import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.net.URI
import java.util.concurrent.TimeUnit

/** Credentials never leave this transport except the exact registered HTTPS origin. No persistent grant. */
internal data class WorkshopBetaIdentity(val credentialFingerprint:String,val expiresAtMs:Long)
internal data class WorkshopSourceBinding(val releaseId:String,val apkSha256:String,val versionCode:Long,val certSha256:String,val apkSize:Long)
internal class WorkshopBetaProof(val manifestRawJson:String,val revision:Long,val expiresAtMs:Long,val source:WorkshopSourceBinding?=null)
/** Source-only durable credential, never a package grant. Never log/stringify this type. */
internal class WorkshopSourceReceipt(val releaseId:String,val apkSha256:String,val sourceSha256:String,val size:Long,val versionCode:Long,val token:String,val expiresAt:Long)
/** Finite protected theme ABI; immutable manifest and route must agree exactly. */
internal object ProtectedThemeVersionPolicy {
    fun minimum(version:String):Long?=when(version){"1.2.26"->588L;"1.2.27"->590L;"1.2.28"->595L;"1.2.29"->601L;"1.2.30"->602L;"1.2.31"->603L;"1.2.32"->608L;"1.2.33"->610L;"1.2.34"->612L;"1.2.35"->613L;"1.2.36"->614L;"1.2.37"->615L;"1.2.38"->616L;"1.2.39"->618L;else->null}
    fun accepts(version:String,buildId:String,min:Long,proofVersion:Long):Boolean = minimum(version)==min&&proofVersion>=min&&buildId.matches(Regex("tingyu-theme-"+Regex.escape(version)+"-[0-9a-f]{12}-maml"))&&(version!="1.2.29"||buildId=="tingyu-theme-1.2.29-8ca66410523f-maml")&&(version!="1.2.30"||buildId=="tingyu-theme-1.2.30-9dc57dfc6881-maml")&&(version!="1.2.31"||buildId=="tingyu-theme-1.2.31-f696ae8cb83f-maml")&&(version!="1.2.32"||io.github.huleixin.tingyu.ThemeWorkshopProjection.exactTheme132Build(buildId))&&(version!="1.2.33"||io.github.huleixin.tingyu.ThemeWorkshopProjection.exactTheme133Build(buildId))&&(version!="1.2.34"||io.github.huleixin.tingyu.ThemeWorkshopProjection.exactTheme134Build(buildId))&&(version!="1.2.35"||io.github.huleixin.tingyu.ThemeWorkshopProjection.exactTheme135Build(buildId))&&(version!="1.2.36"||io.github.huleixin.tingyu.ThemeWorkshopProjection.exactTheme136Build(buildId))&&(version!="1.2.37"||io.github.huleixin.tingyu.ThemeWorkshopProjection.exactTheme137Build(buildId))&&(version!="1.2.38"||io.github.huleixin.tingyu.ThemeWorkshopProjection.exactTheme138Build(buildId))&&(version!="1.2.39"||io.github.huleixin.tingyu.ThemeWorkshopProjection.exactTheme139Build(buildId))
}
internal class WorkshopGrantToken(val value:String,val expiresAtMs:Long)
internal class WorkshopGrantSession(
    private val identity:()->WorkshopBetaIdentity?, private val fetchProof:()->WorkshopBetaProof,
    private val exchange:(WorkshopBetaProof,()->Boolean)->WorkshopGrantToken,
    private val minRevision:()->Long, private val clock:()->Long=System::currentTimeMillis,
    private val elapsed:()->Long={System.nanoTime()/1_000_000L},
) {
    private data class Cached(val identity:WorkshopBetaIdentity,val token:WorkshopGrantToken,val revision:Long,val observedAt:Long,val validForMs:Long,val source:WorkshopSourceBinding?)
    private var cached:Cached?=null
    private var highestProofRevision=0L
    private fun revisionFloor()=maxOf(minRevision(),highestProofRevision)
    @Synchronized fun grant(canceled:()->Boolean,requiredProof:WorkshopBetaProof?=null):String {
        demand(!canceled(),"canceled")
        try {
            val before=identity()?:throw WorkshopException("beta_authorization_required")
            val now=clock();val mono=elapsed()
            fun valid(id:WorkshopBetaIdentity,t:Long)=id.expiresAtMs==0L||id.expiresAtMs>t
            demand(valid(before,now),"beta_authorization_required")
            cached?.let{c->
                if(c.identity==before&&(requiredProof==null||(c.source==requiredProof.source&&c.revision>=requiredProof.revision))&&c.revision>=revisionFloor()&&c.token.expiresAtMs>now+5000&&mono>=c.observedAt&&mono-c.observedAt<c.validForMs-5000)return c.token.value
            }
            cached=null
            val proof=requiredProof?:fetchProof();demand(!canceled(),"canceled")
            demand(proof.revision>=revisionFloor()&&proof.expiresAtMs>clock(),"beta_policy_invalid")
            demand(identity()==before,"beta_authorization_required")
            highestProofRevision=maxOf(highestProofRevision,proof.revision)
            val token=exchange(proof,canceled);demand(!canceled(),"canceled")
            val obtained=clock();val elapsedNow=elapsed()
            demand(identity()==before&&valid(before,obtained)&&proof.revision>=revisionFloor(),"beta_authorization_required")
            val tokenPayload=token.value.substringBefore('.')
            demand(token.value.length<=2048&&token.value.matches(Regex("[A-Za-z0-9+/]{1,1984}={0,2}\\.[a-f0-9]{64}"))&&tokenPayload.length%4==0&&token.expiresAtMs>obtained&&token.expiresAtMs-obtained<=120000,"beta_grant_invalid")
            val expiry=minOf(token.expiresAtMs,proof.expiresAtMs,before.expiresAtMs.takeIf{it>0}?:Long.MAX_VALUE)
            demand(expiry>obtained,"beta_grant_invalid")
            val effective=WorkshopGrantToken(token.value,expiry)
            cached=Cached(before,effective,proof.revision,elapsedNow,expiry-obtained,proof.source)
            return effective.value
        } catch(e:Exception){cached=null;throw e}
    }
    @Synchronized fun invalidate(token:String?=null){if(token==null||cached?.token?.value==token)cached=null}
}

/** Exact official transport: only allow catalog, authorize, and ID/version-specific package paths. */
internal class WorkshopHttpsTransport(
    private val permittedHost:String,
    private val identity:()->WorkshopBetaIdentity?, private val fetchProof:()->WorkshopBetaProof,
    private val minRevision:()->Long, private val clock:()->Long=System::currentTimeMillis,
    private val client:OkHttpClient=OkHttpClient.Builder().followRedirects(false).followSslRedirects(false)
        .connectTimeout(10,TimeUnit.SECONDS).readTimeout(12,TimeUnit.SECONDS).callTimeout(25,TimeUnit.SECONDS).build(),
    private val receiptB64:WorkshopBase64?=null
):WorkshopTransport {
    private val prefix="/api/stage-workshop/private_beta/"
    // Only v4 package calls relay two bounded authoritative PoP checks. Keep the old route budgets unchanged.
    private val v4Client by lazy { client.newBuilder().readTimeout(22,TimeUnit.SECONDS).callTimeout(35,TimeUnit.SECONDS).build() }
    private val origin="https://$permittedHost"
    private val catalogUrl=origin+prefix+"catalog"
    private val authorizeUrl=origin+prefix+"authorize"
    private val grantSession=WorkshopGrantSession(identity,fetchProof,::authorize,minRevision,clock)
    private data class NetworkTrace(val endpoint:String,val http:Int?,val elapsedMs:Long,val code:String?)
    @Volatile private var lastTrace:NetworkTrace?=null
    override fun catalogAccessBlockReason():String?=if(identity()==null)"beta_authorization_required" else null
    override fun packageAccessBlockReason(entry:WorkshopEntry):String?=if(entry.manifest.access=="pro")"download_authorization_unavailable" else null
    override fun networkTrace():JSONObject?=lastTrace?.let{JSONObject().put("host",permittedHost).put("phase",it.endpoint).put("httpStatus",it.http?:JSONObject.NULL).put("elapsedMs",it.elapsedMs).put("errorCode",it.code?:JSONObject.NULL)}
    private fun networkCode(e:Exception):String?=when(e){
        is java.net.UnknownHostException->"network_dns"
        is javax.net.ssl.SSLException->"network_tls"
        is java.net.SocketTimeoutException->"network_timeout"
        is java.net.ConnectException->"network_connect"
        is java.io.InterruptedIOException->"network_timeout"
        is java.io.IOException->"network_io"
        else->null
    }
    init{demand(!client.followRedirects&&!client.followSslRedirects,"redirects");demand(permittedHost.matches(Regex("[a-z0-9](?:[a-z0-9.-]{0,250}[a-z0-9])?"))&&permittedHost.contains('.')&&!permittedHost.endsWith(".localhost")&&!permittedHost.split('.').all{it.all(Char::isDigit)},"trust")}
    private fun safePath(url:String):String?=try{
        val u=URI(url);val p=u.rawPath
        if(u.scheme=="https"&&u.host==permittedHost&&(u.port==-1||u.port==443)&&u.userInfo==null&&u.query==null&&u.fragment==null&&
            p.startsWith(prefix)&&p==u.normalize().rawPath&&p.none{it=='\\'}&&!p.lowercase().contains("%2f")&&!p.lowercase().contains("%5c")&&!p.lowercase().contains("%2e"))p else null
    }catch(_:Exception){null}
    private fun packageParts(url:String):Pair<String,Int>? {
        val p=safePath(url)?:return null
        val path=p.removePrefix(prefix);val segments=path.split('/')
        if(segments.size!=3||segments[0]!="packages")return null
        val id=segments[1].replace("ext%3A","ext:").replace("ext%3a","ext:")
        val version=segments[2].takeIf{it.matches(Regex("[1-9][0-9]{0,9}"))}?.toIntOrNull()?:return null
        return if(WORKSHOP_ID.matches(id))id to version else null
    }
    fun approvedUrl(url:String):Boolean=packageParts(url)!=null
    fun invalidateGrant()=grantSession.invalidate()
    /** Called only with a host-verified proof for the exact APK downloaded/installed. Source receipts never serve packages. */
    fun claimInstalledSource(verified:WorkshopBetaProof,canceled:()->Boolean):WorkshopSourceReceipt {
        val source=verified.source?:throw WorkshopException("source_manifest_invalid")
        demand(source.releaseId.length in 1..128&&source.releaseId.none{it.code<33||it.code==127}&&WORKSHOP_HASH.matches(source.apkSha256)&&source.versionCode>0,"source_manifest_invalid")
        val token=grantSession.grant(canceled,verified)
        val url=(origin+prefix+"source").toHttpUrl().newBuilder().addQueryParameter("releaseId",source.releaseId).addQueryParameter("apkSha256",source.apkSha256).build()
        val req=Request.Builder().url(url).head().header("Authorization","Bearer $token").header("Accept-Encoding","identity").build()
        try{
            demand(!canceled(),"canceled")
            return client.newCall(req).execute().use{r->
                demand(!canceled(),"canceled")
                val failure=when(r.code){401,403->"beta_access_denied";404->"source_not_published";else->"source_http_${r.code}"}
                demand(r.code==200,failure)
                demand(r.header("Content-Encoding")?.lowercase().let{it==null||it=="identity"},"encoding")
                val length=r.header("Content-Length")?.toLongOrNull()?:throw WorkshopException("source_metadata")
                val sourceHash=r.header("X-Source-SHA256")?:throw WorkshopException("source_metadata")
                val apkHash=r.header("X-Apk-SHA256")?:throw WorkshopException("source_metadata")
                val receipt=r.header("X-Beta-Source-Receipt")?:throw WorkshopException("source_metadata")
                demand(length in 22L..83886080L&&WORKSHOP_HASH.matches(sourceHash)&&apkHash==source.apkSha256,"source_metadata")
                parseSourceReceipt(receipt,source,sourceHash,length)
            }
        }catch(e:Exception){if(e is WorkshopException&&e.code=="beta_access_denied")grantSession.invalidate(token);throw e}
    }
    private fun parseSourceReceipt(receipt:String,source:WorkshopSourceBinding,hash:String,length:Long):WorkshopSourceReceipt {
        demand(receipt.length<=2048&&receipt.matches(Regex("[A-Za-z0-9+/]{1,1984}={0,2}\\.[a-f0-9]{64}")),"source_receipt")
        val encoded=receipt.substringBefore('.')
        val codec=receiptB64?:throw WorkshopException("source_receipt")
        val bytes=try{codec.decode(encoded)}catch(_:Exception){throw WorkshopException("source_receipt")}
        demand(bytes.size<=1024&&codec.encode(bytes)==encoded,"source_receipt")
        val root=StrictWorkshopJson.objectOf(bytes,1024)
        root.exact(setOf("kind","releaseId","apkSha256","sourceSha256","exp"))
        demand(root.text("kind")=="workshop_source_receipt_v1"&&root.text("releaseId",128)==source.releaseId&&root.text("apkSha256")==source.apkSha256&&root.text("sourceSha256")==hash,"source_receipt")
        val now=clock();val expires=root.longInt("exp")
        demand(expires>now&&expires-now<=3L*365*24*60*60*1000,"source_receipt")
        return WorkshopSourceReceipt(source.releaseId,source.apkSha256,hash,length,source.versionCode,receipt,expires)
    }
    fun themeCatalog(proof:WorkshopBetaProof,pin:String):JSONObject {
        val expected=proof.source?:throw WorkshopException("theme_manifest_invalid")
        fun readCatalog(token:String):ByteArray {
            val request=Request.Builder().url(origin+prefix+"theme/catalog").header("Authorization","Bearer $token").header("Accept-Encoding","identity").build()
            return read(request,16384,null,{false},{})
        }
        val token=grantSession.grant({false},proof)
        val raw=try{readCatalog(token)}catch(e:WorkshopException){
            if(e.code!="beta_access_denied")throw e
            grantSession.invalidate(token)
            val renewed=grantSession.grant({false},proof)
            try{readCatalog(renewed)}catch(retry:WorkshopException){
                if(retry.code=="beta_access_denied")grantSession.invalidate(renewed)
                throw retry
            }
        }
        val codec=receiptB64?:throw WorkshopException("theme_signature")
        val wrapper=StrictWorkshopJson.objectOf(raw,16384);wrapper.exact(setOf("payload","signature"))
        val payload=codec.decode(wrapper.text("payload",14336));val signature=codec.decode(wrapper.text("signature",256))
        val key=java.security.KeyFactory.getInstance("EC").generatePublic(java.security.spec.X509EncodedKeySpec(codec.decode(pin)))
        demand(signature.size in 8..72&&java.security.Signature.getInstance("SHA256withECDSA").run{initVerify(key);update(payload);verify(signature)},"theme_signature")
        val m=StrictWorkshopJson.objectOf(payload,10240);m.exact(setOf("schemaVersion","channel","releaseId","apkSha256","themeVersion","themeBuildId","protocolVersion","minVersionCode","fileSize","sha256","downloadUrl","changelog","sourceSize","sourceSha256"))
        val version=m.text("themeVersion");val minimum=m.longInt("minVersionCode")
        demand(m.longInt("schemaVersion")==1L&&m.text("channel")=="private_beta"&&m.text("releaseId",96)==expected.releaseId&&m.text("apkSha256")==expected.apkSha256&&ProtectedThemeVersionPolicy.accepts(version,m.text("themeBuildId",100),minimum,expected.versionCode)&&m.longInt("protocolVersion")==2L&&m.longInt("fileSize") in 1024L..41943040L&&m.longInt("sourceSize") in 22L..83886080L&&WORKSHOP_HASH.matches(m.text("sha256"))&&WORKSHOP_HASH.matches(m.text("sourceSha256"))&&m.text("downloadUrl",256)==origin+prefix+"theme/package/"+version,"theme_manifest_invalid")
        m.text("changelog",1000)
        return m
    }
    fun downloadTheme(proof:WorkshopBetaProof,pin:String,expectedMeta:JSONObject,temp:java.io.File,progress:(Int)->Unit):io.github.huleixin.tingyu.update.BetaSourceReceipt {
        val m=themeCatalog(proof,pin);val expected=proof.source?:throw WorkshopException("theme_manifest_invalid")
        for(k in m.keys()) demand(m.get(k)==expectedMeta.opt(k),"theme_manifest_changed")
        val token=grantSession.grant({false},proof);val length=m.longInt("fileSize");val sha=m.text("sha256")
        val request=Request.Builder().url(m.text("downloadUrl",256)).header("Authorization","Bearer $token").header("Accept-Encoding","identity").build()
        val digest=java.security.MessageDigest.getInstance("SHA-256");var total=0L
        client.newBuilder().callTimeout(180,TimeUnit.SECONDS).readTimeout(30,TimeUnit.SECONDS).build().newCall(request).execute().use{r->
            demand(r.code==200&&r.header("X-Theme-SHA256")==sha&&r.header("Content-Encoding").let{it==null||it=="identity"},"theme_download")
            val body=r.body?:throw WorkshopException("theme_download");demand(body.contentLength()==length,"theme_download_size")
            body.byteStream().use{input->java.io.FileOutputStream(temp).use{out->val buffer=ByteArray(32768);while(true){val n=input.read(buffer);if(n<0)break;total+=n;demand(total<=length,"theme_download_size");out.write(buffer,0,n);digest.update(buffer,0,n);progress((total*100/length).toInt())};out.fd.sync()}}
        }
        demand(total==length&&digest.digest().joinToString(""){"%02x".format(it.toInt() and 255)}==sha,"theme_integrity")
        java.util.zip.ZipFile(temp).use{z->demand(z.getEntry("manifest.xml")!=null&&z.getEntry("theme-resource.json")!=null,"theme_integrity")}
        val freshToken=grantSession.grant({false},proof)
        val url=(origin+prefix+"theme/source").toHttpUrl().newBuilder().addQueryParameter("releaseId",expected.releaseId).addQueryParameter("apkSha256",expected.apkSha256).addQueryParameter("themeSha256",sha).build()
        return client.newCall(Request.Builder().url(url).head().header("Authorization","Bearer $freshToken").header("Accept-Encoding","identity").build()).execute().use{r->
            demand(r.code==200&&r.header("X-Theme-SHA256")==sha&&r.header("X-Apk-SHA256")==expected.apkSha256&&r.header("X-Source-SHA256")==m.text("sourceSha256")&&r.header("Content-Length")?.toLongOrNull()==m.longInt("sourceSize"),"theme_source_metadata")
            val receipt=io.github.huleixin.tingyu.update.BetaSourceReceipt.parse(r.header("X-Beta-Theme-Source-Receipt"),expected.releaseId,expected.apkSha256,m.longInt("sourceSize"),expected.versionCode,sha)?:throw WorkshopException("theme_source_receipt")
            demand(receipt.sourceSha==m.text("sourceSha256")&&receipt.expiry>clock()&&receipt.expiry-clock()<=3L*365*24*60*60*1000,"theme_source_receipt")
            receipt
        }
    }
    private fun authorize(proof:WorkshopBetaProof,canceled:()->Boolean):WorkshopGrantToken {
        demand(!canceled(),"canceled")
        // Host proof is already verified using the original update trust path, never from Web/JS or user input.
        val manifest=StrictWorkshopJson.objectOf(proof.manifestRawJson.toByteArray(Charsets.UTF_8),256*1024)
        val body=JSONObject().put("manifest",manifest).toString().toRequestBody("application/json; charset=utf-8".toMediaType())
        val req=Request.Builder().url(authorizeUrl).post(body).header("Accept-Encoding","identity").build()
        val bytes=read(req,8192,null,canceled,{})
        val root=StrictWorkshopJson.objectOf(bytes,8192)
        root.exact(setOf("token","expiresAt"))
        return WorkshopGrantToken(root.text("token",2048),root.longInt("expiresAt"))
    }
    private fun read(request:Request,limit:Int,exact:Int?,canceled:()->Boolean,progress:(Int)->Unit):ByteArray {
        demand(!canceled(),"canceled")
        val started=System.nanoTime();var status:Int?=null
        val phase=when {request.url.encodedPath.endsWith("/authorize")->"authorize";request.url.encodedPath.endsWith("/theme/catalog")->"theme-catalog";request.url.encodedPath.endsWith("/catalog")->"catalog";else->"package"}
        fun trace(code:String?){lastTrace=NetworkTrace(phase,status,((System.nanoTime()-started)/1_000_000L).coerceAtLeast(0L),code)}
        return try{(if(request.url.encodedPath.startsWith(prefix+"v4/packages/"))v4Client else client).newCall(request).execute().use{r->
            status=r.code
            val error=if(r.code in setOf(401,403)&&request.url.encodedPath.contains("/v4/packages/")){
                val result=runCatching{JSONObject(r.peekBody(1024).string()).optString("error")}.getOrDefault("")
                if(result=="pro_grant_required")"pro_required" else "beta_access_denied"
            }else if(r.code==401||r.code==403)"beta_access_denied" else "http_${r.code}"
            demand(r.code==200,error)
            demand(r.header("Content-Encoding")?.lowercase().let{it==null||it=="identity"},"encoding")
            val body=r.body?:throw WorkshopException("empty_response"); val length=body.contentLength()
            demand(length<0||length<=limit,"oversize");if(exact!=null)demand(length<0||length==exact.toLong(),"download_size")
            val bytes=java.io.ByteArrayOutputStream();val buf=ByteArray(8192);val stream=body.byteStream()
            while(true){demand(!canceled(),"canceled");val n=stream.read(buf);if(n<0)break;demand(n>0&&bytes.size()+n<=limit,"oversize");bytes.write(buf,0,n);progress(bytes.size())}
            demand(!canceled(),"canceled");if(exact!=null)demand(bytes.size()==exact,"download_size")
            bytes.toByteArray().also{trace(null)}
        }}catch(e:Exception){
            val code=if(canceled())"canceled" else (e as? WorkshopException)?.code?:networkCode(e)?:"network_io"
            trace(code);throw WorkshopException(code)
        }
    }
    private fun availableRead(url:String,limit:Int,exact:Int?,canceled:()->Boolean,progress:(Int)->Unit):ByteArray{
        val token=grantSession.grant(canceled)
        val req=Request.Builder().url(url).header("Authorization","Bearer $token").header("Accept-Encoding","identity").build()
        return try{ read(req,limit,exact,canceled,progress) }catch(e:Exception){
            if(e is WorkshopException&&e.code=="beta_access_denied")grantSession.invalidate(token)
            throw e
        }
    }
    // Exact private-beta v4 namespace. Old protected catalogue routes and public
    // stable v3 transports remain unchanged.
    private fun v4PackageParts(url:String):Pair<String,Int>? {
        val path=safePath(url)?.removePrefix(prefix)?:return null
        val segments=path.split('/')
        if(segments.size!=4||segments[0]!="v4"||segments[1]!="packages"||segments[3]!="1")return null
        val id=segments[2].replace("ext%3A","ext:").replace("ext%3a","ext:")
        return if(WORKSHOP_ID.matches(id)&&WorkshopThirdBatch.isFourth(id))id to 1 else null
    }
    fun approvedV4Url(url:String):Boolean=v4PackageParts(url)!=null
    fun getV4Catalog(canceled:()->Boolean)=availableRead(origin+prefix+"v4/catalog",WORKSHOP_V4_CATALOG_LIMIT,null,canceled,{})
    fun getV4Package(context:android.content.Context,entry:WorkshopEntry,canceled:()->Boolean,progress:(Int)->Unit):ByteArray {
        demand(v4PackageParts(entry.url)==(entry.id to entry.version)&&entry.manifest.access=="pro","url")
        val store=io.github.huleixin.tingyu.pro.ProAuthStore(context.applicationContext)
        val entitlement=store.loadEntitlement()
        demand(workshopProEntitled(entitlement,clock())&&entitlement.deviceToken.isNotBlank(),"not_entitled")
        val token=grantSession.grant(canceled)
        fun sha(bytes:ByteArray)=java.security.MessageDigest.getInstance("SHA-256").digest(bytes).joinToString(""){"%02x".format(it)}
        val install=store.getOrCreateProInstallId()
        val betaStore=io.github.huleixin.tingyu.update.BetaAuthStore(context.applicationContext)
        val beta=betaStore.loadAuthorization()?.takeIf{it.isCurrentlyValid(clock())}?:throw WorkshopException("beta_authorization_required")
        val betaInstall=betaStore.getOrCreateBetaInstallId()
        val grantHash=sha(token.toByteArray(Charsets.UTF_8))
        // Both independent official PoP contracts sign the same logical scope.
        // Pro's exact raw body includes the Beta proof body so a signed Beta
        // claim cannot be swapped between independently signed Pro requests.
        val betaRaw=JSONObject().put("installId",betaInstall).put("proInstallId",install).put("id",entry.id)
            .put("versionCode",entry.version).put("betaGrantSha256",grantHash).toString()
        val raw=JSONObject().put("installId",install).put("id",entry.id).put("versionCode",entry.version)
            .put("betaGrantSha256",grantHash).put("betaProofBody",betaRaw).toString()
        val ts=clock()
        val nonce=java.util.UUID.randomUUID().toString().replace("-","").take(24)
        val betaNonce=java.util.UUID.randomUUID().toString()
        val canonical="POST|/api/pro/status|$install|$ts|$nonce|"+sha(raw.toByteArray(Charsets.UTF_8))
        val betaCanonical="POST|/api/beta/verify|$betaInstall|$ts|$betaNonce|"+sha(betaRaw.toByteArray(Charsets.UTF_8))
        val req=Request.Builder().url(entry.url).post(raw.toRequestBody("application/json; charset=utf-8".toMediaType()))
            .header("Authorization","Bearer $token").header("X-Pro-Token",entitlement.deviceToken)
            .header("X-Pro-Timestamp",ts.toString()).header("X-Pro-Nonce",nonce)
            .header("X-Pro-Signature",store.signPopPayload(canonical))
            .header("X-Beta-Token",beta.deviceToken).header("X-Beta-Timestamp",ts.toString())
            .header("X-Beta-Nonce",betaNonce).header("X-Beta-Signature",betaStore.signPopPayload(betaCanonical))
            .header("Accept-Encoding","identity").build()
        return try{read(req,entry.size,entry.size,canceled,progress)}catch(e:WorkshopException){
            if(e.code=="beta_access_denied")grantSession.invalidate(token)
            throw e
        }
    }
    override fun getCatalog(canceled:()->Boolean)=availableRead(catalogUrl,WORKSHOP_CATALOG_LIMIT,null,canceled,{})
    override fun getPackage(entry:WorkshopEntry,canceled:()->Boolean,progress:(Int)->Unit):ByteArray {
        demand(packageParts(entry.url)==(entry.id to entry.version),"url")
        // A beta grant is NOT Pro authorization. Until the separate server entitlement proof is verified,
        // refuse all remotely advertised Pro resource downloads, even if the client believes it holds Pro.
        demand(entry.manifest.access=="free","download_authorization_unavailable")
        return availableRead(entry.url,entry.size,entry.size,canceled,progress)
    }
}

internal class WorkshopStableTransport(
    private val context:android.content.Context,
    private val hosts:List<String>,
    private val clock:()->Long=System::currentTimeMillis,
    private val client:OkHttpClient=OkHttpClient.Builder().followRedirects(false).followSslRedirects(false)
        .connectTimeout(10,TimeUnit.SECONDS).readTimeout(15,TimeUnit.SECONDS).callTimeout(30,TimeUnit.SECONDS).build(),
    private val ticketProvider:((String,WorkshopEntry,()->Boolean)->String)?=null,
    private val previewCatalog:Boolean=false,
    private val betaAuthStore:io.github.huleixin.tingyu.update.BetaAuthStore=io.github.huleixin.tingyu.update.BetaAuthStore(context.applicationContext),
    private val previewCatalogueVersion:Int=1,
    private val stableCatalogueV2:Boolean=false,
    private val stableCatalogueV3:Boolean=false,
    private val stableCatalogueV4:Boolean=false,
):WorkshopTransport {
    private val stablePrefix="/api/stage-workshop/stable/"
    private val stableV2Prefix=if(stableCatalogueV4)"/api/stage-workshop/stable-v4/" else if(stableCatalogueV3)"/api/stage-workshop/stable-v3/" else "/api/stage-workshop/stable-v2/"
    private val firstBatch=setOf(WORKSHOP_SWEET_ID,WORKSHOP_SCENE_ID,WORKSHOP_PIXEL_ID,WORKSHOP_MOON_ID)
    private val previewPrefix="/api/stage-workshop/mobile-preview-v1/"
    private val prefix=if(stableCatalogueV2)stableV2Prefix else if(previewCatalog&&previewCatalogueVersion==2)"/api/stage-workshop/mobile-preview-v2/" else if(previewCatalog)previewPrefix else stablePrefix
    private val cnbReleasePrefix="/tingyu-2026/releases/-/releases/download/"
    private data class Trace(val host:String,val phase:String,val http:Int?,val elapsedMs:Long,val code:String?)
    @Volatile private var lastTrace:Trace?=null
    @Volatile private var lastEtag:String?=null

    init {
        demand(!client.followRedirects&&!client.followSslRedirects,"redirects")
        demand(hosts.isNotEmpty()&&hosts.all{h->h.matches(Regex("[a-z0-9](?:[a-z0-9.-]{0,250}[a-z0-9])?"))&&h.contains('.')&&!h.endsWith(".localhost")&&!h.split('.').all{it.all(Char::isDigit)}},"trust")
    }

    override fun networkTrace():JSONObject?=lastTrace?.let{
        JSONObject().put("host",it.host).put("phase",it.phase).put("httpStatus",it.http?:JSONObject.NULL).put("elapsedMs",it.elapsedMs).put("errorCode",it.code?:JSONObject.NULL)
    }

    private fun networkCode(e:Exception):String?=when(e) {
        is java.net.UnknownHostException->"network_dns"
        is javax.net.ssl.SSLException->"network_tls"
        is java.net.SocketTimeoutException->"network_timeout"
        is java.net.ConnectException->"network_connect"
        is java.io.InterruptedIOException->"network_timeout"
        is java.io.IOException->"network_io"
        else->null
    }

    private fun isSafeOriginUrl(raw:String):URI? = try {
        val u=URI(raw);val p=u.rawPath
        if(u.scheme=="https"&&!u.host.isNullOrBlank()&&(u.port==-1||u.port==443)&&u.userInfo==null&&u.query==null&&u.fragment==null&&
            p==u.normalize().rawPath&&p.none{it=='\\'}&&!p.lowercase().contains("%2f")&&!p.lowercase().contains("%5c")&&!p.lowercase().contains("%2e"))u else null
    }catch(_:Exception){null}

    private fun isApprovedWorkerPackageUrl(u:URI):Pair<String,Int>? {
        if(u.host !in hosts)return null
        val pathPrefix=if(u.rawPath.startsWith(stablePrefix))stablePrefix else if(stableCatalogueV2&&u.rawPath.startsWith(stableV2Prefix))stableV2Prefix else if(!stableCatalogueV2&&previewCatalog&&u.rawPath.startsWith(previewPrefix))previewPrefix else return null
        val segments=u.rawPath.removePrefix(pathPrefix).split('/')
        if(segments.size!=3||segments[0]!="packages")return null
        val id=segments[1].replace("ext%3A","ext:").replace("ext%3a","ext:")
        val version=segments[2].takeIf{it.matches(Regex("[1-9][0-9]{0,9}"))}?.toIntOrNull()?:return null
        val routeAllowed=if(stableCatalogueV2)when(pathPrefix){
            stablePrefix->id in firstBatch
            stableV2Prefix->id !in firstBatch&&(id !in WORKSHOP_SECOND_BATCH_RENDERERS||version==2)
            else->false
        }else (pathPrefix==previewPrefix)==(id in WORKSHOP_SECOND_BATCH_RENDERERS)
        // Fourth batch remains strictly private on historical stable routes; the new public
        // stable-v4 route admits only the exact reviewed version. Signed catalogue policy pins bytes.
        val fourthAllowed=!WorkshopThirdBatch.isFourth(id)||(stableCatalogueV4&&pathPrefix==stableV2Prefix&&version==1)
        return if(WORKSHOP_ID.matches(id)&&routeAllowed&&fourthAllowed)id to version else null
    }

    private fun isApprovedCnbPackageUrl(u:URI):Boolean {
        if(u.host!="cnb.cool"||!u.rawPath.startsWith(cnbReleasePrefix))return false
        val rest=u.rawPath.removePrefix(cnbReleasePrefix).split('/')
        return rest.size==2&&Regex("stage-workshop-stable-v[1-9][0-9]{0,9}").matches(rest[0])&&Regex("[A-Za-z0-9._-]{1,96}").matches(rest[1])
    }

    fun approvedUrl(url:String):Boolean {
        val u=isSafeOriginUrl(url)?:return false
        return isApprovedWorkerPackageUrl(u)!=null||isApprovedCnbPackageUrl(u)
    }

    private fun readBytes(req:Request,phase:String,limit:Int,exact:Int?,canceled:()->Boolean,progress:(Int)->Unit):ByteArray {
        val started=System.nanoTime();var http:Int?=null;val host=req.url.host
        fun trace(code:String?){lastTrace=Trace(host,phase,http,(System.nanoTime()-started)/1_000_000L,code)}
        return try {
            demand(!canceled(),"canceled")
            val activeReq=if(phase=="catalog"&&lastEtag!=null)req else req
            val call=client.newCall(activeReq)
            call.execute().use { r->
                http=r.code
                if(r.code in 301..308&&req.url.host=="cnb.cool") {
                    val loc=io.github.huleixin.tingyu.stagepro.StageProPackTransport.approvedCnbAsset(r.header("Location"))?:throw WorkshopException("asset_redirect")
                    r.close()
                    val cdnReq=Request.Builder().url(loc).header("Accept-Encoding","identity").build()
                    return client.newCall(cdnReq).execute().use { cdn->
                        http=cdn.code
                        demand(cdn.code==200,"http_${cdn.code}")
                        demand(cdn.header("Content-Encoding")?.lowercase().let{it==null||it=="identity"},"encoding")
                        val body=cdn.body?:throw WorkshopException("download_empty")
                        val len=body.contentLength();demand(len<=limit,"oversize");if(exact!=null)demand(len<0||len==exact.toLong(),"download_size")
                        val out=java.io.ByteArrayOutputStream();val buf=ByteArray(8192);val stream=body.byteStream()
                        while(true){demand(!canceled(),"canceled");val n=stream.read(buf);if(n<0)break;demand(n>0&&out.size()+n<=limit,"oversize");out.write(buf,0,n);progress(out.size())}
                        demand(!canceled(),"canceled");if(exact!=null)demand(out.size()==exact,"download_size")
                        out.toByteArray().also{trace(null)}
                    }
                }
                val rejected=if(r.code in setOf(401,403)&&req.url.encodedPath.startsWith(previewPrefix)){
                    val message=runCatching{JSONObject(r.peekBody(1024).string()).optString("error")}.getOrDefault("")
                    if(message.startsWith("beta_")||message=="preview_grant_required")"beta_authorization_required" else "pro_required"
                }else if(r.code==401||r.code==403)"pro_required" else "http_${r.code}"
                demand(r.code==200,rejected)
                demand(r.header("Content-Encoding")?.lowercase().let{it==null||it=="identity"},"encoding")
                val body=r.body?:throw WorkshopException("download_empty")
                val len=body.contentLength();demand(len<=limit,"oversize");if(exact!=null)demand(len<0||len==exact.toLong(),"download_size")
                val out=java.io.ByteArrayOutputStream();val buf=ByteArray(8192);val stream=body.byteStream()
                while(true){demand(!canceled(),"canceled");val n=stream.read(buf);if(n<0)break;demand(n>0&&out.size()+n<=limit,"oversize");out.write(buf,0,n);progress(out.size())}
                demand(!canceled(),"canceled");if(exact!=null)demand(out.size()==exact,"download_size")
                out.toByteArray().also{trace(null)}
            }
        } catch(e:Exception) {
            val code=if(canceled())"canceled" else (e as? WorkshopException)?.code?:networkCode(e)?:"network_io"
            trace(code);throw WorkshopException(code)
        }
    }

    override fun packageAccessBlockReason(entry:WorkshopEntry):String?=
        if(ticketProvider==null){
            val ent=io.github.huleixin.tingyu.pro.ProAuthStore(context.applicationContext).loadEntitlement()
            if(ent.deviceToken.isBlank()||!workshopProEntitled(ent,clock()))"not_entitled"
            else if(!stableCatalogueV2&&entry.id in WORKSHOP_SECOND_BATCH_RENDERERS&&
                (!previewCatalog||betaAuthStore.loadAuthorization()?.isCurrentlyValid()!=true))"beta_authorization_required"
            else null
        }else null

    override fun getCatalog(canceled:()->Boolean):ByteArray {
        var lastError:WorkshopException?=null
        for(host in hosts) {
            if(canceled())throw WorkshopException("canceled")
            val req=Request.Builder().url("https://$host${prefix}catalog").header("Accept-Encoding","identity").build()
            try { return readBytes(req,"catalog",if(stableCatalogueV4)WORKSHOP_V4_CATALOG_LIMIT else WORKSHOP_CATALOG_LIMIT,null,canceled){} }
            catch(e:WorkshopException) { lastError=e }
        }
        throw lastError?:WorkshopException("network_io")
    }

    private fun issueProTicket(host:String,entry:WorkshopEntry,pathPrefix:String,canceled:()->Boolean):String {
        ticketProvider?.let{return it(host,entry,canceled)}
        val store=io.github.huleixin.tingyu.pro.ProAuthStore(context.applicationContext)
        val record=store.loadEntitlement()
        demand(record.deviceToken.isNotBlank()&&workshopProEntitled(record,clock()),"not_entitled")
        val installId=store.getOrCreateProInstallId()
        val path="${pathPrefix}pro-ticket"
        val betaStore=if(pathPrefix==previewPrefix)betaAuthStore else null
        val beta=betaStore?.loadAuthorization()
        if(pathPrefix==previewPrefix)demand(beta?.isCurrentlyValid()==true,"beta_authorization_required")
        val betaInstallId=betaStore?.getOrCreateBetaInstallId()
        val body=JSONObject().put("installId",installId).put("id",entry.id).put("versionCode",entry.version)
        if(betaInstallId!=null)body.put("betaInstallId",betaInstallId)
        val bodyText=body.toString()
        val ts=clock()
        val nonce=java.util.UUID.randomUUID().toString().replace("-","").take(24)
        val bodySha=bodyText.toByteArray(Charsets.UTF_8).let{bytes->java.security.MessageDigest.getInstance("SHA-256").digest(bytes).joinToString(""){"%02x".format(it)}}
        val canonical="POST|$path|$installId|$ts|$nonce|$bodySha"
        val sig=store.signPopPayload(canonical)
        val builder=Request.Builder().url("https://$host$path")
            .post(bodyText.toRequestBody("application/json; charset=utf-8".toMediaType()))
            .header("X-Pro-Token",record.deviceToken)
            .header("X-Pro-Timestamp",ts.toString())
            .header("X-Pro-Nonce",nonce)
            .header("X-Pro-Signature",sig)
            .header("Accept-Encoding","identity")
        if(betaStore!=null&&beta!=null&&betaInstallId!=null){
            val betaTs=clock();val betaNonce=java.util.UUID.randomUUID().toString()
            val betaCanonical="POST|$path|$betaInstallId|$betaTs|$betaNonce|$bodySha"
            builder.header("X-Beta-Token",beta.deviceToken).header("X-Beta-Timestamp",betaTs.toString())
                .header("X-Beta-Nonce",betaNonce).header("X-Beta-Signature",betaStore.signPopPayload(betaCanonical))
        }
        val raw=readBytes(builder.build(),"pro-ticket",8192,null,canceled){}
        val json=JSONObject(raw.decodeToString(throwOnInvalidSequence=true))
        val token=json.optString("token","")
        demand(token.isNotBlank(),"pro_required")
        return token
    }

    override fun getPackage(entry:WorkshopEntry,canceled:()->Boolean,progress:(Int)->Unit):ByteArray {
        val u=isSafeOriginUrl(entry.url)?:throw WorkshopException("url")
        val isWorker=isApprovedWorkerPackageUrl(u)!=null
        val isCnb=isApprovedCnbPackageUrl(u)
        demand(isWorker||isCnb,"url")
        if(stableCatalogueV2&&entry.id !in firstBatch)demand(isWorker&&u.rawPath.startsWith(stableV2Prefix),"url")
        else if(entry.id in WORKSHOP_SECOND_BATCH_RENDERERS)demand(previewCatalog&&isWorker&&u.rawPath.startsWith(previewPrefix),"url")
        if(isWorker)demand(isApprovedWorkerPackageUrl(u)==(entry.id to entry.version),"url")

        val proStore=io.github.huleixin.tingyu.pro.ProAuthStore(context.applicationContext)
        if(ticketProvider==null) {
            val ent=proStore.loadEntitlement()
            demand(ent.deviceToken.isNotBlank()&&workshopProEntitled(ent,clock()),"not_entitled")
        }
        var lastError:WorkshopException?=null
        for(host in hosts) {
            if(canceled())throw WorkshopException("canceled")
            try {
                val pathPrefix=when {
                    isWorker&&u.rawPath.startsWith(stableV2Prefix)->stableV2Prefix
                    isWorker&&u.rawPath.startsWith(previewPrefix)->previewPrefix
                    else->stablePrefix
                }
                val token=issueProTicket(host,entry,pathPrefix,canceled)
                val pkgUrl="https://$host${pathPrefix}packages/${java.net.URLEncoder.encode(entry.id,"UTF-8").replace("+","%20")}/${entry.version}"
                val req=Request.Builder().url(pkgUrl).header("Authorization","Bearer $token").header("Accept-Encoding","identity").build()
                return readBytes(req,"package",entry.size,entry.size,canceled,progress)
            }catch(e:WorkshopException) {
                if(e.code in setOf("canceled","not_entitled","pro_required","beta_authorization_required"))throw e
                lastError=e
            }
        }
        throw lastError?:WorkshopException("network_io")
    }
}

