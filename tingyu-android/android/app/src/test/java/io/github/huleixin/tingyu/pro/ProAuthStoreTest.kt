package io.github.huleixin.tingyu.pro

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class ProAuthStoreTest {
    @Test
    fun `pro install id, keystore PoP signing and encrypted entitlement persist independently`() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val store = ProAuthStore(context)

        val id1 = store.getOrCreateProInstallId()
        val id2 = store.getOrCreateProInstallId()
        assertEquals(id1, id2)

        val spki = store.getOrCreateDevicePublicKeySpki()
        assertTrue(spki.length > 40)

        val sig = store.signPopPayload("POST|/api/pro/status|$id1|12345|nonce|abc")
        assertTrue(sig.length > 40)

        store.saveEntitlement(
            ProEntitlementRecord(
                accountId = "pro_acc_1",
                deviceToken = "secret_device_token_123456",
                tier = "pro",
                isPro = true,
                isLifetime = true,
                aiCallsRemaining = 12,
                workshopAccess = true,
            ),
        )
        val loaded = store.loadEntitlement()
        assertTrue(loaded.isCurrentlyPro())
        assertEquals("secret_device_token_123456", loaded.deviceToken)
        assertEquals(12, loaded.aiCallsRemaining)

        store.clearDeviceBinding()
        assertFalse(store.loadEntitlement().isCurrentlyPro())
    }

    @Test fun encryptedUnifiedGrantPersistsAcrossStoreInstancesAndClearsOnUnbind() {
        val app = ApplicationProvider.getApplicationContext<Context>()
        val now = System.currentTimeMillis()
        val grant = UnifiedProGrant(true,true,null,"paid_full_pro",now)
        val record = ProEntitlementRecord(accountId="owner",deviceToken="token",recoveryRevision=7,unifiedProGrant=grant)
        val store = ProAuthStore(app)
        store.saveEntitlement(record)
        val read = ProAuthStore(app).loadEntitlement()
        assertEquals(grant,read.unifiedProGrant)
        assertTrue(read.hasUnifiedPro(now))
        assertFalse(read.hasUnifiedPro(now+UnifiedProGrant.MAX_OFFLINE_MS))
        val prefs = app.getSharedPreferences("tingyu_pro_entitlement_v1" + BetaShop.storageSuffix, Context.MODE_PRIVATE)
        val raw = org.json.JSONObject(prefs.getString("entitlement_json", null)!!)
        prefs.edit().putString("entitlement_json",raw.put("recoveryRevision",8L).toString()).commit()
        assertFalse(ProAuthStore(app).loadEntitlement().hasUnifiedPro(now))
        store.clearDeviceBinding()
        assertFalse(ProAuthStore(app).loadEntitlement().hasUnifiedPro(now))
    }
}
