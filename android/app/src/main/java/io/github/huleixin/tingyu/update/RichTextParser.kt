package io.github.huleixin.tingyu.update

import org.json.JSONArray
import org.json.JSONObject

// android/app/src/main/java/io/github/huleixin/tingyu/update/RichTextParser.kt
// 安全结构化富文本解析器：将服务端签发的 RichTextDoc JSON 解析为 Compose 可渲染块，仅允许受控排版与 https:// 链接。

object RichTextParser {
    private fun parseRuns(arr: JSONArray?): List<RichRun> {
        if (arr == null) return emptyList()
        val out = mutableListOf<RichRun>()
        for (i in 0 until arr.length()) {
            val obj = arr.optJSONObject(i) ?: continue
            val text = obj.optString("text", "")
            val link = obj.optString("link", "").trim()
            val safeLink = if (link.startsWith("https://")) link else ""
            out.add(
                RichRun(
                    text = text,
                    bold = obj.optBoolean("bold", false),
                    italic = obj.optBoolean("italic", false),
                    underline = obj.optBoolean("underline", false),
                    color = obj.optString("color", "default").ifBlank { "default" },
                    highlight = obj.optBoolean("highlight", false),
                    link = safeLink,
                )
            )
        }
        return out
    }

    fun parse(obj: JSONObject?): RichTextDoc? {
        if (obj == null) return null
        if (obj.optInt("schemaVersion", 1) != 1) return null
        val blocksArr = obj.optJSONArray("blocks") ?: return null
        val blocks = mutableListOf<RichBlock>()
        for (i in 0 until blocksArr.length()) {
            val b = blocksArr.optJSONObject(i) ?: continue
            when (b.optString("type", "")) {
                "heading" -> {
                    val lvl = if (b.optInt("level", 2) == 1) 1 else 2
                    blocks.add(RichBlock.Heading(lvl, parseRuns(b.optJSONArray("runs"))))
                }
                "paragraph" -> blocks.add(RichBlock.Paragraph(parseRuns(b.optJSONArray("runs"))))
                "callout" -> {
                    val tone = b.optString("tone", "accent").ifBlank { "accent" }
                    blocks.add(RichBlock.Callout(tone, parseRuns(b.optJSONArray("runs"))))
                }
                "list" -> {
                    val ordered = b.optBoolean("ordered", false)
                    val itemsArr = b.optJSONArray("items")
                    val items = mutableListOf<List<RichRun>>()
                    if (itemsArr != null) {
                        for (j in 0 until itemsArr.length()) {
                            items.add(parseRuns(itemsArr.optJSONArray(j)))
                        }
                    }
                    blocks.add(RichBlock.ListBlock(ordered, items))
                }
                "divider" -> blocks.add(RichBlock.Divider)
                "image" -> {
                    val cnbUrl = b.optString("cnbUrl", "").trim().takeIf { it.startsWith("https://") }.orEmpty()
                    val cfUrl = b.optString("cfUrl", "").trim().takeIf { it.startsWith("https://") }.orEmpty()
                    if (cnbUrl.isNotEmpty() || cfUrl.isNotEmpty()) {
                        blocks.add(
                            RichBlock.Image(
                                assetId = b.optString("assetId", ""),
                                cnbUrl = cnbUrl,
                                cfUrl = cfUrl,
                                sha256 = b.optString("sha256", "").lowercase(),
                                width = b.optInt("width", 0),
                                height = b.optInt("height", 0),
                                isQr = b.optBoolean("isQr", false),
                                caption = b.optString("caption", ""),
                            )
                        )
                    }
                }
            }
        }
        return RichTextDoc(schemaVersion = 1, blocks = blocks)
    }

    fun toPlainText(doc: RichTextDoc?): String {
        if (doc == null) return ""
        return doc.blocks.mapNotNull { b ->
            when (b) {
                is RichBlock.Heading -> b.runs.joinToString("") { it.text }.trim().takeIf { it.isNotEmpty() }
                is RichBlock.Paragraph -> b.runs.joinToString("") { it.text }.trim().takeIf { it.isNotEmpty() }
                is RichBlock.Callout -> b.runs.joinToString("") { it.text }.trim().takeIf { it.isNotEmpty() }
                is RichBlock.ListBlock -> b.items.mapIndexedNotNull { idx, runs ->
                    val t = runs.joinToString("") { it.text }.trim()
                    if (t.isEmpty()) null else if (b.ordered) "${idx + 1}. $t" else "• $t"
                }.joinToString("\n").takeIf { it.isNotEmpty() }
                is RichBlock.Divider -> "---"
                is RichBlock.Image -> b.caption.trim().takeIf { it.isNotEmpty() }?.let { "[图片: $it]" }
            }
        }.joinToString("\n\n")
    }
}
