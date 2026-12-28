package io.github.huleixin.tingyu.stagepro

/**
 * Asset-independent dimensions calibrated to the shipped renderers, not track emotion.
 * See each mode's entry and scene/runtime in components/visualizer. The signed rules pack
 * still supplies eligibility and the qualitative labels used in scoring.
 */
internal object StageProStyleProfile {
    data class Visual(
        val intensity: Double, val motion: Double, val beat: Double, val atmosphere: Double,
        val dynamics: Double, val text: Double, val cost: Double,
    )
    val styles = linkedMapOf(
        "cadenza" to Visual(.72,.74,.63,.53,.83,.55,.75), // Moving fragment placements & overscreen envelopes
        "cappella" to Visual(.36,.47,.42,.44,.38,.89,.30), // Chat bubble reveal, steady reading
        "claddagh" to Visual(.57,.68,.75,.55,.62,.70,.57), // Circular word layout and rotating glow
        "classic" to Visual(.30,.33,.45,.75,.47,.95,.27), // Line-centric word timing and soft glow
        "diorama" to Visual(.73,.68,.63,.91,.87,.43,.93), // Flying perspective, corridor particle field
        "fume" to Visual(.24,.36,.28,.85,.46,.96,.32), // Editorial typesetting and reading camera
        "hanabi" to Visual(.95,.92,.96,.50,.98,.52,.88), // Storyboard cuts, bloom, beat effects, finale
        "nebbia" to Visual(.46,.47,.53,.94,.80,.66,.80), // Aquatic/fog/breath field and line compositions
        "machi" to Visual(.81,.71,.70,.87,.76,.50,.97), // City camera, environmental weather and traffic
        "metaphor" to Visual(.85,.85,.87,.62,.88,.51,.81), // Glyph/shape deformation, camera and beat cues
        "lumiere" to Visual(.85,.77,.88,.62,.92,.62,.82), // Animated light, audio traits and bloom scenes
        "miro" to Visual(.23,.32,.24,.89,.52,.94,.28), // Flowing paper and progressive lyric ink
        "monet" to Visual(.23,.26,.24,.96,.42,.74,.54), // Portrait crossfade, soft floating decorations
        "partita" to Visual(.56,.58,.59,.48,.67,.85,.45), // Musical chunks reveal on line layout
        "pendolo" to Visual(.61,.72,.82,.64,.57,.72,.71), // Clock sweep, gear geometry, circular lyric
        "sonnet" to Visual(.58,.63,.59,.78,.85,.61,.79), // Brush, tracking camera, layout variants
        "still" to Visual(.10,.14,.12,.76,.18,.97,.14), // Text-led stable composition
        "tempera" to Visual(.68,.64,.69,.76,.90,.72,.79), // Inversion, paper, hatching and camera compositions
        "tilt" to Visual(.42,.54,.52,.54,.60,.86,.37), // Typographic perspective with reading fit
        "tune" to Visual(.66,.62,.77,.70,.82,.69,.37), // Character-art sets, keywords, animated actors
    )
}
