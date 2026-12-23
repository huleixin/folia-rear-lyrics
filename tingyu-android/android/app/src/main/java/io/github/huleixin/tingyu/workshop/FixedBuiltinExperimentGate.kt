package io.github.huleixin.tingyu.workshop

/** Reviewed fixed-default renderer compatibility. Exact signed package versions/hashes only. */
internal object FixedBuiltinReviewed {
    internal data class Pin(val mode:String,val version:Int,val sha:String)
    fun explicitDirectorEnabled(doc:org.json.JSONObject):Boolean {
        val rear=doc.optJSONObject("screens")?.optJSONObject("rear")?:return false
        return doc.optBoolean("installed")&&rear.optBoolean("configured")&&rear.optString("mode") in setOf("smart","random")
    }
    val pins=mapOf(
        WORKSHOP_SCENE_ID to Pin("workshop-scene-shift-fixed",2,"bedb3e26ae8a1a47ddc01c68df6a985241f7dc930337e7c901f2e98154ede297"),
        WORKSHOP_PIXEL_ID to Pin("workshop-pixel-journey-fixed",2,"a90393d8ec2d001586a5feb6a4c0bdd76f6e2b9da9961ac61cf15090b5270fa6"),
        WORKSHOP_MOON_ID to Pin("workshop-moonfall-fixed",2,"387d1a9674e0a1acb82676666e915f647f630dd4ec9617ac4ec2383e01de8412"),
        WORKSHOP_SWEET_ID to Pin("workshop-sweet-lyrics-fixed",1,"fb537992918946152017cc083bd839ff69dc1bf61d10c53103e7081b30cdb586"))
}
internal data class FixedBuiltinCandidate(val id:String,val mode:String,val version:Int,val sha:String,val access:String,val generation:Long,val name:String)
internal data class FixedBuiltinCandidates(val generation:Long,val rows:List<FixedBuiltinCandidate>)
internal data class FixedBuiltinSelection(val candidate:FixedBuiltinCandidate,val identity:WorkshopTrackIdentity?,val generation:Long)
