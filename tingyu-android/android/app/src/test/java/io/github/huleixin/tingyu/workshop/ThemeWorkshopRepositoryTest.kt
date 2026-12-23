package io.github.huleixin.tingyu.workshop
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Test
import java.io.File
import java.io.ByteArrayOutputStream
import java.util.zip.CRC32

class ThemeWorkshopRepositoryTest {
 @Test fun themeGateRejectsOtherRegisteredRendererWithoutAffectingFront(){
  val f=WorkshopAbi2Fixtures; val stage="""{"renderer":"lyrics-geometry-v1","color":"#AABBCC","accentColor":"#112233","backgroundColor":"#000000","shape":"circle"}""".toByteArray()
  val m=f.geometryManifest(stage); val zip=f.zip("manifest.json" to m.toString().toByteArray(),"stage.json" to stage); val entry=f.entry(m,zip)
  var theme=false
  val r=WorkshopRepository(f.policy(),object:WorkshopTransport{override fun getCatalog(canceled:()->Boolean)=f.envelope(1,entry);override fun getPackage(entry:WorkshopEntry,canceled:()->Boolean,progress:(Int)->Unit)=zip},WorkshopAbi2Fixtures.Mem(),f.b64,{false},{f.now},setOf("front","rear"),entryTargetAllowed={target,id->target!="rear"||!theme||id==WORKSHOP_SWEET_ID})
  r.refresh();r.install("ext:qa.geometry")
  assertTrue(r.select("rear","ext:qa.geometry"));assertTrue(r.select("front","ext:qa.geometry"))
  theme=true
  assertNull(r.cachedStage("rear"));assertNotNull(r.cachedStage("front"))
  assertFalse(r.select("rear","ext:qa.geometry"));r.capabilityChanged()
  assertFalse(r.snapshot().getJSONArray("installed").getJSONObject(0).getJSONObject("availability").getJSONObject("rear").getBoolean("canUse"))
  theme=false;r.capabilityChanged();assertNotNull(r.cachedStage("rear"))
 }
 @Test fun actualReviewedFontBoundedPacketRoundTripAndRevoke(){
  val dir=System.getProperty("workshop.sweet.fixture")
  assumeTrue(dir!=null)
  val f=WorkshopAbi2Fixtures;val font=File(dir,"sweet-font.woff2").readBytes();val license=File(dir,"font-LICENSE.txt").readBytes()
  val stage="""{"renderer":"sweet-lyrics-v1","font":"font.woff2"}""".toByteArray();val m=f.sweetManifest().put("files",f.files(stage))
  val zip=f.zip("manifest.json" to m.toString().toByteArray(),"stage.json" to stage,"font.woff2" to font,"font-LICENSE.txt" to license);val entry=f.entry(m,zip)
  var catalog=f.envelope(1,entry);var rear=true
  val r=WorkshopRepository(f.policy(),object:WorkshopTransport{override fun getCatalog(canceled:()->Boolean)=catalog;override fun getPackage(entry:WorkshopEntry,canceled:()->Boolean,progress:(Int)->Unit)=zip},WorkshopAbi2Fixtures.Mem(),f.b64,{false},{f.now},setOf("front","rear"),targetAllowed={it!="rear"||rear})
  r.refresh();r.install(WORKSHOP_SWEET_ID);assertTrue(r.select("rear",WORKSHOP_SWEET_ID))
  val hash=WORKSHOP_SWEET_FONT_SHA256; val output=ByteArrayOutputStream();val crc=CRC32().also{it.update(font)}.value
  for(i in 0..136){val p=r.cachedFontPacket("rear",WORKSHOP_SWEET_ID,1,hash,i)!!;assertEquals("font/woff2",p.getString("mime"));assertEquals(137,p.getInt("chunks"));assertEquals(i,p.getInt("chunk"));assertEquals(hash,p.getString("sha256"));assertEquals(crc,p.getLong("crc32"));val bytes=f.b64.decode(p.getString("data"));assertTrue(bytes.size<=8192);output.write(bytes)}
  assertArrayEquals(font,output.toByteArray());assertNull(r.cachedFontPacket("rear",WORKSHOP_SWEET_ID,1,hash,137));assertNull(r.cachedFontPacket("rear",WORKSHOP_SWEET_ID,2,hash,0));assertNull(r.cachedFontPacket("rear",WORKSHOP_SWEET_ID,1,"0".repeat(64),0))
  rear=false;assertNull(r.cachedFontPacket("rear",WORKSHOP_SWEET_ID,1,hash,0))
  rear=true;r.capabilityChanged();assertNotNull(r.cachedFontPacket("rear",WORKSHOP_SWEET_ID,1,hash,0))
  catalog=f.envelope(2,entry,true);r.refresh();assertNull(r.cachedFontPacket("rear",WORKSHOP_SWEET_ID,1,hash,0))
 }
}

