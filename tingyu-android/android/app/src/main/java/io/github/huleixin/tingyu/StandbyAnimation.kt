package io.github.huleixin.tingyu

import java.io.ByteArrayOutputStream

internal data class StandbyAnimation(val mime:String,val duration:Long,val data:ByteArray) {
    companion object {
        fun inspect(bytes:ByteArray):StandbyAnimation? {
            if(bytes.size<14)return null
            fun u(i:Int)=bytes[i].toInt() and 255
            fun tag(i:Int,n:Int)=String(bytes,i,n,Charsets.US_ASCII)
            fun little(i:Int,n:Int):Int=(0 until n).fold(0){a,k->a or (u(i+k) shl (8*k))}
            if(tag(0,4)=="RIFF" && tag(8,4)=="WEBP"){
                var duration=0L;var frames=0;var offset=12;var loopAt=-1
                while(offset<=bytes.size-8){
                    val size=little(offset+4,4);val start=offset+8
                    require(size>=0 && size<=bytes.size-start)
                    when(tag(offset,4)){
                        "ANIM" -> {require(size>=6);loopAt=start+4}
                        "ANMF" -> {require(size>=16);val ms=little(start+12,3);duration+=if(ms<=10)100 else ms;frames++}
                    }
                    offset=start+size+(size and 1)
                }
                if(frames<2 || loopAt<0)return null
                bytes[loopAt]=0;bytes[loopAt+1]=0
                return StandbyAnimation("image/webp",duration,bytes)
            }
            if(tag(0,6) !in listOf("GIF87a","GIF89a"))return null
            var p=13+if(u(10) and 128!=0)3*(2 shl (u(10) and 7)) else 0
            require(p<=bytes.size)
            val out=ByteArrayOutputStream()
            out.write(bytes,0,p)
            out.write(byteArrayOf(0x21,0xff.toByte(),11));out.write("NETSCAPE2.0".toByteArray())
            out.write(byteArrayOf(3,1,0,0,0))
            var duration=0L;var delay=100;var frames=0
            fun blocks(){while(true){require(p<bytes.size);val n=u(p++);if(n==0)return;require(n<=bytes.size-p);p+=n}}
            while(p<bytes.size){
                val start=p
                when(u(p++)){
                    0x21 -> {
                        val ext=u(p++)
                        if(ext==0xf9){require(u(p)==4 && p+4<bytes.size);delay=little(p+2,2)*10}
                        val loop=ext==0xff && p+11<bytes.size && u(p)==11 && tag(p+1,11) in listOf("NETSCAPE2.0","ANIMEXTS1.0")
                        blocks()
                        if(loop)continue
                    }
                    0x2c -> {
                        require(p+9<=bytes.size)
                        val packed=u(p+8);p+=9
                        if(packed and 128!=0)p+=3*(2 shl (packed and 7))
                        p++;blocks()
                        duration+=if(delay<=10)100 else delay;delay=100;frames++
                    }
                    0x3b -> {out.write(0x3b);break}
                    else -> throw IllegalArgumentException("动图结构不完整")
                }
                out.write(bytes,start,p-start)
            }
            return if(frames>1)StandbyAnimation("image/gif",duration,out.toByteArray()) else null
        }
    }
}

