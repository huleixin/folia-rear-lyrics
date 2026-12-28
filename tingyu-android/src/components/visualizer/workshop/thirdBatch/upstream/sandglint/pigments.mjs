// SPDX-License-Identifier: AGPL-3.0-only
import { fullscreen, transport, optics } from './shaders.mjs';
// Bounded two-pass WebGL2 painter: advection at low resolution, then physical-viewport microfacets.
const compile = (gl,type,source) => {
  const shader=gl.createShader(type);
  if(!shader)throw Error('sandglint_shader_allocation_failed');
  gl.shaderSource(shader,source);gl.compileShader(shader);
  if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){
    const log=gl.getShaderInfoLog(shader);gl.deleteShader(shader);throw Error('sandglint_shader_compile: '+log);
  }
  return shader;
};
function makeProgram(gl,code){
  const vertex=compile(gl,gl.VERTEX_SHADER,fullscreen);
  let fragment,program;
  try{
    fragment=compile(gl,gl.FRAGMENT_SHADER,code);program=gl.createProgram();
    if(!program)throw Error('sandglint_program_allocation_failed');
    gl.attachShader(program,vertex);gl.attachShader(program,fragment);gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('sandglint_shader_link: '+gl.getProgramInfoLog(program));
    return program;
  }catch(error){if(program)gl.deleteProgram(program);throw error;}
  finally{gl.deleteShader(vertex);if(fragment)gl.deleteShader(fragment);}
}
function locs(gl,program,names){return Object.fromEntries(names.map(name=>[name,gl.getUniformLocation(program,name)]));}
function bufferTexture(gl,width,height){
  const texture=gl.createTexture();
  if(!texture)throw Error('sandglint_texture_allocation_failed');
  gl.bindTexture(gl.TEXTURE_2D,texture);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  const framebuffer=gl.createFramebuffer();
  if(!framebuffer){gl.deleteTexture(texture);throw Error('sandglint_framebuffer_allocation_failed');}
  gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0);
  const complete=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  if(!complete){gl.deleteTexture(texture);gl.deleteFramebuffer(framebuffer);throw Error('sandglint_incomplete_framebuffer');}
  return {texture,framebuffer};
}
export function pigmentField(canvas){
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:false,depth:false,stencil:false,premultipliedAlpha:false,preserveDrawingBuffer:false,powerPreference:'low-power'});
  if(!gl)throw Error('sandglint_webgl2_unavailable');
  let simulation,display,vao,targets=[],sw=0,sh=0,read=0,lastTime=null,dead=false;
  const removeTargets=()=>{for(const item of targets){gl.deleteFramebuffer(item.framebuffer);gl.deleteTexture(item.texture);}targets=[];};
  const destroy=()=>{
    if(dead)return;dead=true;removeTargets();
    if(simulation)gl.deleteProgram(simulation);if(display)gl.deleteProgram(display);if(vao)gl.deleteVertexArray(vao);
    if(!gl.isContextLost())gl.getExtension('WEBGL_lose_context')?.loseContext();
  };
  try{
    simulation=makeProgram(gl,transport);display=makeProgram(gl,optics);
    vao=gl.createVertexArray();
    if(!vao)throw Error('sandglint_vao_allocation_failed');
    gl.bindVertexArray(vao);gl.disable(gl.DEPTH_TEST);gl.disable(gl.BLEND);gl.disable(gl.CULL_FACE);
  }catch(error){destroy();throw error;}
  const uu=locs(gl,simulation,['previous','time','delta','aspect','seed','speed','persistence','ink','swirl','beat','resetField','flow','brush']);
  const du=locs(gl,display,['pigments','palette0','palette1','palette2','palette3','time','aspect','seed','brightness','tint','bloom','grain','flakeScale','sparkle','beat','transparent','cameraAngle','cameraZoom','cameraPitch','focus','aperture','quality','cameraPan']);
  const size=(width,height,quality)=>{
    if(dead)return;
    const bound=[160,252,336][quality]??252, aspect=width/Math.max(1,height);
    const w=Math.max(48,Math.round(bound*Math.min(1,aspect))),h=Math.max(48,Math.round(bound*Math.min(1,1/aspect)));
    if(w===sw&&h===sh&&targets.length===2)return;
    removeTargets();sw=w;sh=h;
    try{targets.push(bufferTexture(gl,sw,sh));targets.push(bufferTexture(gl,sw,sh));}
    catch(error){removeTargets();throw error;}
    read=0;lastTime=null;
  };
  const step=(frame,t,delta,reset)=>{
    const {settings:s,seed,aspect,beat,brush}=frame;
    gl.useProgram(simulation);gl.viewport(0,0,sw,sh);
    gl.bindFramebuffer(gl.FRAMEBUFFER,targets[1-read].framebuffer);
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,targets[read].texture);
    gl.uniform1i(uu.previous,0);gl.uniform1f(uu.time,t);gl.uniform1f(uu.delta,delta);
    gl.uniform1f(uu.aspect,aspect);gl.uniform1f(uu.seed,seed);
    gl.uniform1f(uu.speed,s.speed/100);gl.uniform1f(uu.persistence,s.persistence);gl.uniform1f(uu.ink,s.ink/100);
    gl.uniform1f(uu.swirl,s.swirl/100);gl.uniform1f(uu.beat,beat);gl.uniform1f(uu.resetField,reset?1:0);
    gl.uniform1i(uu.flow,Number(s.flow));gl.uniform2fv(uu.brush,brush);
    gl.drawArrays(gl.TRIANGLES,0,3);read=1-read;
  };
  /** Use the authoritative lyric time; seek/track/resize resets are deterministic and bounded. */
  function render(frame){
    if(dead||gl.isContextLost())return false;
    const {settings:s,time,aspect,seed,beat,brush,palette,camera,transparent,quality}=frame;
    size(canvas.width,canvas.height,quality);
    gl.bindVertexArray(vao);
    const d=lastTime==null?0:time-lastTime;
    if(lastTime==null||d<0||d>0.45||frame.reset){
      step(frame,time,0,true);lastTime=time;
    }else if(d>0.001){
      const count=Math.min(4,Math.max(1,Math.ceil(d/0.044)));
      for(let i=1;i<=count;i++)step(frame,lastTime+d*i/count,d/count,false);
      lastTime=time;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,canvas.width,canvas.height);
    gl.useProgram(display);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,targets[read].texture);
    gl.uniform1i(du.pigments,0);
    for(let i=0;i<4;i++)gl.uniform3fv(du['palette'+i],palette[i]);
    gl.uniform1f(du.time,time);gl.uniform1f(du.aspect,aspect);gl.uniform1f(du.seed,seed);
    gl.uniform1f(du.brightness,s.light/100);gl.uniform1f(du.tint,s.sceneTint/100);
    gl.uniform1f(du.bloom,s.bloom/100);gl.uniform1f(du.grain,s.grain/100);gl.uniform1f(du.flakeScale,s.flakes/100);
    gl.uniform1f(du.sparkle,s.sparkle/100);gl.uniform1f(du.beat,beat);gl.uniform1f(du.transparent,transparent?1:0);
    gl.uniform1f(du.cameraAngle,camera.angle);gl.uniform1f(du.cameraZoom,camera.zoom);
    gl.uniform1f(du.cameraPitch,camera.pitch);gl.uniform2fv(du.cameraPan,camera.pan);
    gl.uniform1f(du.focus,s.focus/100);gl.uniform1f(du.aperture,s.aperture/100);gl.uniform1f(du.quality,quality/2);
    gl.drawArrays(gl.TRIANGLES,0,3);
    canvas.dataset.rendererPainted='true';
    return true;
  }
  return {render,dispose:destroy};
}

/** A distinct low-cost Canvas2D fallback is used only when WebGL2 cannot render.
 * It preserves pigment motion, mica sparkle and readable lyrics, not exact GPU parity.
 */
export function reducedPigments(canvas){
  const g=canvas.getContext('2d',{alpha:true});if(!g)throw Error('sandglint_canvas2d_unavailable');
  let baseSeed=1,particles=[];
  const rand=()=>{baseSeed=(Math.imul(baseSeed,1664525)+1013904223)>>>0;return baseSeed/4294967296;};
  function seedField(seed,count){
    baseSeed=Math.floor(1+seed*19999999);particles=Array.from({length:count},()=>{
      return [rand(),rand(),rand(),rand()];
    });
  }
  const color=(c,a)=>'rgba('+c.map(v=>Math.round(v*255)).join(',')+','+a+')';
  return {render(frame){
    const {time,tint,palette,settings:s,transparent,quality,seed}=frame;
    const w=canvas.width,h=canvas.height;if(!w||!h)return false;
    const count=quality===0?850:quality===2?2200:1400;
    if(particles.length!==count)seedField(seed,count);
    g.clearRect(0,0,w,h);
    if(!transparent){
      g.fillStyle='#060a17';g.fillRect(0,0,w,h);
      for(let i=0;i<4;i++){
        const cx=w*(0.14+0.25*i+0.07*Math.sin(time*0.19*s.speed/100+i*1.3));
        const cy=h*(0.45+0.18*Math.sin(time*0.16-i));
        const r=Math.max(w,h)*0.58,grad=g.createRadialGradient(cx,cy,0,cx,cy,r);
        grad.addColorStop(0,color(palette[i],0.40*s.light/100*s.sceneTint/100));
        grad.addColorStop(0.36,color(palette[i],0.12*s.ink/100));
        grad.addColorStop(1,color(palette[i],0));
        g.fillStyle=grad;g.fillRect(0,0,w,h);
      }
    }
    const flow=Number(s.flow),speed=s.speed/100,scale=Math.max(0.55,Math.min(2,w/700))*s.flakes/100;
    const angle=frame.camera.angle,c=Math.cos(angle),n=Math.sin(angle);
    g.save();g.translate(w/2,h/2);g.rotate(angle);g.scale(frame.camera.zoom,frame.camera.zoom*frame.camera.pitch);
    g.translate(-w/2,-h/2);
    for(let i=0;i<particles.length;i++){
      const [u,v,a,b]=particles[i],drift=time*0.008*speed;
      const x=((u+Math.sin(v*7+time*0.27)*0.06*speed+(flow===2?drift:drift*0.35))%1+1)%1*w;
      const y=((v+Math.cos(u*7-time*0.21)*0.05*speed+(flow===1?-drift:(flow===3?drift:0)))%1+1)%1*h;
      const sparkle=0.22+0.78*Math.pow(0.5+0.5*Math.sin(time*(0.7+b)+a*22),6);
      const alpha=(0.16+0.6*sparkle)*(0.78+frame.beat*0.22);
      const pc=palette[Math.min(3,Math.floor(u*4))];
      g.fillStyle=color(pc.map(vv=>vv*0.7+sparkle*0.30),Math.max(.02,Math.min(.94,alpha)));
      const radius=(0.32+2.1*Math.pow(b,3))*scale;
      g.beginPath();g.moveTo(x-radius,y);g.lineTo(x,y-radius*0.75);g.lineTo(x+radius,y);g.lineTo(x,y+radius*0.90);g.closePath();g.fill();
    }
    g.restore();canvas.dataset.rendererPainted='true';return true;
  },dispose(){particles=[];}};
}
