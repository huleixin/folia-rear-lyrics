// SPDX-License-Identifier: AGPL-3.0-only
// Original Tingyu fluid-and-microflake implementation. No Shadertoy or Zilux2 shader source.
// Fullscreen triangle: no vertex buffers, no external textures or host-specific APIs.
export const fullscreen = `#version 300 es
precision highp float;
out vec2 uv;
void main(){
  vec2 position=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
  uv=position;
  gl_Position=vec4(position*2.0-1.0,0.0,1.0);
}`;

// Advect four dye concentrations at a lower resolution than the physical viewport.
// The bounded analytic curl field is computed from a stream function in texture coordinates.
// One ping-pong RGBA8 texture pair works even without float-buffer extensions.
export const transport = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 outColor;
uniform sampler2D previous;
uniform float time,delta,aspect,seed,speed,persistence,ink,swirl,beat,resetField;
uniform int flow;
uniform vec2 brush;
vec2 streamVelocity(vec2 p, float t){
  vec2 z=p*vec2(aspect,1.0);
  float a=5.1*z.x+3.2*z.y+0.34*t+seed;
  float b=2.8*z.x-6.7*z.y-0.21*t+0.4*seed;
  float c=7.3*z.x+1.6*z.y+0.16*t;
  vec2 v=vec2(3.2*cos(a)-2.68*cos(b)+0.56*cos(c),-5.1*cos(a)-1.12*cos(b)-2.555*cos(c))*0.006;
  vec2 d=z-(brush-vec2(0.5))*vec2(aspect,1.0);
  v+=vec2(-d.y,d.x)*exp(-dot(d,d)*8.0)*(0.11+0.35*beat)*swirl;
  if(flow==1)v.y+=0.05;
  else if(flow==2)v.x+=0.06;
  else if(flow==3)v.y-=0.05;
  else if(flow==4)v+=vec2(-z.y,z.x)*0.09;
  else v+=vec2(sin(t*0.17),cos(t*0.13))*0.022;
  return v/vec2(aspect,1.0);
}
vec4 pouredPaint(vec2 p,float t){
  vec2 z=(p-0.5)*vec2(aspect,1.0);
  float turn=0.37+0.14*sin(t*0.13+seed);
  z=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*z;
  float broad=z.x+0.19*sin(z.y*6.1+t*0.21)+0.09*sin(z.y*10.2-z.x*3.4);
  float fold=z.y+0.12*sin(4.8*z.x+seed)+0.07*cos(z.x*6.0+t*0.13);
  float ochre=exp(-pow((broad+0.53+0.16*sin(8.2*fold))*3.4,2.0));
  float jade=exp(-pow((broad+0.13+0.12*cos(7.0*fold))*3.7,2.0));
  float ultramarine=exp(-pow((broad-0.52+0.1*sin(4.5*fold))*3.4,2.0));
  float violet=exp(-pow((broad-0.12-0.11*sin(6.2*fold))*4.3,2.0));
  // Cross ripples in the pigment, sampled again by the optical pass.
  float veins=0.6+0.25*cos(26.0*broad+2.2*sin(7.0*fold))+0.15*cos(49.0*broad-7.4*fold);
  float pooling=0.69+0.31*cos(fold*3.2+sin(broad*6.1)+t*0.09);
  return clamp(vec4(ochre,jade,ultramarine,violet)*(0.42+0.58*veins)*pooling,0.0,1.0);
}
void main(){
  vec2 p=uv;
  vec2 centered=p-0.5;
  vec4 source=pouredPaint(p,time);
  float distanceToBrush=length((p-brush)*vec2(aspect,1.0));
  float injection=exp(-distanceToBrush*distanceToBrush*65.0)*beat;
  source=mix(source,max(source,vec4(0.5,0.27,0.12,0.44)),injection*0.45);
  if(resetField>0.5){outColor=source;return;}
  vec2 v=streamVelocity(centered,time)*speed;
  vec2 mid=centered-0.5*delta*v;
  vec2 q=p-delta*speed*streamVelocity(mid,time);
  q=clamp(q,vec2(0.001),vec2(0.999));
  vec4 carried=texture(previous,q);
  // Refresh pigment slowly rather than letting the advection wash the screen clear.
  float replenish=clamp(delta*(0.13+1.2/max(5.0,persistence))*ink,0.0,0.18);
  vec4 target=mix(carried,source,replenish);
  float decay=exp(-delta/max(persistence,5.0)*0.2);
  outColor=clamp(target*decay+source*injection*min(delta*0.36,0.04),0.0,1.0);
}`;

// Optical pass: independent stochastic microfacets, reflection lobe and depth focus.
// Rotating asymmetrical flake normals reflect a moving light source and pigment color.
// Two granular scales retain the dark glitter texture rather than smoothed flat blobs.
export const optics = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 outColor;
uniform sampler2D pigments;
uniform vec3 palette0,palette1,palette2,palette3;
uniform float time,aspect,seed,brightness,tint,bloom,grain,flakeScale,sparkle,beat,transparent;
uniform float cameraAngle,cameraZoom,cameraPitch,focus,aperture,quality;
uniform vec2 cameraPan;
float hash21(vec2 p){
  p=fract(p*vec2(0.14731,0.10317));
  p+=dot(p.yx,p+29.35);
  return fract((p.x*1.27+p.y)*p.y);
}
vec2 hash22(vec2 p){return vec2(hash21(p+vec2(11.17,13.01)),hash21(p+vec2(57.23,-29.31)));}
vec3 tintOf(vec4 v){
  vec4 power=pow(max(v,0.0),vec4(1.6));
  float energy=dot(power,vec4(1.0));
  return (palette0*power.r+palette1*power.g+palette2*power.b+palette3*power.a)/max(energy,0.12);
}
vec3 reflectFlake(vec2 field,float density,float scale,vec3 pigment,float abundance,float layer,out float alpha){
  vec2 scaled=field*density;
  vec2 id=floor(scaled);
  vec2 rnd=hash22(id+vec2(seed*23.0,layer*83.1));
  vec2 cell=fract(scaled)-0.5-(rnd-0.5)*0.64;
  float roll=6.2831853*hash21(id+layer*111.0);
  mat2 orientation=mat2(cos(roll),sin(roll),-sin(roll),cos(roll));
  vec2 f=orientation*cell;
  // Slightly unequal facets approximate irregular reflective mica platelet silhouettes.
  float radius=(0.07+0.20*pow(rnd.x,2.4))*scale;
  float focusDistance=abs(rnd.y-0.5-focus*0.31);
  float blur=min(0.15,focusDistance*aperture*0.14);
  float distanceToFacet=max(abs(f.x)*0.82+abs(f.y)*0.53,abs(f.y)*1.03);
  float extent=max(0.01,0.032+blur);
  float shape=1.0-smoothstep(radius-extent,radius+extent,distanceToFacet);
  float present=step(rnd.y,clamp(abundance,0.0,1.0));
  float phase=roll+time*(0.19+0.45*rnd.y)+0.8*sin(field.x*8.0+time*0.21);
  vec3 normal=normalize(vec3(cos(phase)*0.49,sin(phase+layer)*0.46,0.44+0.51*rnd.x));
  vec3 halfVector=normalize(vec3(0.27+0.16*sin(time*0.25),0.23+0.19*cos(time*0.17),1.0));
  float reflection=pow(max(0.0,dot(normal,halfVector)),16.0);
  float shine=(0.20+reflection*(1.0+bloom*0.55))*exp(-abs(sparkle)*0.14);
  shine*=1.0+max(0.0,sparkle)*0.65*reflection+beat*0.4;
  // Sparse larger platinum-like flakes show a color-tinted edge and white specular face.
  float white=pow(reflection,0.7)*step(0.78,rnd.x)*0.86;
  vec3 metal=mix(mix(pigment,vec3(0.83,0.92,1.0),0.20),vec3(1.0,0.98,0.90),white);
  alpha=shape*present*clamp(shine,0.0,1.0)*(1.0-blur*0.9);
  return metal*alpha;
}
void main(){
  vec2 screen=(uv-0.5)*vec2(aspect,1.0);
  float c=cos(cameraAngle),s=sin(cameraAngle);
  vec2 field=mat2(c,s,-s,c)*screen;
  field.y/=max(0.42,cameraPitch);
  field/=max(0.55,cameraZoom);
  field+=cameraPan;
  vec2 sampleUv=field/vec2(aspect,1.0)+0.5;
  // Mirror bounds rather than rescale a safe-area background or expose a black strip.
  sampleUv=1.0-abs(mod(sampleUv,2.0)-1.0);
  vec4 dye=texture(pigments,sampleUv);
  float saturation=clamp(dot(dye,vec4(1.0))*0.9,0.0,1.0);
  vec3 pigment=tintOf(dye);
  pigment=mix(vec3(0.18,0.21,0.29),pigment,0.32+tint*0.68);
  float glow=max(0.03,pow(saturation,1.42));
  vec3 base=vec3(0.018,0.025,0.047)+pigment*glow*0.39*brightness;
  // Slight shear of the flake lattice by the sampled fluids keeps the granules within folds.
  vec2 granuleField=field+vec2(dye.r-dye.b,dye.g-dye.a)*0.037;
  float a,b;
  vec3 fine=reflectFlake(granuleField,205.0+quality*95.0,flakeScale*1.28,pigment,0.20+saturation*0.78,0.0,a);
  vec3 coarse=reflectFlake(granuleField+vec2(0.017,-0.038),92.0+quality*34.0,flakeScale*1.12,pigment,0.065+saturation*0.27,1.0,b);
  float speck=hash21(gl_FragCoord.xy+seed*91.2)-0.5;
  vec3 color=base+(fine*1.0+coarse*1.27)*brightness;
  color+=pigment*glow*(bloom*0.052)+vec3(speck*0.024*grain);
  // Film-like edge light falloff is continuous across the entire physical canvas.
  float vignette=1.0-0.5*smoothstep(0.26,1.15,length(screen));
  color=max(vec3(0.0),color*vignette);
  if(transparent>0.5){
    float opacity=min(0.85,(a*0.68+b*0.92)*0.75);
    vec3 rgb=clamp((fine+coarse)/max(a+b,0.001),vec3(0.0),vec3(1.0));
    outColor=vec4(rgb,opacity);
  }else outColor=vec4(clamp(color,0.0,1.0),1.0);
}`;
