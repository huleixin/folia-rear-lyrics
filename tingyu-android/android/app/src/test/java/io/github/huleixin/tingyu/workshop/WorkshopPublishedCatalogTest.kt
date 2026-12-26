package io.github.huleixin.tingyu.workshop

import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

// Captured public signed metadata: exercise the actual Android reader, including previews.
@RunWith(RobolectricTestRunner::class)
@Config(sdk=[35])
class WorkshopPublishedCatalogTest {
    @Test fun publishedFourteenStageCataloguePassesTheAndroidContract() {
        val f=WorkshopAbi2Fixtures
        val raw=javaClass.classLoader!!.getResourceAsStream("workshop-published-v3-610.json")!!.use{it.readBytes()}
        val transport=WorkshopStableTransport(RuntimeEnvironment.getApplication(),WorkshopOnlineBootstrap.STABLE_HOSTS,stableCatalogueV2=true,stableCatalogueV3=true)
        val policy=WorkshopPolicy(611,"stable",WorkshopOnlineBootstrap.STABLE_SIGNING_PUBLIC_KEY_SPKI,f.b64,transport::approvedUrl,setOf("front","rear"))
        val catalogue=policy.catalog(raw,System.currentTimeMillis(),false)
        assertEquals(14,catalogue.entries.size)
        assertTrue(catalogue.entries.all{it.manifest.compatible&&it.preview!=null})
    }
}
