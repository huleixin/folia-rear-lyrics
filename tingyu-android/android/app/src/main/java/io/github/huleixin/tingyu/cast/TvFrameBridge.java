package io.github.huleixin.tingyu.cast;

import android.graphics.SurfaceTexture;
import android.opengl.EGL14;
import android.opengl.EGLConfig;
import android.opengl.EGLContext;
import android.opengl.EGLDisplay;
import android.opengl.EGLExt;
import android.opengl.EGLSurface;
import android.opengl.GLES11Ext;
import android.opengl.GLES20;
import android.os.Handler;
import android.os.HandlerThread;
import android.view.Surface;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;

/** TV-only app-owned virtual display consumer. No device display capture or synthetic frames. */
final class TvFrameBridge implements AutoCloseable {
    private static final int EGL_RECORDABLE_ANDROID=0x3142;
    private final int width,height;
    private final Surface output;
    private final Consumer<String> error;
    private final HandlerThread thread=new HandlerThread("Tingyu-TV-EGL");
    private Handler handler;
    private EGLDisplay display=EGL14.EGL_NO_DISPLAY;
    private EGLContext context=EGL14.EGL_NO_CONTEXT;
    private EGLSurface window=EGL14.EGL_NO_SURFACE;
    private SurfaceTexture texture;
    private Surface input;
    private int textureId,program,positionLocation,uvLocation,matrixLocation;
    private final float[] matrix=new float[16];
    private final FloatBuffer vertex=ByteBuffer.allocateDirect(16*4).order(ByteOrder.nativeOrder()).asFloatBuffer();
    private volatile boolean closed;
    private volatile long callbacks,acquired,swapped,stale;
    private long inputEpoch=Long.MIN_VALUE,outputEpoch,lastInput=Long.MIN_VALUE,lastOutput=Long.MIN_VALUE;

    TvFrameBridge(Surface output,int width,int height,Consumer<String> error) {
        this.output=output;this.width=width;this.height=height;this.error=error;
        vertex.put(new float[]{-1,-1,0,0,1,-1,1,0,-1,1,0,1,1,1,1,1}).position(0);
    }
    Surface start() throws Exception {
        thread.start();handler=new Handler(thread.getLooper());
        CountDownLatch latch=new CountDownLatch(1);
        final java.util.concurrent.atomic.AtomicReference<Throwable> failed=new java.util.concurrent.atomic.AtomicReference<>();
        handler.post(()->{
            try { init(); }
            catch(Throwable failure){failed.set(failure);releaseGl();}
            finally{latch.countDown();}
        });
        if(!latch.await(4000,TimeUnit.MILLISECONDS)){close();throw new IllegalStateException("TV EGL init timeout");}
        if(failed.get()!=null){close();throw new IllegalStateException("TV EGL init failed",failed.get());}
        return input;
    }
    private void init(){
        if(closed)throw new IllegalStateException("TV EGL closed");
        display=EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY);
        if(display==EGL14.EGL_NO_DISPLAY||!EGL14.eglInitialize(display,new int[2],0,new int[2],0))fail("EGL display");
        int[] attrs={EGL14.EGL_RED_SIZE,8,EGL14.EGL_GREEN_SIZE,8,EGL14.EGL_BLUE_SIZE,8,EGL14.EGL_ALPHA_SIZE,8,
            EGL14.EGL_RENDERABLE_TYPE,EGL14.EGL_OPENGL_ES2_BIT,EGL14.EGL_SURFACE_TYPE,EGL14.EGL_WINDOW_BIT,
            EGL_RECORDABLE_ANDROID,1,EGL14.EGL_NONE};
        EGLConfig[] configs=new EGLConfig[1];int[] count=new int[1];
        if(!EGL14.eglChooseConfig(display,attrs,0,configs,0,1,count,0)||count[0]<1)fail("EGL config");
        context=EGL14.eglCreateContext(display,configs[0],EGL14.EGL_NO_CONTEXT,
            new int[]{EGL14.EGL_CONTEXT_CLIENT_VERSION,2,EGL14.EGL_NONE},0);
        if(context==EGL14.EGL_NO_CONTEXT)fail("EGL context");
        window=EGL14.eglCreateWindowSurface(display,configs[0],output,new int[]{EGL14.EGL_NONE},0);
        if(window==EGL14.EGL_NO_SURFACE||!EGL14.eglMakeCurrent(display,window,window,context))fail("EGL codec surface");
        int vs=shader(GLES20.GL_VERTEX_SHADER,"attribute vec2 aPos;attribute vec2 aUV;uniform mat4 uMatrix;varying vec2 vUV;void main(){gl_Position=vec4(aPos,0.,1.);vUV=(uMatrix*vec4(aUV,0.,1.)).xy;}");
        int fs=shader(GLES20.GL_FRAGMENT_SHADER,"#extension GL_OES_EGL_image_external : require\nprecision mediump float;varying vec2 vUV;uniform samplerExternalOES uTexture;void main(){gl_FragColor=texture2D(uTexture,vUV);}");
        program=GLES20.glCreateProgram();GLES20.glAttachShader(program,vs);GLES20.glAttachShader(program,fs);GLES20.glLinkProgram(program);
        int[] ok=new int[1];GLES20.glGetProgramiv(program,GLES20.GL_LINK_STATUS,ok,0);
        GLES20.glDeleteShader(vs);GLES20.glDeleteShader(fs);if(ok[0]==0)throw new IllegalStateException("TV EGL program link");
        positionLocation=GLES20.glGetAttribLocation(program,"aPos");uvLocation=GLES20.glGetAttribLocation(program,"aUV");
        matrixLocation=GLES20.glGetUniformLocation(program,"uMatrix");
        int[] ids=new int[1];GLES20.glGenTextures(1,ids,0);textureId=ids[0];
        GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES,textureId);
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES,GLES20.GL_TEXTURE_MIN_FILTER,GLES20.GL_LINEAR);
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES,GLES20.GL_TEXTURE_MAG_FILTER,GLES20.GL_LINEAR);
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES,GLES20.GL_TEXTURE_WRAP_S,GLES20.GL_CLAMP_TO_EDGE);
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES,GLES20.GL_TEXTURE_WRAP_T,GLES20.GL_CLAMP_TO_EDGE);
        texture=new SurfaceTexture(textureId);texture.setDefaultBufferSize(width,height);
        texture.setOnFrameAvailableListener(ignored->onFrame(),handler);
        input=new Surface(texture);
    }
    private static int shader(int type,String source){
        int id=GLES20.glCreateShader(type);GLES20.glShaderSource(id,source);GLES20.glCompileShader(id);
        int[] status=new int[1];GLES20.glGetShaderiv(id,GLES20.GL_COMPILE_STATUS,status,0);
        if(status[0]==0){GLES20.glDeleteShader(id);throw new IllegalStateException("TV EGL shader compile");}return id;
    }
    private void onFrame(){
        if(closed||texture==null)return;
        callbacks++;
        try {
            texture.updateTexImage();
            long frame=texture.getTimestamp();
            if(frame<=0||frame<=lastInput){stale++;return;}
            lastInput=frame;acquired++;
            if(inputEpoch==Long.MIN_VALUE){inputEpoch=frame;outputEpoch=System.nanoTime();}
            long pts=outputEpoch+(frame-inputEpoch);
            if(pts<=lastOutput){stale++;return;}
            texture.getTransformMatrix(matrix);
            GLES20.glViewport(0,0,width,height);GLES20.glUseProgram(program);
            GLES20.glActiveTexture(GLES20.GL_TEXTURE0);GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES,textureId);
            GLES20.glUniform1i(GLES20.glGetUniformLocation(program,"uTexture"),0);
            GLES20.glUniformMatrix4fv(matrixLocation,1,false,matrix,0);
            vertex.position(0);GLES20.glVertexAttribPointer(positionLocation,2,GLES20.GL_FLOAT,false,16,vertex);
            vertex.position(2);GLES20.glVertexAttribPointer(uvLocation,2,GLES20.GL_FLOAT,false,16,vertex);
            GLES20.glEnableVertexAttribArray(positionLocation);GLES20.glEnableVertexAttribArray(uvLocation);
            GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP,0,4);
            if(GLES20.glGetError()!=GLES20.GL_NO_ERROR)throw new IllegalStateException("TV EGL draw");
            if(!EGLExt.eglPresentationTimeANDROID(display,window,pts))fail("EGL PTS");
            if(!EGL14.eglSwapBuffers(display,window))fail("EGL swap");
            lastOutput=pts;swapped++;
        }catch(Throwable failure){
            if(!closed){closed=true;error.accept("TV EGL frame delivery failed");}
        }
    }
    String counts(){return "surfaceCallbacks="+callbacks+" surfaceAcquired="+acquired+" eglSwapped="+swapped+" staleBuffers="+stale;}
    private static void fail(String type){throw new IllegalStateException(type+":"+EGL14.eglGetError());}
    @Override public void close(){
        closed=true;
        Handler h=handler;if(h==null)return;
        h.post(()->{releaseGl();thread.quitSafely();});
    }
    private void releaseGl(){
        if(input!=null){input.release();input=null;}
        if(texture!=null){texture.setOnFrameAvailableListener(null);texture.release();texture=null;}
        if(program!=0){GLES20.glDeleteProgram(program);program=0;}
        if(textureId!=0){GLES20.glDeleteTextures(1,new int[]{textureId},0);textureId=0;}
        if(display!=EGL14.EGL_NO_DISPLAY){
            EGL14.eglMakeCurrent(display,EGL14.EGL_NO_SURFACE,EGL14.EGL_NO_SURFACE,EGL14.EGL_NO_CONTEXT);
            if(window!=EGL14.EGL_NO_SURFACE)EGL14.eglDestroySurface(display,window);
            if(context!=EGL14.EGL_NO_CONTEXT)EGL14.eglDestroyContext(display,context);
            EGL14.eglReleaseThread();EGL14.eglTerminate(display);
            display=EGL14.EGL_NO_DISPLAY;
        }
        window=EGL14.EGL_NO_SURFACE;context=EGL14.EGL_NO_CONTEXT;
    }
}
