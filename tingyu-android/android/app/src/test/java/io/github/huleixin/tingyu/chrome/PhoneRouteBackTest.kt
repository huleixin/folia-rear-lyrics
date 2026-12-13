package io.github.huleixin.tingyu.chrome

import org.junit.Assert.assertEquals
import org.junit.Test

class PhoneRouteBackTest {
    @Test fun overlaysAndPlayerHavePriority(){
        for(route in listOf("home","collection","search","settings","stage"))
            assertEquals(PhoneRouteBack.DEFER,phoneRouteBack(route,1,"library:unified:x","back",true))
        assertEquals(PhoneRouteBack.DEFER,phoneRouteBack("stage",1,"","back",false))
        assertEquals(PhoneRouteBack.DEFER,phoneRouteBack("search",0,"","back",false))
    }
    @Test fun commitDispatchesOneScopedAction(){
        assertEquals(PhoneRouteBack.LIBRARY_HOME,phoneRouteBack("home",1,"library:unified:x","",false))
        assertEquals(PhoneRouteBack.CLOSE_SEARCH,phoneRouteBack("search",1,"search","",false))
        assertEquals(PhoneRouteBack.POP_COLLECTION,phoneRouteBack("collection",1,"collection:artist:y","back",false))
    }
}
