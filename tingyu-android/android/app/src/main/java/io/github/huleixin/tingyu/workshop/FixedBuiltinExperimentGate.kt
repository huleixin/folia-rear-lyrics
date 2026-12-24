package io.github.huleixin.tingyu.workshop

/** Reviewed fixed-default renderer compatibility. Exact signed package versions/hashes only. */
internal object FixedBuiltinReviewed {
    internal data class Pin(val mode:String,val version:Int,val sha:String)
    fun explicitDirectorEnabled(doc:org.json.JSONObject):Boolean {
        val rear=doc.optJSONObject("screens")?.optJSONObject("rear")?:return false
        return doc.optBoolean("installed")&&rear.optBoolean("configured")&&rear.optString("mode") in setOf("smart","random")
    }
    internal fun pinFor(id:String,version:Int):Pin? = pins[id]?.takeIf{it.version==version} ?: fidelityPins[id]?.takeIf{it.version==version}
    internal val fidelityPins:Map<String,Pin> = emptyMap() // populated from the final v2 pack receipt
    val pins=mapOf(
        WORKSHOP_SCENE_ID to Pin("workshop-scene-shift-fixed",3,"acae0057a4cd868e45d5370ea66c9f54f2709a790b72e522d30bcea1af61ef02"),
        WORKSHOP_PIXEL_ID to Pin("workshop-pixel-journey-fixed",3,"62853c46d1a3685f70867eb56c7c8781173992acb6934bfa097c2f5068fc465a"),
        WORKSHOP_MOON_ID to Pin("workshop-moonfall-fixed",3,"57c6e72101b6b04b4150c4dfd90017f019e2bf3b0137eaf63195a01ab213a232"),
        WORKSHOP_SWEET_ID to Pin("workshop-sweet-lyrics-fixed",2,"2db0373af242453bc1770aa2e9347bd66d9472ab34bfc78555b256c4e9950b66"),
        "ext:tingyu.hz52" to Pin("workshop-hz52-fixed",1,"8e1a5b46510c3cd224e991df83317d587a9a5334daa949118545f09882a9abd8"),
        "ext:tingyu.iron-time" to Pin("workshop-iron-time-fixed",1,"d9601381463c6f8773843403bcc305e0da21a86d55a90c3c471d21700d299ead"),
        "ext:tingyu.word-tide" to Pin("workshop-word-tide-fixed",1,"9579a3cfe4027dbdd18f9039acde6039220bb782f1c006c25b7c7943f86d3771"),
        "ext:tingyu.vinyl" to Pin("workshop-vinyl-fixed",1,"82528e26ab89ebc8217b4b7e5af924944ff41cd71eba07f72de2f3e904a0e931"))
}
internal data class FixedBuiltinCandidate(val id:String,val mode:String,val version:Int,val sha:String,val access:String,val generation:Long,val name:String)
internal data class FixedBuiltinCandidates(val generation:Long,val rows:List<FixedBuiltinCandidate>)
internal data class FixedBuiltinSelection(val candidate:FixedBuiltinCandidate,val identity:WorkshopTrackIdentity?,val generation:Long)
