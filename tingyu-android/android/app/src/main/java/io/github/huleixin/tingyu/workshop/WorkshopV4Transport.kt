package io.github.huleixin.tingyu.workshop

import android.content.Context
import org.json.JSONObject
import java.net.URI

/** The private v4 catalogue is verified with its dedicated key. Fourteen unchanged
 * stable package URLs retain original paid Pro ticket checks; only the six new exact
 * fixed-renderer packages go to the protected beta + Pro proof transport. */
internal class WorkshopV4Transport(
    private val context:Context,
    private val stable:WorkshopStableTransport,
    private val protected:()->WorkshopHttpsTransport,
    private val betaReady:()->Boolean,
    private val host:String,
):WorkshopTransport {
    @Volatile private var last:WorkshopTransport?=null
    private fun isV4Url(raw:String):Boolean=try {
        val u=URI(raw)
        val prefix="/api/stage-workshop/private_beta/v4/packages/"
        val parts=u.rawPath.removePrefix(prefix).split('/')
        u.scheme=="https"&&u.host==host&&(u.port==-1||u.port==443)&&u.userInfo==null&&u.query==null&&u.fragment==null&&
            u.rawPath.startsWith(prefix)&&u.rawPath==u.normalize().rawPath&&parts.size==2&&parts[1]=="1"&&
            WorkshopThirdBatch.isFourth(parts[0].replace("ext%3A","ext:").replace("ext%3a","ext:"))
    }catch(_:Exception){false}
    fun approvedUrl(raw:String):Boolean=stable.approvedUrl(raw)||isV4Url(raw)
    override fun catalogAccessBlockReason():String?=if(betaReady())null else "beta_authorization_required"
    override fun packageAccessBlockReason(entry:WorkshopEntry):String? {
        val pro=stable.packageAccessBlockReason(entry)
        if(pro!=null)return pro
        return if(WorkshopThirdBatch.isFourth(entry.id)&&!betaReady())"beta_authorization_required" else null
    }
    override fun networkTrace():JSONObject?=last?.networkTrace()
    override fun getCatalog(canceled:()->Boolean):ByteArray {
        demand(betaReady(),"beta_authorization_required")
        val transport=protected();last=transport
        return transport.getV4Catalog(canceled)
    }
    override fun getPackage(entry:WorkshopEntry,canceled:()->Boolean,progress:(Int)->Unit):ByteArray {
        if(!WorkshopThirdBatch.isFourth(entry.id)){
            demand(stable.approvedUrl(entry.url),"url")
            last=stable;return stable.getPackage(entry,canceled,progress)
        }
        demand(betaReady()&&isV4Url(entry.url),"beta_authorization_required")
        val transport=protected();last=transport
        return transport.getV4Package(context,entry,canceled,progress)
    }
}
