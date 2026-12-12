package io.github.huleixin.tingyu.chrome
import org.junit.Test
import org.junit.Assert.*

class StandbyCropTest {
    @Test fun pinchKeepsTheSourcePointUnderBothFingers(){
        val crop=StandbyCrop(.5f,.5f,1f)
        val zoomed=crop.transform(200f,100f,2f,50f,80f,0f,0f,2f)
        assertEquals(.25f,zoomed.x,.001f)
        assertEquals(.8f,zoomed.y,.001f)
        assertEquals(crop,zoomed.transform(200f,100f,2f,50f,80f,0f,0f,.1f))
    }
    @Test fun cropAndZoomStayWithinDeviceLimits(){
        val crop=StandbyCrop(.5f,.5f,1f)
        assertEquals(StandbyCrop(0f,1f,5f),crop.transform(200f,100f,1f,40f,50f,3000f,-3000f,9f))
    }
}
