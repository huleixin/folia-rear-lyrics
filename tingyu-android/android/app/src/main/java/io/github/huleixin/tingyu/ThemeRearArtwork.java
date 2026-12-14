package io.github.huleixin.tingyu;
import android.graphics.*;import java.io.ByteArrayOutputStream;
/** One bounded, dim thumbnail of the current Tingyu track. Never a file/URL proxy. */
final class ThemeRearArtwork {
 private static String input="",key="";private static byte[] data;
 static synchronized void clear(){input=key="";data=null;}
 static synchronized void update(String identity,byte[] source){if(identity.equals(input))return;clear();if(identity.isEmpty()||source==null||source.length<16||!((source[0]&255)==0x89&&source[1]==0x50&&source[2]==0x4e&&source[3]==0x47||(source[0]&255)==0xff&&(source[1]&255)==0xd8&&(source[2]&255)==0xff))return;Bitmap original=null,thumb=null;try{original=BitmapFactory.decodeByteArray(source,0,source.length);if(original==null)return;thumb=Bitmap.createBitmap(128,128,Bitmap.Config.ARGB_8888);Canvas canvas=new Canvas(thumb);Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG);ColorMatrix cm=new ColorMatrix(new float[]{.42f,0,0,0,0,0,.42f,0,0,0,0,0,.42f,0,0,0,0,0,1,0});paint.setColorFilter(new ColorMatrixColorFilter(cm));int edge=Math.min(original.getWidth(),original.getHeight()),x=(original.getWidth()-edge)/2,y=(original.getHeight()-edge)/2;canvas.drawBitmap(original,new Rect(x,y,x+edge,y+edge),new Rect(0,0,128,128),paint);ByteArrayOutputStream out=new ByteArrayOutputStream();thumb.compress(Bitmap.CompressFormat.PNG,100,out);data=out.toByteArray();key=ThemeRearData.hash(data);input=identity;}catch(Exception ignored){clear();}finally{if(thumb!=null)thumb.recycle();if(original!=null)original.recycle();}}
 static synchronized String key(){return key;}
 static synchronized byte[] bytes(String requested){return requested!=null&&!requested.isEmpty()&&requested.equals(key)?data:null;}
}
