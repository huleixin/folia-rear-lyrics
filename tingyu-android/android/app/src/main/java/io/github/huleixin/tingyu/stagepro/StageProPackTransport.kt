package io.github.huleixin.tingyu.stagepro

import okhttp3.Call
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import java.io.File
import java.io.FileOutputStream
import java.io.InputStream
import java.util.concurrent.TimeUnit

data class StageProNetworkTrace(val phase:String,val host:String,val httpStatus:Int?,val elapsedMs:Long,val errorCode:String?,val priorErrorCode:String?=null)

internal class StageProPackTransport(
    private val base: String,
    private val publicAssetUrl: ((StageProDescriptor) -> String)? = null,
    private val client: OkHttpClient = OkHttpClient.Builder()
        .followRedirects(false).followSslRedirects(false)
        .connectTimeout(12, TimeUnit.SECONDS).readTimeout(20, TimeUnit.SECONDS)
        .callTimeout(90, TimeUnit.SECONDS).build(),
    private val rawMirrorEnabled:Boolean=false,
) {
    init{requirePack(!client.followRedirects&&!client.followSslRedirects,"network_policy")}
    @Volatile var networkTrace:StageProNetworkTrace?=null;private set
    private fun trace(phase:String,host:String,status:Int?,started:Long,error:String?,prior:String?=null){networkTrace=StageProNetworkTrace(phase,host,status,((System.nanoTime()-started)/1_000_000L).coerceAtLeast(0L),error,prior)}
    private fun request(url: String, offset: Long = 0L): Call {
        val request = Request.Builder().url(url).header("Accept-Encoding", "identity")
        if (offset > 0L) request.header("Range", "bytes=$offset-")
        return client.newCall(request.build())
    }

    private fun networkCode(phase:String,e:Exception):String?=when(e){
        is java.net.UnknownHostException->"${phase}_network_dns"
        is javax.net.ssl.SSLException->"${phase}_network_tls"
        is java.net.SocketTimeoutException->"${phase}_network_timeout"
        is java.net.ConnectException->"${phase}_network_connect"
        is java.io.InterruptedIOException->"${phase}_network_timeout"
        is java.io.IOException->"${phase}_network_io"
        else->null
    }
    fun manifest(track: (Call) -> Unit): String {
        val started=System.nanoTime();val host=base.toHttpUrlOrNull()?.host?:"unavailable";var status:Int?=null
        return try{
        val call = request("$base/manifest.json")
        track(call)
        call.execute().use { response ->
            status=response.code
            requirePack(response.code == 200, "manifest_http_${response.code}")
            requirePack(response.header("Content-Encoding")?.lowercase().let { it == null || it == "identity" },"unsupported_encoding")
            val body = response.body ?: throw PackException("empty_response")
            requirePack(body.contentLength() <= MANIFEST_LIMIT, "manifest_oversize")
            body.byteStream().boundedBytes(MANIFEST_LIMIT).decodeToString(throwOnInvalidSequence = true).also{trace("manifest",host,status,started,null)}
        }
        } catch(e:Exception){val code=(e as? PackException)?.code?:networkCode("manifest",e)?:"manifest_invalid";trace("manifest",host,status,started,code);throw PackException(code)}
    }

    fun fetch(pack: StageProDescriptor, partial: File, track: (Call) -> Unit, progress: (Long) -> Unit) {
        try { fetchFrom(pack,partial,track,progress,false,null) }catch(e:PackException){
            // Retry only a real, separately approved exact raw mirror on network/unavailable primary.
            // Never retry permission denial, unsafe redirect, integrity, storage, or cancellation errors.
            val eligible=e.code.startsWith("download_network_")||e.code in setOf("download_http_404","download_http_408","download_http_429","download_incomplete")||e.code.matches(Regex("download_http_5[0-9]{2}"))
            if(!rawMirrorEnabled||publicAssetUrl==null||!eligible||!approvedRawBase(base))throw e
            fetchFrom(pack,partial,track,progress,true,e.code)
        }
    }
    private fun fetchFrom(pack:StageProDescriptor,partial:File,track:(Call)->Unit,progress:(Long)->Unit,rawMirror:Boolean,priorError:String?){
        val started=System.nanoTime();var host=base.toHttpUrlOrNull()?.host?:"unavailable";var status:Int?=null
        try {
        val total = pack.bytes.toLong()
        val offset = partial.length().takeIf { it in 1..total } ?: 0L
        if (offset == total) return
        val startUrl = if(rawMirror)"$base/${pack.filename}" else publicAssetUrl?.invoke(pack) ?: "$base/${pack.filename}"
        host=startUrl.toHttpUrlOrNull()?.host?:"unavailable"
        var call = request(startUrl, offset)
        track(call)
        val first = call.execute();status=first.code
        val landing = if (first.code == 302 && publicAssetUrl != null&&!rawMirror) first.use {
            approvedCnbAsset(it.header("Location")) ?: throw PackException("asset_redirect")
        } else null
        val accepted = if (landing != null) {
            host=landing.host;status=null
            call = request(landing.toString(), offset)
            track(call)
            call.execute()
        } else first
        accepted.use { response ->
            status=response.code
            val end = total - 1
            val append = offset > 0L && response.code == 206 &&
                response.header("Content-Range") == "bytes $offset-$end/$total"
            requirePack(append || response.code == 200, "download_http_${response.code}")
            requirePack(response.header("Content-Encoding")?.lowercase().let { it == null || it == "identity" },
                "unsupported_encoding")
            var written = if (append) offset else 0L
            val body = response.body ?: throw PackException("empty_response")
            requirePack(body.contentLength().let { it < 0 || it == total - written }, "data_integrity")
            val fileOutput=try{FileOutputStream(partial, append)}catch(_:java.io.IOException){throw PackException("storage")}
            fileOutput.use { output ->
                val source = body.byteStream()
                val buffer = ByteArray(8192)
                while (true) {
                    val count = source.read(buffer)
                    if (count < 0) break
                    requirePack(written + count <= total, "data_integrity")
                    try{output.write(buffer, 0, count)}catch(_:java.io.IOException){throw PackException("storage")}
                    written += count
                    progress(written)
                }
                requirePack(written == total, "download_incomplete")
                try{output.fd.sync()}catch(_:java.io.IOException){throw PackException("storage")}
            }
        }
        trace(if(rawMirror)"raw_mirror" else "download",host,status,started,null,priorError)
        } catch(e:Exception){val code=(e as? PackException)?.code?:networkCode("download",e)?:"download_invalid";trace(if(rawMirror)"raw_mirror" else "download",host,status,started,code,priorError);throw PackException(code)}
    }
    companion object {
        private val APPROVED_RAW_PATHS = setOf(
            "/tingyu-2026/releases/-/git/raw/main/stage-pro/stable/v1",
            "/tingyu-2026/releases/-/git/raw/main/stage-pro/private_beta/v1",
        )

        @JvmStatic fun rawBase(channel: String): String =
            if (channel == "private_beta") "${io.github.huleixin.tingyu.update.UpdateTrustAnchors.CNB_RAW_BASE}/stage-pro/private_beta/v1"
            else "${io.github.huleixin.tingyu.update.UpdateTrustAnchors.CNB_RAW_BASE}/stage-pro/stable/v1"

        @JvmStatic fun releaseAssetUrl(channel: String, pack: StageProDescriptor): String =
            if (channel == "private_beta") "https://cnb.cool/tingyu-2026/releases/-/releases/download/stage-pro-private-beta-v${pack.revision}/${pack.filename}"
            else "https://cnb.cool/tingyu-2026/releases/-/releases/download/stage-pro-stable-v${pack.revision}/${pack.filename}"

        internal fun approvedRawBase(base:String):Boolean=base.toHttpUrlOrNull()?.let{
            it.isHttps&&it.host=="cnb.cool"&&it.port==443&&it.username.isEmpty()&&it.password.isEmpty()&&it.query==null&&it.fragment==null&&
                it.encodedPath in APPROVED_RAW_PATHS
        }==true
        fun approvedCnbAsset(location: String?): HttpUrl? =
            location?.toHttpUrlOrNull()?.takeIf {
                it.isHttps && it.host == "asset.cnb.cool" && it.port == 443 &&
                it.username.isEmpty() && it.password.isEmpty() && it.query == null && it.fragment == null &&
                Regex("/assets/t/[a-zA-Z0-9]{8,96}").matches(it.encodedPath)
            }
    }
}

internal fun InputStream.boundedBytes(limit: Int): ByteArray {
    val result = java.io.ByteArrayOutputStream()
    val buffer = ByteArray(8192)
    while (true) {
        val read = read(buffer)
        if (read < 0) break
        requirePack(result.size() + read <= limit, "data_oversize")
        result.write(buffer, 0, read)
    }
    return result.toByteArray()
}
