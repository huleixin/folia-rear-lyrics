package io.github.huleixin.tingyu.workshop

/** Reviewed fixed-default renderer compatibility. Exact signed package versions/hashes only. */
internal object FixedBuiltinReviewed {
    internal data class Pin(val mode:String,val version:Int,val sha:String)
    fun explicitDirectorEnabled(doc:org.json.JSONObject):Boolean {
        val rear=doc.optJSONObject("screens")?.optJSONObject("rear")?:return false
        return doc.optBoolean("installed")&&rear.optBoolean("configured")&&rear.optString("mode") in setOf("smart","random")
    }
    val pins=mapOf(
        WORKSHOP_SCENE_ID to Pin("workshop-scene-shift-fixed",3,"acae0057a4cd868e45d5370ea66c9f54f2709a790b72e522d30bcea1af61ef02"),
        WORKSHOP_PIXEL_ID to Pin("workshop-pixel-journey-fixed",3,"62853c46d1a3685f70867eb56c7c8781173992acb6934bfa097c2f5068fc465a"),
        WORKSHOP_MOON_ID to Pin("workshop-moonfall-fixed",3,"57c6e72101b6b04b4150c4dfd90017f019e2bf3b0137eaf63195a01ab213a232"),
        WORKSHOP_SWEET_ID to Pin("workshop-sweet-lyrics-fixed",2,"2db0373af242453bc1770aa2e9347bd66d9472ab34bfc78555b256c4e9950b66"),
        "ext:tingyu.hz52" to Pin("workshop-hz52-fixed",1,"3422cd622cc4051674ad48973f832be773c29c90de3b21b3222361b8efa1c6c1"),
        "ext:tingyu.iron-time" to Pin("workshop-iron-time-fixed",1,"1e3046efb45f6b7642f4c593959b0eb9684434405fab2ea5f734c19bdcd4cf72"),
        "ext:tingyu.word-tide" to Pin("workshop-word-tide-fixed",1,"5887b6d80e9aeb3cf885359181cbbe4249c4bfc05603ac8d24839b04933612e0"),
        "ext:tingyu.vinyl" to Pin("workshop-vinyl-fixed",1,"1955ceea37dca3e66e382a4d46623fdab1623c2099664b2f36dcaaf53676bbad"))
}
internal data class FixedBuiltinCandidate(val id:String,val mode:String,val version:Int,val sha:String,val access:String,val generation:Long,val name:String)
internal data class FixedBuiltinCandidates(val generation:Long,val rows:List<FixedBuiltinCandidate>)
internal data class FixedBuiltinSelection(val candidate:FixedBuiltinCandidate,val identity:WorkshopTrackIdentity?,val generation:Long)
