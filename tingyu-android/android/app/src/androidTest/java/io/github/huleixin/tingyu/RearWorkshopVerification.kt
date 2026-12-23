package io.github.huleixin.tingyu

import android.content.Context
import android.net.Uri
import android.webkit.WebResourceRequest
import org.json.JSONObject
import org.junit.Assert.*

/** Actual app-owned transport, test only; no renderer or application state substitution. */
object RearWorkshopVerification {
    fun verify(context:Context, id:String) {
        val web=RearLyricsWebClient(context,object:RearLyricsWebClient.Events {
            override fun ready()=Unit
            override fun error(message:String)=Unit
            override fun rendererGone()=Unit
        })
        val request=object:WebResourceRequest {
            override fun getUrl()=Uri.parse("https://rear.folia.local/__folia_rear/state?revision=-1")
            override fun isForMainFrame()=false
            override fun isRedirect()=false
            override fun hasGesture()=false
            override fun getMethod()="GET"
            override fun getRequestHeaders()=emptyMap<String,String>()
        }
        val response=web.shouldInterceptRequest(null,request)!!
        val packet=JSONObject(response.data.use{it.readBytes()}.toString(Charsets.UTF_8))
        assertEquals(id,packet.getJSONObject("workshopRearStage").getJSONObject("manifest").getString("id"))
        assertFalse(JSONObject(RearLyricsState.snapshot(-1)).has("workshopRearStage"))
    }
}
