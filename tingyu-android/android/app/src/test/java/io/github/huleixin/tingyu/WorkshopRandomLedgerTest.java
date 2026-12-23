package io.github.huleixin.tingyu;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import static org.junit.Assert.*;

public class WorkshopRandomLedgerTest {
    @Test public void longNamespacedIdsRemainFrontScopedAndDoNotChangeLegacyLedger() throws Exception {
        String longId="ext:local.abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyzabcdefgh";
        JSONObject legacy=new JSONObject().put("enabled",true).put("seed","workshop-check-legacy").put("modes",new JSONArray().put(longId));
        JSONObject front=new JSONObject().put("enabled",true).put("seed","workshop-check-legacy:workshop-front").put("modes",new JSONArray().put(longId));
        assertTrue(longId.length()>64&&longId.length()<=96);
        assertEquals("classic",RearRandomVisualizer.select(legacy,"track1","classic"));
        assertEquals(longId,RearRandomVisualizer.select(front,"track1","classic"));
        assertEquals("classic",RearRandomVisualizer.select(legacy,"track2","classic"));
        assertEquals(longId,RearRandomVisualizer.select(front,"track2","classic"));
    }
}
