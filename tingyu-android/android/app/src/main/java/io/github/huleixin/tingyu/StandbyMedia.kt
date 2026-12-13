package io.github.huleixin.tingyu

import android.content.Context
import android.graphics.*
import android.media.*
import android.net.Uri
import android.os.Build
import android.provider.OpenableColumns
import android.util.Base64
import org.json.JSONObject
import java.io.File
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.util.UUID
import java.util.zip.CRC32
import kotlin.math.*

/** Files are private to this installation. The theme may request only the currently committed pair. */
object StandbyMedia {
    internal const val LIMIT = 16 * 1024 * 1024
    private const val CHUNK = 32768
    private const val INPUT_LIMIT = 64L * 1024 * 1024
    internal const val SYNC_KEY = "standby_sync"
    internal const val SELECTION_KEY = "standby"
    internal enum class ImportStage { Reading, Preparing }
    internal data class ImportProgress(val stage: ImportStage, val percent: Int? = null)
    const val DEFAULT_POSTER = "standby/night-island.jpg"
    const val DEFAULT_VIDEO = "standby/night-island.mp4"
    private fun root(c: Context) = File(c.noBackupFilesDir, "rear-standby").apply { mkdirs() }
    fun defaults() = JSONObject().put("id","default").put("kind","video").put("mime","video/mp4")
        .put("duration",6000).put("width",900).put("height",600).put("x",0.5).put("y",0.5).put("zoom",1).put("loop",true)
    internal fun preferences(c: Context) = c.getSharedPreferences("rear_theme",0)
    fun current(c: Context): JSONObject = preferences(c).getString(SELECTION_KEY,null)?.let(::JSONObject) ?: defaults()
    fun draftFile(c: Context, id: String, part: String): File {
        require(id.matches(Regex("[a-f0-9-]{36}")) && part in setOf("poster","motion"))
        return File(File(root(c),id),part)
    }
    fun open(c: Context,s: JSONObject,part: String) = if (s.getString("id")=="default")
        c.assets.open(if(part=="poster") DEFAULT_POSTER else DEFAULT_VIDEO) else draftFile(c,s.getString("id"),part).inputStream()
    @Synchronized fun save(c: Context, s: JSONObject): JSONObject {
        val id=s.getString("id")
        require(id=="default" || draftFile(c,id,"poster").isFile)
        require(id=="default" || s.getString("kind")=="photo" || draftFile(c,id,"motion").isFile)
        val previous=current(c).getString("id")
        val committed = JSONObject(s.toString()).put("revision", UUID.randomUUID().toString())
        check(preferences(c).edit().putString(SELECTION_KEY,committed.toString()).remove(SYNC_KEY).commit())
        if(previous!=id) discard(c,previous)
        ThemeRearRuntime.init(c)
        ThemeRearRuntime.posterChanged()
        StandbyNativeFrames.changed(c)
        StandbyNativePages.suspend()
        StandbyNativePages.changed(c)
        ThemeRearRuntime.signal()
        return committed
    }

    @JvmStatic @Synchronized fun acknowledge(c: Context, revision: String, phase: String): Boolean {
        require(phase in setOf("loading", "displayed", "playing"))
        val spec = current(c)
        if (revision.isEmpty() || revision != spec.optString("revision")) return false
        if (phase == "playing" && spec.optString("kind") != "video") return false
        val prefs = preferences(c)
        val prior = prefs.getString(SYNC_KEY, "")
        if (prior == "playing" || prior == phase || prior == "displayed" && phase == "loading") return true
        prefs.edit().putString(SYNC_KEY, phase).apply()
        return true
    }
    @Synchronized fun discard(c: Context,id: String) {
        if(id!="default" && current(c).optString("id")!=id) draftFile(c,id,"poster").parentFile?.deleteRecursively()
    }
    // The native theme reads one saved JPEG per selection/crop change, independent of the playback clock.
    @Synchronized fun aodPoster(c: Context, projection: Array<String>?): android.database.MatrixCursor {
        val fields = arrayOf("bitmap", "id", "width", "height", "x", "y", "zoom", "kind", "revision")
        val columns = projection ?: fields
        require(columns.isNotEmpty() && columns.size <= fields.size && columns.all { it in fields })
        val spec = if (ThemeRearRuntime.enabled(c)) current(c) else defaults()
        val id = spec.getString("id")
        var jpeg: ByteArray? = null
        if (id != "default" && "bitmap" in columns) {
            val file = draftFile(c, id, "poster")
            // Leave room in the CursorWindow even for noisy full-resolution photos.
            if (file.length() in 1..524288L) jpeg = file.readBytes()
            else if (file.isFile) {
                val options = BitmapFactory.Options().apply { inSampleSize = 2 }
                val image = BitmapFactory.decodeFile(file.path, options)
                if (image != null) try {
                    val buffer = java.io.ByteArrayOutputStream()
                    if (image.compress(Bitmap.CompressFormat.JPEG, 75, buffer) && buffer.size() <= 524288)
                        jpeg = buffer.toByteArray()
                } finally { image.recycle() }
            }
        }
        // Publish the image and the identity together. The theme hides the default
        // only when this row delivers a custom poster.
        val shown = if (id != "default" && "bitmap" in columns && jpeg == null) defaults() else spec
        val row = columns.map { if (it == "bitmap") jpeg else shown.opt(it) }
        return android.database.MatrixCursor(columns).apply {
            addRow(row)
            setNotificationUri(c.contentResolver, Uri.parse("content://" + ThemeRearRuntime.AUTH + "/aod-poster"))
        }
    }
    @JvmStatic @JvmOverloads @Synchronized
    fun packet(c: Context,id: String?,part: String?,chunk: Int,direct: Boolean = false): JSONObject {
        // Opt-in for the direct player only. Existing themes retain their 32 KiB wire contract.
        val block = if (direct && part == "motion") 4 * CHUNK else CHUNK
        val s=current(c)
        require(id!=null && id==s.getString("id") && part in setOf("poster","motion","fallback"))
        val fallback = if (part=="fallback") {
            require(s.optString("kind")=="video")
            val directory = if (id=="default") File(root(c),id) else draftFile(c,id,"motion").parentFile!!
            StandbyVideoFallback.request(c,s,File(directory,"fallback.webp"))
                ?: return JSONObject().put("pending",true)
        } else null
        val file=fallback?.file ?: draftFile(c,id,part!!)
        val length=file.length().toInt()
        val count=(length+block-1)/block
        require(length in 1..LIMIT && chunk in 0 until count)
        val bytes=ByteArray(min(block,length-chunk*block))
        RandomAccessFile(file,"r").use { it.seek(chunk.toLong()*block);it.readFully(bytes) }
        val crc=fallback?.metadata?.getLong("crc32") ?: s.getLong(part+"Crc")
        val hash=fallback?.metadata?.getString("sha256") ?: s.getString(part+"Hash")
        return JSONObject().put("encoding","identity").put("chunk",chunk).put("chunks",count)
            .put("rawBytes",length).put("wireBytes",length).put("crc32",crc).put("wireCrc32",crc)
            .put("sha256",hash).put("data",Base64.encodeToString(bytes,Base64.NO_WRAP))
    }

    internal fun checksum(bytes: ByteArray) = JSONObject()
        .put("sha256",ThemeRearData.hash(bytes)).put("crc32",CRC32().apply { update(bytes) }.value)

    internal fun import(c: Context, uri: Uri, progress: (ImportProgress) -> Unit = {}): JSONObject {
        val id=UUID.randomUUID().toString()
        val poster=draftFile(c,id,"poster")
        check(poster.parentFile!!.mkdirs())
        val motion=draftFile(c,id,"motion")
        val input=File(poster.parentFile,"input")
        try {
            val total = runCatching {
                c.contentResolver.query(uri, arrayOf(OpenableColumns.SIZE), null, null, null)?.use { cursor ->
                    val index = cursor.getColumnIndex(OpenableColumns.SIZE)
                    if (index >= 0 && cursor.moveToFirst() && !cursor.isNull(index)) cursor.getLong(index) else null
                }
            }.getOrNull()?.takeIf { it > 0 }
            var percent: Int? = total?.let { 0 }
            progress(ImportProgress(ImportStage.Reading, percent))
            requireNotNull(c.contentResolver.openInputStream(uri)).use { src ->
                input.outputStream().use { out ->
                    val buf=ByteArray(65536)
                    var copied = 0L
                    while (true) {
                        val count = src.read(buf)
                        if (count < 0) break
                        copied += count
                        require(copied <= INPUT_LIMIT) { "请选择小于 64 MB 的素材" }
                        out.write(buf, 0, count)
                        val next = total?.let { (100 * copied / it).coerceAtMost(99).toInt() }
                        if (next != percent) {
                            percent = next
                            progress(ImportProgress(ImportStage.Reading, percent))
                        }
                    }
                }
            }
            progress(ImportProgress(ImportStage.Preparing))
            val header=input.inputStream().use { src -> ByteArray(64).also { src.read(it) } }
            val standaloneMp4=mp4Start(header)==0
            val raw=if(standaloneMp4)header else input.readBytes()
            val s=defaults().put("id",id).put("kind","photo").put("duration",0).put("mime","image/jpeg")
            val marker=mp4Start(raw)
            val stillContainer=raw.size>2 && ((raw[0].toInt() and 255)==255 || (marker>0))
            var frame: Bitmap?=null
            if(marker>=0){
                val clip=if(marker==0) input else File(input.parentFile,"embedded.mp4").also { it.outputStream().use { o -> o.write(raw,marker,raw.size-marker) } }
                try {
                    frame=silentVideo(clip,motion,s)
                } catch(e:Exception){ if(!stillContainer)throw e; motion.delete() }
                finally { if(clip!=input)clip.delete() }
            }
            if(frame==null){
                frame=cover(input)
                val animation=StandbyAnimation.inspect(raw)
                if(animation!=null){
                    require(raw.size<=LIMIT && animation.duration<=30000){"请选择 30 秒、16 MB 以内的动图"}
                    motion.writeBytes(animation.data)
                    s.put("kind","animation").put("mime",animation.mime).put("duration",animation.duration)
                }
            }
            val bmp=requireNotNull(frame)
            s.put("width",bmp.width).put("height",bmp.height)
            poster.outputStream().use { check(bmp.compress(Bitmap.CompressFormat.JPEG,89,it)) };bmp.recycle()
            for((part,f) in listOf("poster" to poster,"motion" to motion)) if(f.isFile){
                val metadata=checksum(f.readBytes())
                s.put(part+"Hash",metadata.getString("sha256")).put(part+"Crc",metadata.getLong("crc32"))
            }
            return s
        } catch(e:Throwable){poster.parentFile!!.deleteRecursively();throw e}
        finally {input.delete()}
    }

    private fun cover(file: File): Bitmap {
        if(Build.VERSION.SDK_INT>=28)return ImageDecoder.decodeBitmap(ImageDecoder.createSource(file)){decoder,info,_ ->
            val scale=min(1.0,1536.0/max(info.size.width,info.size.height))
            decoder.setTargetSize(max(1,(info.size.width*scale).roundToInt()),max(1,(info.size.height*scale).roundToInt()))
            decoder.allocator=ImageDecoder.ALLOCATOR_SOFTWARE
        }
        val o=BitmapFactory.Options().apply { inJustDecodeBounds=true }
        BitmapFactory.decodeFile(file.path,o)
        o.inJustDecodeBounds=false;o.inSampleSize=1
        while(max(o.outWidth,o.outHeight)/o.inSampleSize>1536)o.inSampleSize*=2
        return requireNotNull(BitmapFactory.decodeFile(file.path,o)){"无法读取照片"}
    }
    // A Motion Photo can contain a complete ISO BMFF clip after the still image (including Xiaomi gallery exports).
    internal fun mp4Start(b: ByteArray): Int {
        for(i in 4 until b.size-8)if(b[i]==102.toByte()&&b[i+1]==116.toByte()&&b[i+2]==121.toByte()&&b[i+3]==112.toByte()){
            val brand=String(b,i+4,4,Charsets.US_ASCII)
            if(i==4 && brand !in listOf("heic","heix","hevc","hevx","mif1","msf1","avif","avis") || brand in listOf("isom","iso2","mp41","mp42","avc1","qt  ","3gp4","M4V ","MSNV","iso6"))return i-4
        }
        return -1
    }
    private fun silentVideo(input: File,out: File,s: JSONObject): Bitmap {
        val extractor=MediaExtractor()
        val retriever=MediaMetadataRetriever()
        try {
            extractor.setDataSource(input.path)
            val track=(0 until extractor.trackCount).first {extractor.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("video/")==true}
            val fmt=extractor.getTrackFormat(track)
            retriever.setDataSource(input.path)
            val duration=retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0
            require(duration in 1..30000){"请选择 30 秒以内的视频"}
            extractor.selectTrack(track)
            val mux=MediaMuxer(out.path,MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
            try {
                val rotation=retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull()?:0
                if(rotation in listOf(90,180,270))mux.setOrientationHint(rotation)
                val output=mux.addTrack(fmt);mux.start()
                val buffer=ByteBuffer.allocateDirect(if(fmt.containsKey(MediaFormat.KEY_MAX_INPUT_SIZE)) fmt.getInteger(MediaFormat.KEY_MAX_INPUT_SIZE).coerceIn(1024*1024,LIMIT) else 4*1024*1024)
                val info=MediaCodec.BufferInfo()
                var total=0L
                while(extractor.sampleTime>=0){buffer.clear();val n=extractor.readSampleData(buffer,0);if(n<0)break
                    total+=n;require(total<=LIMIT){"请选择视频轨小于 16 MB 的短片"}
                    info.set(0,n,extractor.sampleTime,if(extractor.sampleFlags and MediaExtractor.SAMPLE_FLAG_SYNC!=0) MediaCodec.BUFFER_FLAG_KEY_FRAME else 0)
                    mux.writeSampleData(output,buffer,info);extractor.advance()
                }
                mux.stop()
            } finally {mux.release()}
            require(out.length() in 1..LIMIT.toLong()){"请选择小于 16 MB 的短片"}
            s.put("trackWidth", fmt.getInteger(MediaFormat.KEY_WIDTH))
                .put("trackHeight", fmt.getInteger(MediaFormat.KEY_HEIGHT))
                .put("rotation", retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0)
                .put("trackBytes", out.length())
            val cover=if(Build.VERSION.SDK_INT>=27){
                val w=fmt.getInteger(MediaFormat.KEY_WIDTH);val h=fmt.getInteger(MediaFormat.KEY_HEIGHT)
                val scale=min(1.0,1280.0/max(w,h))
                retriever.getScaledFrameAtTime(0,MediaMetadataRetriever.OPTION_CLOSEST,max(1,(w*scale).toInt()),max(1,(h*scale).toInt()))
            }else retriever.getFrameAtTime(0,MediaMetadataRetriever.OPTION_CLOSEST)
            val bmp=requireNotNull(cover){"无法生成视频封面"}
            s.put("kind","video").put("mime","video/mp4").put("duration",duration)
            return bmp
        } finally {extractor.release();retriever.release()}
    }
}

