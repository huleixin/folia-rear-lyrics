// SPDX-License-Identifier: AGPL-3.0
// Independent reviewed artwork and renderer; reference only: https://github.com/furry-maimai-fork/zilux2-folia @ 1e4e8d84a0eb7acb4b99fb6afc7a11b033f98561
// Isolated static factory; retain corresponding source and license in third_party/workshop-third-batch.
export function createStage(){
var ReviewedStage = (function(exports) {

Object.defineProperties(exports, { __esModule: { value: true }, [Symbol.toStringTag]: { value: 'Module' } });
// src/components/visualizer/workshop/thirdBatch/upstream/sandglint/stageMeta.mjs
	const schema = {
		"renderer": "sandglint-webgl2-v1",
		"license": "AGPL-3.0",
		"settings": [
			{
				"id": "transparentBackground",
				"type": "bool",
				"default": false
			},
			{
				"id": "entry",
				"type": "enum",
				"default": "0",
				"values": [
					"0",
					"1",
					"2",
					"3",
					"4",
					"5",
					"6",
					"7"
				]
			},
			{
				"id": "motion",
				"type": "number",
				"default": 100,
				"min": 0,
				"max": 150,
				"step": 5
			},
			{
				"id": "fade",
				"type": "number",
				"default": 500,
				"min": 0,
				"max": 800,
				"step": 20
			},
			{
				"id": "stretch",
				"type": "number",
				"default": 100,
				"min": 0,
				"max": 150,
				"step": 5
			},
			{
				"id": "elastic",
				"type": "number",
				"default": 100,
				"min": 0,
				"max": 200,
				"step": 5
			},
			{
				"id": "elasticSoft",
				"type": "number",
				"default": 80,
				"min": 0,
				"max": 100,
				"step": 5
			},
			{
				"id": "sentence",
				"type": "enum",
				"default": "1",
				"values": ["0", "1"]
			},
			{
				"id": "sentenceTilt",
				"type": "number",
				"default": 0,
				"min": 0,
				"max": 45,
				"step": 1
			},
			{
				"id": "sentenceTime",
				"type": "number",
				"default": 2200,
				"min": 800,
				"max": 4500,
				"step": 100
			},
			{
				"id": "release",
				"type": "enum",
				"default": "0",
				"values": ["0", "1"]
			},
			{
				"id": "hold",
				"type": "number",
				"default": 1550,
				"min": 0,
				"max": 3200,
				"step": 50
			},
			{
				"id": "dissolve",
				"type": "number",
				"default": 1600,
				"min": 400,
				"max": 3500,
				"step": 50
			},
			{
				"id": "fresh",
				"type": "number",
				"default": 100,
				"min": 0,
				"max": 180,
				"step": 5
			},
			{
				"id": "swirl",
				"type": "number",
				"default": 35,
				"min": 0,
				"max": 200,
				"step": 5
			},
			{
				"id": "showLyrics",
				"type": "enum",
				"default": "1",
				"values": ["0", "1"]
			},
			{
				"id": "placement",
				"type": "enum",
				"default": "0",
				"values": [
					"0",
					"1",
					"2",
					"3"
				]
			},
			{
				"id": "size",
				"type": "number",
				"default": 94,
				"min": 45,
				"max": 155,
				"step": 1
			},
			{
				"id": "tracking",
				"type": "number",
				"default": 4,
				"min": 0,
				"max": 14,
				"step": 1
			},
			{
				"id": "spacing",
				"type": "number",
				"default": 100,
				"min": 30,
				"max": 220,
				"step": 5
			},
			{
				"id": "rows",
				"type": "number",
				"default": 99,
				"min": 85,
				"max": 160,
				"step": 1
			},
			{
				"id": "width",
				"type": "number",
				"default": 79,
				"min": 40,
				"max": 93,
				"step": 1
			},
			{
				"id": "height",
				"type": "number",
				"default": 46,
				"min": 18,
				"max": 78,
				"step": 1
			},
			{
				"id": "shadow",
				"type": "number",
				"default": 18,
				"min": 0,
				"max": 100,
				"step": 2
			},
			{
				"id": "bevel",
				"type": "number",
				"default": 30,
				"min": 0,
				"max": 100,
				"step": 5
			},
			{
				"id": "tint",
				"type": "number",
				"default": 34,
				"min": 0,
				"max": 100,
				"step": 2
			},
			{
				"id": "followCover",
				"type": "enum",
				"default": "0",
				"values": ["0", "1"]
			},
			{
				"id": "palette",
				"type": "enum",
				"default": "0",
				"values": [
					"0",
					"1",
					"2",
					"3",
					"4",
					"5"
				]
			},
			{
				"id": "sceneTint",
				"type": "number",
				"default": 65,
				"min": 0,
				"max": 100,
				"step": 5
			},
			{
				"id": "light",
				"type": "number",
				"default": 90,
				"min": 20,
				"max": 160,
				"step": 5
			},
			{
				"id": "bloom",
				"type": "number",
				"default": 90,
				"min": 0,
				"max": 180,
				"step": 5
			},
			{
				"id": "grain",
				"type": "number",
				"default": 55,
				"min": 0,
				"max": 150,
				"step": 5
			},
			{
				"id": "quality",
				"type": "enum",
				"default": "1",
				"values": [
					"0",
					"1",
					"2"
				]
			},
			{
				"id": "flow",
				"type": "enum",
				"default": "0",
				"values": [
					"0",
					"1",
					"2",
					"3",
					"4"
				]
			},
			{
				"id": "speed",
				"type": "number",
				"default": 100,
				"min": 0,
				"max": 180,
				"step": 5
			},
			{
				"id": "persistence",
				"type": "number",
				"default": 45,
				"min": 5,
				"max": 100,
				"step": 5
			},
			{
				"id": "ink",
				"type": "number",
				"default": 100,
				"min": 0,
				"max": 180,
				"step": 5
			},
			{
				"id": "flakes",
				"type": "number",
				"default": 85,
				"min": 40,
				"max": 170,
				"step": 5
			},
			{
				"id": "sparkle",
				"type": "number",
				"default": 35,
				"min": -150,
				"max": 150,
				"step": 5
			},
			{
				"id": "cameraMode",
				"type": "enum",
				"default": "1",
				"values": ["0", "1"]
			},
			{
				"id": "yaw",
				"type": "number",
				"default": -1,
				"min": -180,
				"max": 180,
				"step": 1
			},
			{
				"id": "tilt",
				"type": "number",
				"default": 88,
				"min": 27,
				"max": 88,
				"step": 1
			},
			{
				"id": "zoom",
				"type": "number",
				"default": 100,
				"min": 50,
				"max": 260,
				"step": 1
			},
			{
				"id": "panX",
				"type": "number",
				"default": 0,
				"min": -300,
				"max": 300,
				"step": 1
			},
			{
				"id": "panY",
				"type": "number",
				"default": 0,
				"min": -300,
				"max": 300,
				"step": 1
			},
			{
				"id": "camFollow",
				"type": "number",
				"default": 150,
				"min": 0,
				"max": 150,
				"step": 5
			},
			{
				"id": "camSwing",
				"type": "number",
				"default": 8,
				"min": 0,
				"max": 25,
				"step": .5
			},
			{
				"id": "camNod",
				"type": "number",
				"default": 4,
				"min": 0,
				"max": 18,
				"step": .5
			},
			{
				"id": "camRoll",
				"type": "number",
				"default": 2.5,
				"min": 0,
				"max": 10,
				"step": .5
			},
			{
				"id": "camSwell",
				"type": "number",
				"default": 7,
				"min": 0,
				"max": 15,
				"step": .5
			},
			{
				"id": "camRelax",
				"type": "number",
				"default": 6,
				"min": 0,
				"max": 15,
				"step": .5
			},
			{
				"id": "camKick",
				"type": "number",
				"default": 45,
				"min": 0,
				"max": 120,
				"step": 5
			},
			{
				"id": "focus",
				"type": "number",
				"default": 0,
				"min": -100,
				"max": 100,
				"step": 1
			},
			{
				"id": "aperture",
				"type": "number",
				"default": 80,
				"min": 0,
				"max": 180,
				"step": 5
			}
		]
	};
	const defaults = Object.freeze(Object.fromEntries(schema.settings.map((x) => [x.id, x.default])));

// src/components/visualizer/workshop/thirdBatch/upstream/sandglint/shaders.mjs
	const fullscreen = `#version 300 es
precision highp float;
out vec2 uv;
void main(){
  vec2 position=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
  uv=position;
  gl_Position=vec4(position*2.0-1.0,0.0,1.0);
}`;
	const transport = `#version 300 es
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
	const optics = `#version 300 es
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

// src/components/visualizer/workshop/thirdBatch/upstream/sandglint/pigments.mjs
	const compile = (gl, type, source) => {
		const shader = gl.createShader(type);
		if (!shader) throw Error("sandglint_shader_allocation_failed");
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
			const log = gl.getShaderInfoLog(shader);
			gl.deleteShader(shader);
			throw Error("sandglint_shader_compile: " + log);
		}
		return shader;
	};
	function makeProgram(gl, code) {
		const vertex = compile(gl, gl.VERTEX_SHADER, fullscreen);
		let fragment, program;
		try {
			fragment = compile(gl, gl.FRAGMENT_SHADER, code);
			program = gl.createProgram();
			if (!program) throw Error("sandglint_program_allocation_failed");
			gl.attachShader(program, vertex);
			gl.attachShader(program, fragment);
			gl.linkProgram(program);
			if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error("sandglint_shader_link: " + gl.getProgramInfoLog(program));
			return program;
		} catch (error) {
			if (program) gl.deleteProgram(program);
			throw error;
		} finally {
			gl.deleteShader(vertex);
			if (fragment) gl.deleteShader(fragment);
		}
	}
	function locs(gl, program, names) {
		return Object.fromEntries(names.map((name) => [name, gl.getUniformLocation(program, name)]));
	}
	function bufferTexture(gl, width, height) {
		const texture = gl.createTexture();
		if (!texture) throw Error("sandglint_texture_allocation_failed");
		gl.bindTexture(gl.TEXTURE_2D, texture);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
		const framebuffer = gl.createFramebuffer();
		if (!framebuffer) {
			gl.deleteTexture(texture);
			throw Error("sandglint_framebuffer_allocation_failed");
		}
		gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
		const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		if (!complete) {
			gl.deleteTexture(texture);
			gl.deleteFramebuffer(framebuffer);
			throw Error("sandglint_incomplete_framebuffer");
		}
		return {
			texture,
			framebuffer
		};
	}
	function pigmentField(canvas) {
		const gl = canvas.getContext("webgl2", {
			alpha: true,
			antialias: false,
			depth: false,
			stencil: false,
			premultipliedAlpha: false,
			preserveDrawingBuffer: false,
			powerPreference: "low-power"
		});
		if (!gl) throw Error("sandglint_webgl2_unavailable");
		let simulation, display, vao, targets = [], sw = 0, sh = 0, read = 0, lastTime = null, dead = false;
		const removeTargets = () => {
			for (const item of targets) {
				gl.deleteFramebuffer(item.framebuffer);
				gl.deleteTexture(item.texture);
			}
			targets = [];
		};
		const destroy = () => {
			if (dead) return;
			dead = true;
			removeTargets();
			if (simulation) gl.deleteProgram(simulation);
			if (display) gl.deleteProgram(display);
			if (vao) gl.deleteVertexArray(vao);
			if (!gl.isContextLost()) gl.getExtension("WEBGL_lose_context")?.loseContext();
		};
		try {
			simulation = makeProgram(gl, transport);
			display = makeProgram(gl, optics);
			vao = gl.createVertexArray();
			if (!vao) throw Error("sandglint_vao_allocation_failed");
			gl.bindVertexArray(vao);
			gl.disable(gl.DEPTH_TEST);
			gl.disable(gl.BLEND);
			gl.disable(gl.CULL_FACE);
		} catch (error) {
			destroy();
			throw error;
		}
		const uu = locs(gl, simulation, [
			"previous",
			"time",
			"delta",
			"aspect",
			"seed",
			"speed",
			"persistence",
			"ink",
			"swirl",
			"beat",
			"resetField",
			"flow",
			"brush"
		]);
		const du = locs(gl, display, [
			"pigments",
			"palette0",
			"palette1",
			"palette2",
			"palette3",
			"time",
			"aspect",
			"seed",
			"brightness",
			"tint",
			"bloom",
			"grain",
			"flakeScale",
			"sparkle",
			"beat",
			"transparent",
			"cameraAngle",
			"cameraZoom",
			"cameraPitch",
			"focus",
			"aperture",
			"quality",
			"cameraPan"
		]);
		const size = (width, height, quality) => {
			if (dead) return;
			const bound = [
				160,
				252,
				336
			][quality] ?? 252, aspect = width / Math.max(1, height);
			const w = Math.max(48, Math.round(bound * Math.min(1, aspect))), h = Math.max(48, Math.round(bound * Math.min(1, 1 / aspect)));
			if (w === sw && h === sh && targets.length === 2) return;
			removeTargets();
			sw = w;
			sh = h;
			try {
				targets.push(bufferTexture(gl, sw, sh));
				targets.push(bufferTexture(gl, sw, sh));
			} catch (error) {
				removeTargets();
				throw error;
			}
			read = 0;
			lastTime = null;
		};
		const step = (frame, t, delta, reset) => {
			const { settings: s, seed, aspect, beat, brush } = frame;
			gl.useProgram(simulation);
			gl.viewport(0, 0, sw, sh);
			gl.bindFramebuffer(gl.FRAMEBUFFER, targets[1 - read].framebuffer);
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, targets[read].texture);
			gl.uniform1i(uu.previous, 0);
			gl.uniform1f(uu.time, t);
			gl.uniform1f(uu.delta, delta);
			gl.uniform1f(uu.aspect, aspect);
			gl.uniform1f(uu.seed, seed);
			gl.uniform1f(uu.speed, s.speed / 100);
			gl.uniform1f(uu.persistence, s.persistence);
			gl.uniform1f(uu.ink, s.ink / 100);
			gl.uniform1f(uu.swirl, s.swirl / 100);
			gl.uniform1f(uu.beat, beat);
			gl.uniform1f(uu.resetField, reset ? 1 : 0);
			gl.uniform1i(uu.flow, Number(s.flow));
			gl.uniform2fv(uu.brush, brush);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
			read = 1 - read;
		};
		/** Use the authoritative lyric time; seek/track/resize resets are deterministic and bounded. */
		function render(frame) {
			if (dead || gl.isContextLost()) return false;
			const { settings: s, time, aspect, seed, beat, brush, palette, camera, transparent, quality } = frame;
			size(canvas.width, canvas.height, quality);
			gl.bindVertexArray(vao);
			const d = lastTime == null ? 0 : time - lastTime;
			if (lastTime == null || d < 0 || d > .45 || frame.reset) {
				step(frame, time, 0, true);
				lastTime = time;
			} else if (d > .001) {
				const count = Math.min(4, Math.max(1, Math.ceil(d / .044)));
				for (let i = 1; i <= count; i++) step(frame, lastTime + d * i / count, d / count, false);
				lastTime = time;
			}
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.useProgram(display);
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, targets[read].texture);
			gl.uniform1i(du.pigments, 0);
			for (let i = 0; i < 4; i++) gl.uniform3fv(du["palette" + i], palette[i]);
			gl.uniform1f(du.time, time);
			gl.uniform1f(du.aspect, aspect);
			gl.uniform1f(du.seed, seed);
			gl.uniform1f(du.brightness, s.light / 100);
			gl.uniform1f(du.tint, s.sceneTint / 100);
			gl.uniform1f(du.bloom, s.bloom / 100);
			gl.uniform1f(du.grain, s.grain / 100);
			gl.uniform1f(du.flakeScale, s.flakes / 100);
			gl.uniform1f(du.sparkle, s.sparkle / 100);
			gl.uniform1f(du.beat, beat);
			gl.uniform1f(du.transparent, transparent ? 1 : 0);
			gl.uniform1f(du.cameraAngle, camera.angle);
			gl.uniform1f(du.cameraZoom, camera.zoom);
			gl.uniform1f(du.cameraPitch, camera.pitch);
			gl.uniform2fv(du.cameraPan, camera.pan);
			gl.uniform1f(du.focus, s.focus / 100);
			gl.uniform1f(du.aperture, s.aperture / 100);
			gl.uniform1f(du.quality, quality / 2);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
			canvas.dataset.rendererPainted = "true";
			return true;
		}
		return {
			render,
			dispose: destroy
		};
	}
	/** A distinct low-cost Canvas2D fallback is used only when WebGL2 cannot render.
	* It preserves pigment motion, mica sparkle and readable lyrics, not exact GPU parity.
	*/
	function reducedPigments(canvas) {
		const g = canvas.getContext("2d", { alpha: true });
		if (!g) throw Error("sandglint_canvas2d_unavailable");
		let baseSeed = 1, particles = [];
		const rand = () => {
			baseSeed = Math.imul(baseSeed, 1664525) + 1013904223 >>> 0;
			return baseSeed / 4294967296;
		};
		function seedField(seed, count) {
			baseSeed = Math.floor(1 + seed * 19999999);
			particles = Array.from({ length: count }, () => {
				return [
					rand(),
					rand(),
					rand(),
					rand()
				];
			});
		}
		const color = (c, a) => "rgba(" + c.map((v) => Math.round(v * 255)).join(",") + "," + a + ")";
		return {
			render(frame) {
				const { time, tint, palette, settings: s, transparent, quality, seed } = frame;
				const w = canvas.width, h = canvas.height;
				if (!w || !h) return false;
				const count = quality === 0 ? 850 : quality === 2 ? 2200 : 1400;
				if (particles.length !== count) seedField(seed, count);
				g.clearRect(0, 0, w, h);
				if (!transparent) {
					g.fillStyle = "#060a17";
					g.fillRect(0, 0, w, h);
					for (let i = 0; i < 4; i++) {
						const cx = w * (.14 + .25 * i + .07 * Math.sin(time * .19 * s.speed / 100 + i * 1.3));
						const cy = h * (.45 + .18 * Math.sin(time * .16 - i));
						const r = Math.max(w, h) * .58, grad = g.createRadialGradient(cx, cy, 0, cx, cy, r);
						grad.addColorStop(0, color(palette[i], .4 * s.light / 100 * s.sceneTint / 100));
						grad.addColorStop(.36, color(palette[i], .12 * s.ink / 100));
						grad.addColorStop(1, color(palette[i], 0));
						g.fillStyle = grad;
						g.fillRect(0, 0, w, h);
					}
				}
				const flow = Number(s.flow), speed = s.speed / 100, scale = Math.max(.55, Math.min(2, w / 700)) * s.flakes / 100, angle = frame.camera.angle;
				g.save();
				g.translate(w / 2, h / 2);
				g.rotate(angle);
				g.scale(frame.camera.zoom, frame.camera.zoom * frame.camera.pitch);
				g.translate(-w / 2, -h / 2);
				for (let i = 0; i < particles.length; i++) {
					const [u, v, a, b] = particles[i], drift = time * .008 * speed;
					const x = ((u + Math.sin(v * 7 + time * .27) * .06 * speed + (flow === 2 ? drift : drift * .35)) % 1 + 1) % 1 * w;
					const y = ((v + Math.cos(u * 7 - time * .21) * .05 * speed + (flow === 1 ? -drift : flow === 3 ? drift : 0)) % 1 + 1) % 1 * h;
					const sparkle = .22 + .78 * Math.pow(.5 + .5 * Math.sin(time * (.7 + b) + a * 22), 6);
					const alpha = (.16 + .6 * sparkle) * (.78 + frame.beat * .22);
					const pc = palette[Math.min(3, Math.floor(u * 4))];
					g.fillStyle = color(pc.map((vv) => vv * .7 + sparkle * .3), Math.max(.02, Math.min(.94, alpha)));
					const radius = (.32 + 2.1 * Math.pow(b, 3)) * scale;
					g.beginPath();
					g.moveTo(x - radius, y);
					g.lineTo(x, y - radius * .75);
					g.lineTo(x + radius, y);
					g.lineTo(x, y + radius * .9);
					g.closePath();
					g.fill();
				}
				g.restore();
				canvas.dataset.rendererPainted = "true";
				return true;
			},
			dispose() {
				particles = [];
			}
		};
	}

// src/components/visualizer/workshop/thirdBatch/upstream/sandglint/stageMath.mjs
	const clamp = (v, lo, hi) => Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo;
	const lerp = (a, b, t) => a + (b - a) * clamp(t, 0, 1);
	const hashText = (value) => {
		let h = 2166136261;
		for (const c of String(value ?? "")) {
			h ^= c.codePointAt(0);
			h = Math.imul(h, 16777619);
		}
		return (h >>> 0) / 4294967296;
	};
	const hexRgb = (value) => {
		let hex = String(value ?? "").trim();
		if (/^#[0-9a-f]{3}$/i.test(hex)) hex = "#" + [...hex.slice(1)].map((c) => c + c).join("");
		if (!/^#[0-9a-f]{6}$/i.test(hex)) return null;
		return [
			1,
			3,
			5
		].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
	};
	const rgba = (rgb, a) => "rgba(" + rgb.map((v) => Math.round(clamp(v, 0, 1) * 255)).join(",") + "," + clamp(a, 0, 1) + ")";
	const COLORS = [
		[
			"#b9743b",
			"#36bb8a",
			"#3859de",
			"#854edb"
		],
		[
			"#c88731",
			"#ebc56c",
			"#c25032",
			"#f3dfa3"
		],
		[
			"#4aafdf",
			"#7de4d9",
			"#516ae6",
			"#b1a9ec"
		],
		[
			"#ed7a9d",
			"#d98a64",
			"#a84cda",
			"#faa7ba"
		],
		[
			"#62bd90",
			"#318f9f",
			"#8bcf8c",
			"#88cfcd"
		],
		[
			"#b0b9c6",
			"#a0b2c7",
			"#d3d7db",
			"#c7bdde"
		]
	];
	const fixedPalette = (index) => (COLORS[Number(index)] ?? COLORS[0]).map(hexRgb);
	const tone = (x, shift) => x.map((v, i) => clamp(v * shift[i] + .06, 0, 1));
	const relatedColors = (rgb) => [
		tone(rgb, [
			1.35,
			.83,
			.6
		]),
		tone([
			rgb[2],
			rgb[0],
			rgb[1]
		], [
			.76,
			1.2,
			.89
		]),
		tone([
			rgb[1],
			rgb[2],
			rgb[0]
		], [
			.64,
			.86,
			1.24
		]),
		tone(rgb, [
			.95,
			.54,
			1.31
		])
	];
	function colorSample(image, document) {
		try {
			const sample = document.createElement("canvas");
			sample.width = 36;
			sample.height = 36;
			const g = sample.getContext("2d", { willReadFrequently: true });
			if (!g) return null;
			g.drawImage(image, 0, 0, 36, 36);
			const bytes = g.getImageData(0, 0, 36, 36).data, bins = /* @__PURE__ */ new Map();
			for (let i = 0; i < bytes.length; i += 4) {
				if (bytes[i + 3] < 160) continue;
				const r = bytes[i] / 255, b = bytes[i + 2] / 255, gr = bytes[i + 1] / 255;
				const bright = .2126 * r + .7152 * gr + .0722 * b, sat = Math.max(r, gr, b) - Math.min(r, gr, b);
				if (bright < .07 || bright > .93 || sat < .07) continue;
				const k = Math.floor(r * 7) << 6 | Math.floor(gr * 7) << 3 | Math.floor(b * 7), o = bins.get(k) ?? [
					0,
					0,
					0,
					0
				];
				o[0] += r;
				o[1] += gr;
				o[2] += b;
				o[3]++;
				bins.set(k, o);
			}
			const ranked = [...bins.values()].sort((a, b) => b[3] - a[3]), chosen = [];
			for (const v of ranked) {
				const rgb = v.slice(0, 3).map((c) => c / v[3]);
				if (chosen.every((c) => c.reduce((n, x, i) => n + Math.abs(x - rgb[i]), 0) > .29)) chosen.push(tone(rgb, [
					1.22,
					1.22,
					1.22
				]));
				if (chosen.length === 4) break;
			}
			if (!chosen.length) return null;
			const fallback = relatedColors(chosen[0]);
			while (chosen.length < 4) chosen.push(fallback[chosen.length]);
			return chosen;
		} catch {
			return null;
		}
	}
	function viewCamera(settings, time, line, index, brush, beat, compact, staticMode) {
		const s = settings, rad = Math.PI / 180, follow = s.cameraMode === "1" && !staticMode;
		const active = !!line && time >= line.startTime && time <= line.endTime;
		const age = active ? Math.max(0, time - line.startTime) : 0;
		const fraction = active ? clamp(age / Math.max(.05, line.endTime - line.startTime), 0, 1) : 0;
		const settle = active ? Math.exp(-age * 4.2) : 0;
		const swing = follow ? Math.sin(time * .28 + index * .4) * s.camSwing * rad : 0;
		const roll = follow ? Math.sin(time * .7 + index * .7) * s.camRoll * rad : 0;
		const nod = follow ? Math.cos(time * .44) * s.camNod * rad : 0;
		const kick = follow ? s.camKick / 100 * settle * (.07 + .045 * beat) : 0;
		const zoom = clamp(s.zoom / 100 * (1 + (follow ? (active ? s.camSwell / 100 * Math.sin(Math.PI * fraction) : -s.camRelax / 100) + kick : 0)), .5, 2.7);
		const aim = follow ? s.camFollow / 100 * (compact ? .05 : .18) : 0;
		const pan = [s.panX / 300 * .62 + (brush[0] - .5) * aim, s.panY / 300 * .62 + (brush[1] - .5) * aim];
		const pitch = clamp(Math.sin(s.tilt * rad + nod), .44, 1);
		return {
			angle: s.yaw * rad + swing + roll + kick * Math.sin(index * 2.8),
			zoom,
			pitch,
			pan,
			roll
		};
	}
	function latestLine(lines, time, hint, staticMode) {
		if (staticMode && lines[hint]) return hint;
		if (lines[hint] && time >= lines[hint].startTime && time <= lines[hint].endTime) return hint;
		let lo = 0, hi = lines.length - 1, found = -1;
		while (lo <= hi) {
			let middle = lo + hi >> 1;
			if (lines[middle].startTime <= time) {
				found = middle;
				lo = middle + 1;
			} else hi = middle - 1;
		}
		return found;
	}

// src/components/visualizer/workshop/thirdBatch/upstream/sandglint/lyrics.mjs
	const segmenter = typeof Intl.Segmenter === "function" ? new Intl.Segmenter(void 0, { granularity: "grapheme" }) : null;
	function graphemes(text) {
		if (segmenter) return Array.from(segmenter.segment(text), (v) => ({
			text: v.segment,
			offset: v.index
		}));
		let offset = 0;
		return Array.from(text, (v) => {
			const token = {
				text: v,
				offset
			};
			offset += v.length;
			return token;
		});
	}
	function keywordRanges(text, colors) {
		const ranges = [];
		if (!Array.isArray(colors)) return ranges;
		for (const entry of colors) {
			const needle = String(entry?.word ?? "").trim(), rgb = hexRgb(entry?.color);
			if (!needle || !rgb) continue;
			const source = text.toLocaleLowerCase(), target = needle.toLocaleLowerCase();
			let at = 0;
			while (at < text.length) {
				const start = source.indexOf(target, at);
				if (start < 0) break;
				const end = start + needle.length;
				at = end;
				if (/^[a-z0-9 ]+$/i.test(needle) && (/[a-z0-9]/i.test(source[start - 1] ?? "") || /[a-z0-9]/i.test(source[end] ?? ""))) continue;
				ranges.push({
					start,
					end,
					rgb
				});
			}
		}
		ranges.sort((a, b) => b.end - b.start - (a.end - a.start));
		return ranges;
	}
	function timedGlyphs(line, wordColors = []) {
		const text = String(line?.fullText ?? "").slice(0, 1024);
		const glyphs = graphemes(text), ranges = [];
		let cursor = 0;
		const start = Number.isFinite(line?.startTime) ? line.startTime : 0;
		const end = Math.max(start + .02, Number.isFinite(line?.endTime) ? line.endTime : start + 1);
		for (const word of line?.words ?? []) {
			const raw = String(word?.text ?? "");
			if (!raw.trim()) continue;
			let value = raw, position = text.indexOf(value, cursor);
			if (position < 0) {
				value = raw.trim();
				position = text.indexOf(value, cursor);
			}
			if (position < 0) continue;
			const from = clamp(Number.isFinite(word.startTime) ? word.startTime : start, start, end);
			const to = clamp(Number.isFinite(word.endTime) ? word.endTime : end, from, end);
			ranges.push({
				left: position,
				right: position + value.length,
				from,
				to
			});
			cursor = position + value.length;
		}
		const keywords = keywordRanges(text, wordColors);
		return glyphs.map((glyph, index) => {
			const match = ranges.find((r) => glyph.offset >= r.left && glyph.offset < r.right);
			let from = start, to = end;
			if (match) {
				const span = Math.max(1, match.right - match.left);
				from = lerp(match.from, match.to, (glyph.offset - match.left) / span);
				to = lerp(match.from, match.to, Math.min(1, (glyph.offset + glyph.text.length - match.left) / span));
			} else if (ranges.length) {
				const nearest = ranges.reduce((a, b) => Math.abs(a.right - glyph.offset) < Math.abs(b.left - glyph.offset) ? a : b);
				from = to = clamp(glyph.offset < nearest.left ? nearest.from : nearest.to, start, end);
			}
			return {
				...glyph,
				from,
				to: Math.max(from + .02, to),
				index,
				tint: keywords.find((k) => glyph.offset >= k.start && glyph.offset < k.end)?.rgb
			};
		});
	}
	function createLayout(g, line, style) {
		const { settings: s, w, h, font, weight, theme, scale, compact } = style;
		const glyphs = timedGlyphs(line, theme?.wordColors);
		if (!glyphs.length) return null;
		const maxW = Math.max(1, w * s.width / 100);
		let px = clamp(Math.min(w, h) * (compact ? .158 : .102) * s.size / 100 * scale, compact ? 12 : 10, 104);
		let arranged, step, rows;
		for (let pass = 0; pass < 9; pass++) {
			g.font = weight + " " + px + "px " + font;
			const tracking = px * s.tracking / 100;
			const measured = glyphs.map((c) => ({
				c,
				width: Math.max(px * .09, g.measureText(c.text).width) * (/^\s+$/u.test(c.text) ? s.spacing / 100 : 1) + tracking
			}));
			const totalWidth = measured.reduce((sum, v) => sum + v.width, 0);
			const targetRows = Math.ceil(totalWidth / maxW), balanced = targetRows > 1 ? Math.min(maxW, totalWidth / targetRows * 1.12) : maxW;
			let x = 0, row = [], rowWidth = 0;
			rows = [];
			const push = () => {
				rows.push({
					glyphs: row,
					width: rowWidth
				});
				row = [];
				rowWidth = 0;
				x = 0;
			};
			for (const { c, width } of measured) {
				const blank = /^\s+$/u.test(c.text);
				if (row.length && x + width > balanced) push();
				if (blank && !row.length) continue;
				row.push({
					...c,
					x: x + (width - tracking) * .5,
					w: width
				});
				x += width;
				rowWidth = x - tracking;
			}
			if (row.length) push();
			step = px * Math.max(.8, s.rows / 100) * 1.18;
			if (rows.length * step <= h * .72 || px <= 8) break;
			px = Math.max(7, px * .83);
		}
		if (!rows.length) return null;
		const total = rows.length * step, top = clamp(h * s.height / 100 - total / 2, px * .12, Math.max(px * .12, h - total - px * .12));
		arranged = rows.flatMap((row, rowIndex) => {
			const shift = Number(s.placement) === 2 ? w * .055 : Number(s.placement) === 3 ? w - row.width - w * .055 : Number(s.placement) === 0 ? clamp((w - row.width) / 2 + Math.sin(hashText(line.fullText) * 13 + rowIndex) * w * .09, w * .035, Math.max(w * .035, w - row.width - w * .035)) : (w - row.width) / 2;
			return row.glyphs.map((c) => ({
				...c,
				x: shift + c.x,
				y: top + rowIndex * step + px * .56
			}));
		});
		return {
			glyphs: arranged,
			px,
			step,
			rows: rows.length,
			centerY: top + total / 2,
			start: line.startTime,
			end: line.endTime
		};
	}
	function entrance(p, kind, s) {
		const motion = s.motion / 100, elastic = s.elastic / 100, soft = s.elasticSoft / 100;
		if (motion < .001 || p >= 1) return {
			dx: 0,
			dy: 0,
			sx: 1,
			sy: 1,
			roll: 0
		};
		const remain = 1 - p;
		const settle = 1 + Math.sin(p * Math.PI * (2.4 - soft * .6)) * Math.pow(remain, 2.4) * .14 * elastic * motion;
		const stretch = s.stretch / 100;
		switch (kind) {
			case 1: return {
				dx: 0,
				dy: -remain * .8 * motion,
				sx: settle + remain * .2 * stretch,
				sy: settle + remain * .32 * stretch,
				roll: 0
			};
			case 2: return {
				dx: -remain * .72 * motion,
				dy: 0,
				sx: settle - remain * .48 * stretch,
				sy: settle,
				roll: 0
			};
			case 3: return {
				dx: 0,
				dy: remain * .78 * motion,
				sx: settle,
				sy: settle + remain * .26 * stretch,
				roll: 0
			};
			case 4: return {
				dx: 0,
				dy: 0,
				sx: settle - remain * .5 * motion,
				sy: settle - remain * .5 * motion,
				roll: 0
			};
			case 5: return {
				dx: 0,
				dy: 0,
				sx: settle + remain * .3 * stretch,
				sy: settle - remain * .7 * motion,
				roll: 0
			};
			case 6: return {
				dx: remain * .5 * motion,
				dy: remain * .3 * motion,
				sx: settle,
				sy: settle,
				roll: remain * .43 * motion
			};
			case 7: return {
				dx: remain * .6 * motion,
				dy: remain * .5 * motion,
				sx: settle - remain * .35 * motion,
				sy: settle - remain * .35 * motion,
				roll: -remain * .7 * motion
			};
			default: return {
				dx: 0,
				dy: 0,
				sx: settle,
				sy: settle,
				roll: 0
			};
		}
	}
	const ease = (p) => 1 - Math.pow(1 - clamp(p, 0, 1), 3);
	function blend(a, b, x) {
		return a.map((v, i) => lerp(v, b[i], x));
	}
	function lyricPainter(canvas) {
		const g = canvas.getContext("2d", { alpha: true });
		if (!g) throw Error("sandglint_text_layer_unavailable");
		const layouts = /* @__PURE__ */ new Map();
		let stateKey = "";
		function getLayout(line, index, style, key) {
			if (key !== stateKey) {
				layouts.clear();
				stateKey = key;
			}
			if (!layouts.has(index)) {
				if (layouts.size > 7) layouts.delete(layouts.keys().next().value);
				layouts.set(index, createLayout(g, line, style));
			}
			return layouts.get(index);
		}
		function draw(layout, time, frame, alpha) {
			if (!layout || alpha <= 0) return;
			const { settings: s, palette, white, transparent, staticMode, index, camera, w, h } = frame;
			const age = Math.max(0, time - layout.start), songSeed = Math.floor(frame.seed * 1e5);
			clamp(age / Math.max(.03, layout.end - layout.start), 0, 1);
			const enterTime = clamp(age / (s.sentenceTime / 1e3), 0, 1);
			const enter = s.sentence === "1" && !staticMode ? Math.pow(1 - enterTime, 2) * .06 * s.motion / 100 : 0;
			const floating = s.cameraMode === "1" && !staticMode ? camera.roll * .33 : 0;
			const tilt = s.sentenceTilt * Math.PI / 180 * (index % 2 === 0 ? 1 : -1);
			const safeRot = clamp(tilt + floating + (Number(s.placement) === 0 ? .07 * Math.sin(index * 2.3) : 0), -.2, .2);
			const pad = layout.px * (Math.abs(safeRot) * 1.1 + enter);
			g.save();
			g.translate(w / 2, layout.centerY);
			g.rotate(safeRot);
			const perspective = 1 - .05 * Math.abs(Math.sin(camera.angle));
			const fit = Math.min(1, (w - 2 * Math.max(1, pad)) / Math.max(1, w), (h - 2 * Math.max(1, pad)) / Math.max(1, h));
			g.scale(Math.max(.68, fit) * perspective, Math.max(.68, fit) * (1 - enter));
			g.translate(-w / 2, -layout.centerY + enter * layout.px);
			g.font = frame.weight + " " + layout.px + "px " + frame.font;
			g.textAlign = "center";
			g.textBaseline = "middle";
			g.lineJoin = "round";
			const shade = [
				.18,
				.24,
				.31
			], silver = [
				.95,
				.98,
				1
			];
			for (const c of layout.glyphs) {
				if (/^\s+$/u.test(c.text)) continue;
				const progress = staticMode ? 1 : clamp((time - c.from) / Math.max(.04, c.to - c.from), 0, 1);
				const intro = s.fade === 0 ? 1 : ease((time - c.from) / (s.fade / 1e3));
				const since = time >= c.from ? staticMode ? 1 : ease((time - c.from) / Math.max(.12, s.fade / 1e3)) : 0;
				const kind = Number(s.entry) || 1 + (c.index + songSeed + index * 7) % 7;
				const e = staticMode ? entrance(1, kind, s) : entrance(time < c.from ? 1 : since, kind, s);
				const color = blend(silver, c.tint ?? palette[(Math.floor(c.index / 3) + index) % 4], s.tint / 100 * .6);
				const paintColor = blend(blend(white, shade, .36), color, .15 + .85 * progress);
				const tail = Math.max(0, time - (s.release === "0" ? c.to : layout.end) - s.hold / 1e3);
				const release = clamp(tail / (s.dissolve / 1e3), 0, 1);
				const ageAlpha = 1 - .3 * release;
				const reveal = time < c.from ? .47 : .62 + .38 * intro;
				const glint = (.06 + .17 * release) * (s.fresh / 100) * progress;
				let textAlpha = alpha * ageAlpha * reveal;
				if (staticMode) textAlpha = alpha;
				g.save();
				g.translate(c.x + e.dx * layout.px * .5, c.y + e.dy * layout.px * .5);
				g.rotate(e.roll);
				g.scale(clamp(e.sx, .52, 1.18), clamp(e.sy, .46, 1.3));
				g.globalAlpha = clamp(textAlpha, 0, 1);
				const border = transparent ? Math.max(1, layout.px * .065) : Math.max(.55, layout.px * .033);
				g.shadowColor = "rgba(0,0,0," + (.15 + .7 * s.shadow / 100) + ")";
				g.shadowBlur = layout.px * (.04 + .36 * s.shadow / 100);
				g.shadowOffsetY = layout.px * (.04 + .08 * s.shadow / 100);
				g.strokeStyle = transparent ? "rgba(0,0,0,0.92)" : "rgba(6,9,17,.72)";
				g.lineWidth = border;
				g.strokeText(c.text, 0, 0);
				g.shadowBlur = 0;
				g.shadowOffsetY = 0;
				if (s.bevel > 0) {
					g.fillStyle = rgba(blend(paintColor, [
						.2,
						.18,
						.25
					], .6), .72);
					g.fillText(c.text, layout.px * .035 * s.bevel / 100, layout.px * .09 * s.bevel / 100);
				}
				const metal = g.createLinearGradient(0, -layout.px * .48, 0, layout.px * .48);
				metal.addColorStop(0, rgba(blend(paintColor, [
					1,
					1,
					1
				], .2 + glint), 1));
				metal.addColorStop(.55, rgba(paintColor, 1));
				metal.addColorStop(1, rgba(blend(paintColor, [
					.37,
					.39,
					.5
				], .15 * s.bevel / 100), 1));
				g.fillStyle = metal;
				g.fillText(c.text, 0, 0);
				if (release > 0 && release < 1 && s.fresh > 0) {
					const count = 3;
					g.save();
					g.globalAlpha = alpha * (1 - release) * .65 * s.fresh / 180;
					g.fillStyle = rgba(color, 1);
					for (let k = 0; k < count; k++) {
						const phase = hashText(c.text + c.index + k) * Math.PI * 2;
						const rr = layout.px * (.32 + release * .65), cx = Math.cos(phase + release * .4) * rr, cy = Math.sin(phase) * rr - release * layout.px * .23;
						const size = Math.max(.5, layout.px * (.014 + .018 * (1 - release)));
						g.beginPath();
						g.moveTo(cx - size, cy);
						g.lineTo(cx, cy - size);
						g.lineTo(cx + size, cy);
						g.lineTo(cx, cy + size);
						g.closePath();
						g.fill();
					}
					g.restore();
				}
				if (progress > 0 && progress < 1) {
					g.save();
					g.globalAlpha = alpha * (.22 + glint);
					g.beginPath();
					g.rect(-c.w / 2, -layout.px * .64, c.w * progress, layout.px * 1.28);
					g.clip();
					g.fillStyle = rgba(blend(color, [
						1,
						1,
						1
					], .37), 1);
					g.fillText(c.text, 0, 0);
					g.restore();
				}
				g.restore();
			}
			g.restore();
		}
		return {
			render(frame) {
				const { lines, time, index, settings: s, w, h, dpr, font, weight, theme, scale, showText, staticMode, compact } = frame;
				g.setTransform(dpr, 0, 0, dpr, 0, 0);
				g.clearRect(0, 0, w, h);
				if (!showText || s.showLyrics === "0" || index < 0 || !lines[index]) return null;
				const style = {
					settings: s,
					w,
					h,
					font,
					weight,
					theme,
					scale,
					compact
				};
				const key = JSON.stringify([
					w,
					h,
					font,
					weight,
					scale,
					compact,
					s.size,
					s.width,
					s.height,
					s.rows,
					s.tracking,
					s.spacing,
					s.placement,
					theme?.wordColors ?? null
				]);
				const now = getLayout(lines[index], index, style, key);
				if (!now) return null;
				const newAge = Math.max(0, time - (lines[index].startTime ?? time)), blendTime = Math.min(.32, Math.max(.12, s.fade / 1e3));
				if (index > 0 && !staticMode && newAge < blendTime) draw(getLayout(lines[index - 1], index - 1, style, key), time, {
					...frame,
					index: index - 1
				}, (1 - newAge / blendTime) * .48);
				draw(now, time, frame, 1);
				const hit = now.glyphs.find((c) => time >= c.from && time < c.to) ?? now.glyphs.at(-1);
				return hit ? [hit.x / Math.max(1, w), 1 - hit.y / Math.max(1, h)] : [.5, .5];
			},
			invalidate() {
				layouts.clear();
				stateKey = "";
			},
			dispose() {
				layouts.clear();
			}
		};
	}

// src/components/visualizer/workshop/thirdBatch/readingSurface.mjs
	function readingBounds(ctx, width, height) {
		const w = Math.max(1, width), h = Math.max(1, height), r = ctx.getSurface?.().safeArea;
		const left = Math.max(0, Math.min(w - 1, Number(r?.left) || 0));
		const top = Math.max(0, Math.min(h - 1, Number(r?.top) || 0));
		return {
			left,
			top,
			width: Math.max(1, Math.min(w - left, Number(r?.width) || w)),
			height: Math.max(1, Math.min(h - top, Number(r?.height) || h))
		};
	}
	function placeReadingLayer(node, bounds) {
		node.dataset.workshopReading = "true";
		Object.assign(node.style, {
			inset: "auto",
			left: bounds.left + "px",
			top: bounds.top + "px",
			width: bounds.width + "px",
			height: bounds.height + "px",
			boxSizing: "border-box"
		});
	}

// src/components/visualizer/workshop/thirdBatch/upstream/sandglint/client.mjs
	const read = (fn, fallback) => {
		try {
			return fn() ?? fallback;
		} catch {
			return fallback;
		}
	};
	const settingsOf = (ctx) => {
		const raw = read(() => ctx.getSettings(), {}), result = { ...defaults };
		for (const field of schema.settings) {
			const v = raw[field.id];
			if (field.type === "number" && typeof v === "number" && Number.isFinite(v)) result[field.id] = clamp(v, field.min, field.max);
			else if (field.type === "bool" && typeof v === "boolean") result[field.id] = v;
			else if (field.type === "enum" && field.values.includes(String(v))) result[field.id] = String(v);
		}
		return result;
	};
	function canvasOf(doc) {
		const c = doc.createElement("canvas");
		Object.assign(c.style, {
			position: "absolute",
			inset: "0",
			width: "100%",
			height: "100%",
			display: "block",
			pointerEvents: "none"
		});
		c.setAttribute("aria-hidden", "true");
		return c;
	}
	function dimension(canvas, w, h, dpr) {
		const ww = Math.max(1, Math.round(w * dpr)), hh = Math.max(1, Math.round(h * dpr));
		if (canvas.width !== ww) canvas.width = ww;
		if (canvas.height !== hh) canvas.height = hh;
	}
	function fontInfo(folium, ctx, theme) {
		return {
			font: String(read(() => folium.theme.resolveFontStack(theme), "sans-serif") || "sans-serif"),
			weight: clamp(Number(read(() => folium.theme.resolveFontWeight(theme, 700), 700)), 100, 900)
		};
	}
	function mountSandglint(folium, container, ctx) {
		const doc = container.ownerDocument ?? document, root = doc.createElement("div");
		root.dataset.sandglintRoot = "true";
		root.style.cssText = "position:absolute;inset:0;overflow:hidden;pointer-events:none;";
		const reading = doc.createElement("div");
		reading.style.cssText = "position:absolute;overflow:hidden;pointer-events:none;";
		const foreground = canvasOf(doc);
		foreground.dataset.sandglintLyrics = "true";
		reading.append(foreground);
		const painter = lyricPainter(foreground);
		let background = canvasOf(doc), engine = null, failed = false, dead = false, width = 0, height = 0, bounds = {
			left: 0,
			top: 0,
			width: 1,
			height: 1
		};
		let dirty = true, reset = true, lastTime = null, lastIndex = -1, lastBrush = [.5, .5], surface = {}, quality = 1, textDpr = 1, ratio = 1;
		let settings = settingsOf(ctx), theme = read(() => ctx.getTheme(), {}), display = read(() => ctx.getDisplay(), {}), font = fontInfo(folium, ctx, theme);
		let coverImage = null, coverUrl = null, coverToken = 0, palette = fixedPalette(settings.palette), stateKey = "";
		let lines = Array.isArray(ctx.lines) ? ctx.lines : [], seed = hashText(ctx.seed ?? ctx.song?.id ?? "sandglint") * 2.7;
		root.append(background, reading);
		container.append(root);
		const useReduced = (reason) => {
			if (dead || failed) return;
			failed = true;
			root.dataset.sandglintBackend = "canvas2d";
			root.dataset.sandglintFallback = String(reason).slice(0, 180);
			background.removeEventListener("webglcontextlost", lost);
			engine?.dispose();
			engine = null;
			const replacement = canvasOf(doc);
			root.replaceChild(replacement, background);
			background = replacement;
			engine = reducedPigments(background);
			if (width > 0 && height > 0) dimension(background, width, height, ratio);
			dirty = reset = true;
		};
		function lost(event) {
			event.preventDefault();
			if (dead || failed) return;
			useReduced("webgl_context_lost");
			ctx.requestFrame?.();
		}
		background.addEventListener("webglcontextlost", lost);
		try {
			engine = pigmentField(background);
			root.dataset.sandglintBackend = "webgl2";
		} catch (error) {
			useReduced(error instanceof Error ? error.message : "webgl2_unavailable");
		}
		function releaseCover() {
			if (!coverImage) return;
			coverImage.onload = coverImage.onerror = null;
			coverImage = null;
		}
		function refreshPalette(force = false) {
			const mode = settings.followCover === "1", url = mode ? read(() => ctx.getCoverUrl(), null) : null;
			const themeColor = hexRgb(theme?.accentColor) || hexRgb(theme?.primaryColor);
			const fallback = mode && themeColor ? relatedColors(themeColor) : fixedPalette(settings.palette);
			if (!mode || !url) {
				coverToken++;
				releaseCover();
				coverUrl = null;
				palette = fallback;
				return;
			}
			if (!force && url === coverUrl) return;
			coverToken++;
			const token = coverToken;
			releaseCover();
			coverUrl = url;
			palette = fallback;
			const image = new Image();
			coverImage = image;
			image.crossOrigin = "anonymous";
			image.decoding = "async";
			const finish = (ok) => {
				if (dead || token !== coverToken || coverImage !== image) return;
				if (ok) {
					const sample = colorSample(image, doc);
					if (sample) palette = sample;
				}
				releaseCover();
				dirty = true;
				ctx.requestFrame?.();
			};
			image.onload = () => finish(true);
			image.onerror = () => finish(false);
			image.src = url;
		}
		const resize = (w, h) => {
			const nextW = Math.round(clamp(Number(w || container.clientWidth), 1, 4096)), nextH = Math.round(clamp(Number(h || container.clientHeight), 1, 4096));
			const currentSurface = read(() => ctx.getSurface(), {});
			const nextBounds = readingBounds(ctx, nextW, nextH);
			const rawLimit = Number(currentSurface.dprLimit) || 1;
			const nextQuality = Math.min(Number(settings.quality) || 0, rawLimit < .85 ? 1 : 2);
			const nextRatio = Math.max(.55, Math.min(rawLimit, Math.sqrt(19e5 / (nextW * nextH)), 2048 / Math.max(nextW, nextH), [
				.72,
				.9,
				1
			][nextQuality] * Math.max(.8, rawLimit)));
			const nextText = Math.max(.5, Math.min(rawLimit, 2, 2048 / Math.max(nextBounds.width, nextBounds.height)));
			const key = [
				nextW,
				nextH,
				nextRatio,
				nextBounds.left,
				nextBounds.top,
				nextBounds.width,
				nextBounds.height,
				nextText,
				nextQuality
			].join("|");
			const oldKey = [
				width,
				height,
				ratio,
				bounds.left,
				bounds.top,
				bounds.width,
				bounds.height,
				textDpr,
				quality
			].join("|");
			surface = currentSurface;
			if (key === oldKey) return;
			width = nextW;
			height = nextH;
			bounds = nextBounds;
			ratio = nextRatio;
			textDpr = nextText;
			quality = nextQuality;
			placeReadingLayer(reading, bounds);
			dimension(background, width, height, ratio);
			dimension(foreground, bounds.width, bounds.height, textDpr);
			painter.invalidate();
			dirty = reset = true;
		};
		function update() {
			if (dead) return;
			const nextSettings = settingsOf(ctx), previous = settings;
			const nextTheme = read(() => ctx.getTheme(), {}), nextFont = fontInfo(folium, ctx, nextTheme), nextDisplay = read(() => ctx.getDisplay(), {});
			const nextSurface = read(() => ctx.getSurface(), {});
			const next = JSON.stringify([
				nextSettings,
				nextTheme?.wordColors ?? null,
				nextTheme?.primaryColor,
				nextTheme?.accentColor,
				nextFont,
				nextDisplay.lyricsFontScale,
				nextDisplay.showText,
				nextDisplay.showSubtitleTranslation,
				nextSurface.transparent,
				nextSurface.dprLimit
			]);
			const shouldRefresh = nextSettings.followCover !== previous.followCover || nextTheme?.accentColor !== theme?.accentColor || nextSettings.palette !== previous.palette;
			const nextLines = Array.isArray(ctx.lines) ? ctx.lines : [];
			if (nextLines !== lines) {
				lines = nextLines;
				painter.invalidate();
				dirty = true;
			}
			if (next !== stateKey) {
				stateKey = next;
				settings = nextSettings;
				theme = nextTheme;
				display = nextDisplay;
				font = nextFont;
				dirty = true;
				resize(width, height);
			}
			refreshPalette(shouldRefresh);
			surface = nextSurface;
		}
		function render() {
			if (dead || !engine) return;
			if (!width || !height) resize(container.clientWidth, container.clientHeight);
			if (width < 2 || height < 2) return;
			const time = Math.max(0, Number(read(() => ctx.lyricTime.get(), 0)) || 0), staticMode = ctx.staticMode === true || ctx.isPreview === true;
			const hint = staticMode ? Number(ctx.staticLineIndex ?? read(() => ctx.getLineIndex(), -1)) : Number(read(() => ctx.getLineIndex(), -1));
			const index = latestLine(lines, time, hint, staticMode), line = lines[index];
			const minFrameGap = quality === 0 ? 1 / 30 : quality === 1 ? 1 / 45 : 1 / 60;
			const paused = read(() => ctx.isPaused(), true) === true;
			const gap = lastTime === null ? Infinity : time - lastTime;
			if (!dirty && index === lastIndex && Math.abs(gap) < minFrameGap && gap >= 0) return;
			if (!dirty && index === lastIndex && paused && gap === 0) return;
			const cleanTime = staticMode && line ? Math.max(time, (line.startTime + line.endTime) / 2) : time;
			const audio = read(() => ctx.audio.getBands(), {}), power = clamp(Number(read(() => ctx.audio.getPower(), 0)) || 0, 0, 1);
			const beat = staticMode || paused ? 0 : clamp(power * .7 + (Number(audio.bass) || 0) * .55 + (Number(audio.treble) || 0) * .1, 0, 1);
			const transparent = settings.transparentBackground || surface.transparent === true;
			const camera = viewCamera(settings, staticMode ? 0 : time, line, index, lastBrush, beat, surface.target === "rear", staticMode);
			const brush = painter.render({
				lines,
				index,
				time: cleanTime,
				seed,
				settings,
				palette,
				camera,
				transparent,
				staticMode,
				compact: surface.target === "rear",
				showText: display.showText !== false,
				scale: clamp(Number(display.lyricsFontScale) || 1, .7, 2),
				w: bounds.width,
				h: bounds.height,
				dpr: textDpr,
				font: font.font,
				weight: font.weight,
				theme,
				white: hexRgb(theme?.primaryColor) || [
					.91,
					.94,
					.98
				]
			});
			if (brush) lastBrush = [(bounds.left + bounds.width * brush[0]) / width, (height - bounds.top - bounds.height * (1 - brush[1])) / height];
			else lastBrush = [.5, .5];
			const frame = {
				settings,
				seed,
				aspect: width / height,
				time: cleanTime,
				beat,
				brush: lastBrush,
				palette,
				camera,
				transparent,
				quality,
				reset
			};
			try {
				if (!engine.render(frame)) {
					if (!failed) {
						useReduced("webgl_did_not_paint");
						engine.render(frame);
					}
				}
			} catch (error) {
				if (!failed) {
					useReduced(error instanceof Error ? error.message : "webgl_render_failed");
					engine.render(frame);
				} else throw error;
			}
			root.dataset.sandglintTime = String(time.toFixed(3));
			root.dataset.sandglintLine = String(index);
			root.dataset.sandglintQuality = String(quality);
			root.dataset.sandglintTransparent = String(transparent);
			lastTime = time;
			lastIndex = index;
			dirty = reset = false;
		}
		resize(container.clientWidth, container.clientHeight);
		refreshPalette(true);
		render();
		const offFrame = ctx.onFrame(() => render());
		const offResize = ctx.onResize((s) => {
			resize(Number(s?.width) || container.clientWidth, Number(s?.height) || container.clientHeight);
			render();
		});
		const offChange = ctx.onChange(() => {
			update();
		});
		const onFonts = () => {
			if (!dead) {
				painter.invalidate();
				dirty = true;
				ctx.requestFrame?.();
			}
		};
		doc.fonts?.addEventListener("loadingdone", onFonts);
		return () => {
			if (dead) return;
			dead = true;
			coverToken++;
			releaseCover();
			offFrame?.();
			offResize?.();
			offChange?.();
			doc.fonts?.removeEventListener("loadingdone", onFonts);
			background.removeEventListener("webglcontextlost", lost);
			engine?.dispose();
			painter.dispose();
			root.remove();
		};
	}
	function activate(folium) {
		folium.registries.visualizers.register({
			id: "sandglint",
			label: {
				"zh-CN": "流麻闪粉",
				en: "Sandglint"
			},
			hostLayers: {
				background: true,
				subtitles: true
			},
			mount: (container, ctx) => mountSandglint(folium, container, ctx)
		});
	}

exports.default = activate;
exports.mountSandglint = mountSandglint;
return exports;
})({});
return ReviewedStage.default;
}
