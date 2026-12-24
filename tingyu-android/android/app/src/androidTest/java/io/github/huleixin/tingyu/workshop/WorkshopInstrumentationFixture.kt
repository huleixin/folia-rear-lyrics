package io.github.huleixin.tingyu.workshop

import android.app.Instrumentation
import io.github.huleixin.tingyu.BuildConfig
import android.content.Context
import androidx.test.platform.app.InstrumentationRegistry
import java.io.BufferedInputStream
import java.io.File
import java.io.FileOutputStream
import java.net.InetSocketAddress
import java.net.Socket
import java.net.URI
import java.nio.charset.StandardCharsets
import android.system.Os

/** This entire helper belongs in androidTest ONLY. Real emulator HTTP on an explicitly isolated test origin.
 * No app network policy is weakened, no production trust key or URL installed. */
internal object WorkshopInstrumentationFixture {
    private const val HOST="10.0.2.2"
    private const val PORT=48765
    private const val FOUR_PORT=48766
    private const val PREVIEW_PORT=48767
    private const val EXACT_RELEASE_BYTES_PORT=48768
    private const val SECOND_BATCH_PORT=48769
    private const val PREFIX="/api/stage-workshop/test/"
    private fun allowed(u:String,port:Int):Boolean=try{
        val a=URI(u)
        a.scheme=="http"&&a.host==HOST&&a.port==port&&a.userInfo==null&&a.fragment==null&&a.query==null&&
            a.rawPath.startsWith(PREFIX)&&a.rawPath==a.normalize().rawPath&&!a.rawPath.lowercase().contains("%2f")&&!a.rawPath.contains('\\')
    }catch(_:Exception){false}
    private fun line(input:BufferedInputStream):String{
        val b=StringBuilder()
        while(true){val c=input.read();check(c>=0&&b.length<8192);if(c==10)return b.toString().trimEnd('\r');b.append(c.toChar())}
    }
    private fun get(url:String,limit:Int,bearer:String?,canceled:()->Boolean,progress:(Int)->Unit,port:Int):ByteArray{
        check(allowed(url,port));val u=URI(url)
        Socket().use{s->s.soTimeout=10000;s.connect(InetSocketAddress(HOST,port),5000)
            val auth=bearer?.also{check(it.length<=4096&&it.none{c->c=='\r'||c=='\n'})}
            val request="GET ${u.rawPath} HTTP/1.1\r\nHost: $HOST:$port\r\nConnection: close\r\nAccept-Encoding: identity\r\n"+
                (if(auth!=null)"Authorization: Bearer $auth\r\n" else "")+"\r\n"
            s.getOutputStream().write(request.toByteArray(StandardCharsets.US_ASCII));s.getOutputStream().flush()
            val input=BufferedInputStream(s.getInputStream())
            val status=line(input).split(" ");check(status.size>=2&&status[1]=="200"){"HTTP ${status.getOrNull(1)}"}
            val headers=HashMap<String,String>()
            repeat(40){val l=line(input);if(l.isEmpty()){
                val length=headers["content-length"]?.toIntOrNull()?:error("Missing content length")
                check(length in 1..limit&&headers["transfer-encoding"]==null)
                val b=ByteArray(length);var offset=0
                while(offset<b.size){check(!canceled());val n=input.read(b,offset,minOf(8192,b.size-offset));check(n>0);offset+=n;progress(offset)}
                return b
            }
                val k=l.substringBefore(':').lowercase();check(!headers.containsKey(k));headers[k]=l.substringAfter(':').trim()
            }
            error("Too many headers")
        }
    }
    class Session(val store:WorkshopStore,private val old:WorkshopStore?,private val field:java.lang.reflect.Field,private val channelField:java.lang.reflect.Field?=null,private val oldChannel:Any?=null):AutoCloseable{
        override fun close(){field.set(null,old);channelField?.set(null,oldChannel);store.close()}
    }
    /** Isolated Android instrumentation process injects dependencies via reflection solely in androidTest.
     * The production singleton factory exposes no test switch or public injection path.
     * Persist test ledger in distinct instrumentation-only private directory; never production ledger. */
    fun install(instrumentation:Instrumentation=InstrumentationRegistry.getInstrumentation(),reopenSecondBatch:Boolean=false,beforeLedgerRead:(()->Unit)?=null,testEntitlementReadPending:(()->Boolean)?=null,coldTransportAttempt:((String)->Unit)?=null,entitled:()->Boolean={false}):Session {
        val args=InstrumentationRegistry.getArguments()
        val key=args.getString("workshopPublicKey")?:error("Pass public key as instrumentation argument")
        val url=args.getString("workshopCatalogUrl")?:error("Pass isolated emulator endpoint")
        val bearer=args.getString("workshopTestGrant")
        val fixtureScope=args.getString("workshopFixtureScope")?:"geometry-v1"
        check(fixtureScope in setOf("geometry-v1","sweet-v2","four-v2","four-preview-v2","four-exact-release-bytes","second-batch-v1","second-batch-v2"))
        val second=fixtureScope.startsWith("second-batch-")
        val fidelity=fixtureScope=="second-batch-v2"
        if(second)check(BuildConfig.DEBUG&&instrumentation.targetContext.packageName=="io.github.huleixin.tingyu.motiontest")
        val port=when(fixtureScope){"second-batch-v1","second-batch-v2"->SECOND_BATCH_PORT;"four-exact-release-bytes"->EXACT_RELEASE_BYTES_PORT;"four-preview-v2"->PREVIEW_PORT;"four-v2"->FOUR_PORT;else->PORT}
        check(allowed(url,port)&&url== "http://$HOST:$port${PREFIX}catalog")
        val policy=WorkshopPolicy(if(fidelity)602 else if(second)601 else BuildConfig.VERSION_CODE / 100,"test",key,AndroidWorkshopBase64,{allowed(it,port)},if(fixtureScope!="geometry-v1")setOf("front","rear")else setOf("front"))
        val offline=args.getString("workshopOfflineFixture")=="1"
        check(!offline||second) // This test-only path supplies already signed exact bytes; it never grants rights.
        val offlineRoot=File(instrumentation.targetContext.filesDir,"qa-workshop-offline-v1")
        val coldOffline=reopenSecondBatch&&(beforeLedgerRead!=null||testEntitlementReadPending!=null)
        check(coldTransportAttempt==null||coldOffline)
        fun refuseColdFetch(kind:String){if(coldOffline){coldTransportAttempt?.invoke(kind);throw IllegalStateException("Cold ledger must restore without catalog/package transport: $kind")}}
        val transport=object:WorkshopTransport{
            override fun getCatalog(canceled:()->Boolean):ByteArray{refuseColdFetch("catalog");return if(offline){
                check(!canceled());File(offlineRoot,"catalog.json").inputStream().use{it.bounded(WORKSHOP_CATALOG_LIMIT)}
            } else get(url,WORKSHOP_CATALOG_LIMIT,null,canceled,{},port)}
            override fun getPackage(entry:WorkshopEntry,canceled:()->Boolean,progress:(Int)->Unit):ByteArray{refuseColdFetch("package");return if(offline){
                check(!canceled()&&entry.id in setOf("ext:tingyu.hz52","ext:tingyu.iron-time","ext:tingyu.word-tide","ext:tingyu.vinyl")&&entry.version==(if(fidelity)2 else 1))
                File(offlineRoot,entry.id.substringAfterLast('.')+".zip").inputStream().use{it.bounded(entry.size)}.also{progress(it.size)}
            } else get(entry.url,entry.size,if(entry.manifest.access=="pro")bearer else null,canceled,progress,port)}
        }
        val run=if(second)(args.getString("workshopFixtureRun")?:error("Provide unique second batch QA run")).also{check(it.matches(Regex("[A-Za-z0-9_-]{1,32}")))}else ""
        val root=File(instrumentation.targetContext.noBackupFilesDir,when(fixtureScope){"second-batch-v1","second-batch-v2"->"isolated-workshop-$fixtureScope-ledger-$run";"four-exact-release-bytes"->"isolated-workshop-four-exact-release-bytes-ledger";"four-preview-v2"->"isolated-workshop-four-preview-v2-ledger";"four-v2"->"isolated-workshop-four-v2-ledger";"sweet-v2"->"isolated-workshop-sweet-v2-ledger";else->"isolated-workshop-instrumentation-ledger"})
        check(root.isDirectory||root.mkdirs())
        val ledger=File(root,"test-ledger.json")
        if(second)check(ledger.exists()==reopenSecondBatch){"Use a fresh isolated second batch test run, or explicitly reopen its existing fixture ledger"} else check(!reopenSecondBatch)
        check((beforeLedgerRead==null&&testEntitlementReadPending==null)||second&&reopenSecondBatch) // Instrumentation-only cold-start timing fence.
        val persistence=object:WorkshopPersistence{
            override fun read():ByteArray?{beforeLedgerRead?.invoke();return if(ledger.isFile)ledger.inputStream().use{it.bounded(16*1024*1024)}else null}
            override fun replace(bytes:ByteArray){
                val tmp=File(root,"test-ledger.tmp")
                try{FileOutputStream(tmp).use{it.write(bytes);it.fd.sync()};Os.rename(tmp.absolutePath,ledger.absolutePath)}finally{tmp.delete()}
            }
        }
        // Instrumentation can exercise the untouched 602 baseline APK and this candidate with
        // identical test bytecode. Select only a known internal constructor arity; the candidate
        // adds a closed pending-read seam, while the baseline must have none (ledger case only).
        val constructors=WorkshopStore::class.java.declaredConstructors.filter{!it.isSynthetic}
        val current=constructors.singleOrNull{it.parameterCount==8}
        val store=if(current!=null){current.isAccessible=true;current.newInstance(instrumentation.targetContext,policy,transport,persistence,entitled,false,null,testEntitlementReadPending) as WorkshopStore}
            else {check(testEntitlementReadPending==null){"Delayed entitlement needs candidate internal readiness seam"};val baseline=constructors.single{it.parameterCount==7};baseline.isAccessible=true;baseline.newInstance(instrumentation.targetContext,policy,transport,persistence,entitled,false,null) as WorkshopStore}
        val f=WorkshopStore::class.java.getDeclaredField("instance").apply{isAccessible=true}
        val old=f.get(null) as? WorkshopStore
        f.set(null,store)
        if(second){
            val channelField=WorkshopStore::class.java.getDeclaredField("instanceChannel").apply{isAccessible=true}
            val oldChannel=channelField.get(null)
            channelField.set(null,WorkshopOnlineBootstrap.activeChannel(instrumentation.targetContext))
            return Session(store,old,f,channelField,oldChannel)
        }
        return Session(store,old,f)
    }
}
