package io.github.huleixin.tingyu.workshop

import org.json.JSONObject

// WorkshopDeclarativeScene.kt - strict mirror of shared/workshopDeclarativeScene.mjs.
internal fun validateDeclarativeWorkshopScene(stage:JSONObject){
    stage.exact(setOf("renderer","color","accentColor","backgroundColor","shape","gradient","layers"))
    demand(stage.text("renderer")=="lyrics-scene-v1","scene_contract")
    for(k in listOf("color","accentColor","backgroundColor"))demand(WORKSHOP_COLOR.matches(stage.text(k)),"scene_contract")
    demand(stage.text("shape") in setOf("circle","square","diamond"),"scene_contract")
    val gradient=stage.getJSONObject("gradient");gradient.exact(setOf("color","direction"))
    demand(WORKSHOP_COLOR.matches(gradient.text("color"))&&gradient.text("direction") in setOf("vertical","horizontal","diagonal","radial"),"scene_contract")
    val layers=stage.getJSONArray("layers");demand(layers.length() in 1..6,"scene_contract")
    var total=0
    for(i in 0 until layers.length()){
        val l=layers.getJSONObject(i)
        l.exact(setOf("kind","color","opacity","count","x","y","size","spread","motion","speed","reactivity"))
        demand(l.text("kind") in setOf("rings","bars","particles","marks")&&WORKSHOP_COLOR.matches(l.text("color")),"scene_contract")
        // Accept integral numeric JSON values consistently with the JS parser.
        val count=l.number("count");demand(count in 1.0..60.0&&count==count.toInt().toDouble(),"scene_contract")
        total+=count.toInt();demand(total<=120,"scene_contract")
        for(k in listOf("opacity","x","y","spread","reactivity"))demand(l.number(k) in 0.0..1.0,"scene_contract")
        demand(l.number("size") in .01..1.0&&l.number("speed") in 0.0..2.0,"scene_contract")
        demand(l.text("motion") in setOf("still","orbit","wave","rise","pulse"),"scene_contract")
    }
}
