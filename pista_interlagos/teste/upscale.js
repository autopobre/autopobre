import * as THREE from 'three';

// The race drawn smaller than the screen and enlarged with care. The canvas keeps the screen's own pixels (the game's
// text and the mirror over the picture stay sharp) and only the 3D picture changes size, so dynamic resolution never
// rebuilds the drawing buffer. Three ways, by what the video chip can pay (UPSCALE_QUALITY):
// - 'leve': one pass for integrated video. Edges are found with four taps between the texels and smoothed along
//   their own direction (the "console" FXAA), which also hides the enlargement's steps; everywhere else the picture
//   is enlarged and sharpened within what its neighbours hold, so asphalt and lettering keep their grain; what is
//   fainter than a step or two of colour is let be (sharpened, a smooth crown showed the texels' own lattice).
// - 'fsr': AMD's FidelityFX Super Resolution 1 (EASU, then RCAS) for graphics cards: a 12-tap filter that turns and
//   stretches along each edge, then a sharpening that never overshoots.
// - 'nitida': the picture already has the screen's size: only the edges are smoothed.
// The two FSR passes follow ffx_fsr1.h, Copyright (c) 2021 Advanced Micro Devices, Inc., MIT licence:
// "Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
// rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software [...] The above
// copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND [...]".
export const UPSCALE_QUALITY=Object.freeze({leve:1,fsr:2});
// How strongly each way sharpens, 0..1 ('fsr': RCAS's own scale, exp2(-stops)); native: 'leve''s share of it for a
// picture of the screen's own size, which has lost nothing. The film's grain is laid here, on the screen's pixels: in
// the small picture it was enlarged and sharpened into a pattern over the sky.
export const UPSCALE_LOOK={leve:.85,native:.45,fsr:.82,edge:.125,edgeMin:.03};

const vertexShader='varying vec2 vUv;void main(){vUv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.0,1.0);}';
// tInput: the picture in display colours (sRGB), bilinear. inSize: its pixels.
const grainGLSL=`uniform float grain,time;
vec3 film(vec3 c){float n=fract(52.9829189*fract(dot(gl_FragCoord.xy+fract(time*7.3)*113.0,vec2(.06711056,.00583715))))-.5;return c+n*grain*(1.0-dot(c,vec3(.299,.587,.114))*.6);}`;
// Only the light is sharpened, one number a pixel for the three colours, and the grain's own lines are left out where there
// is none (Baixo, GRAIN off): on integrated video this pass over every pixel of the screen was a fifth of the frame.
const lightShader=`precision highp float;
uniform sampler2D tInput;uniform vec2 inSize;uniform float sharp,edge,edgeMin;varying vec2 vUv;
#ifdef GRAIN
${grainGLSL}
#else
#define film(c) (c)
#endif
const vec3 LUMA=vec3(.299,.587,.114);
void main(){
 vec2 px=.5/inSize,qx=vec2(px.x,-px.y);
 vec3 m=texture2D(tInput,vUv).rgb,nw=texture2D(tInput,vUv-qx).rgb,ne=texture2D(tInput,vUv+px).rgb,sw=texture2D(tInput,vUv-px).rgb,se=texture2D(tInput,vUv+qx).rgb;
 // (nw, ne, sw, se)
 vec4 l=vec4(dot(nw,LUMA),dot(ne,LUMA),dot(sw,LUMA),dot(se,LUMA));float lm=dot(m,LUMA);vec2 lo=min(l.xy,l.zw),hi=max(l.xy,l.zw);
 float low=min(lm,min(lo.x,lo.y)),high=max(lm,max(hi.x,hi.y));
 if(high-low>max(edgeMin,high*edge)){
  // Across the edge runs the gradient; the smoothing goes along it.
  vec2 dir=vec2(l.z+l.w-l.x-l.y,l.y+l.w-l.x-l.z);float small=1.0/(min(abs(dir.x),abs(dir.y))+max(dot(l,vec4(.03125)),.0078125));
  dir=clamp(dir*small,-6.0,6.0)/inSize;
  vec3 a=.5*(texture2D(tInput,vUv-dir*.16667).rgb+texture2D(tInput,vUv+dir*.16667).rgb);
  vec3 b=a*.5+.25*(texture2D(tInput,vUv-dir*.5).rgb+texture2D(tInput,vUv+dir*.5).rgb);
  float lb=dot(b,LUMA);m=lb<low||lb>high?a:b;
 }else{
  float fine=lm-dot(l,vec4(.25));m+=clamp(fine*sharp*4.0*clamp((abs(fine)-.002)*110.0,0.0,1.0),low-lm-.02,high-lm+.02);
 }
 gl_FragColor=vec4(film(m),1.0);
}`;
const easuShader=`precision highp float;
uniform sampler2D tInput;uniform vec2 inSize,outSize;
float lum(vec3 c){return c.b*.5+(c.r*.5+c.g);}
void set(inout vec2 dir,inout float len,float w,float lA,float lB,float lC,float lD,float lE){
 float dc=lD-lC,cb=lC-lB,lx=max(abs(dc),abs(cb)),dx=lD-lB;dir.x+=dx*w;lx=clamp(abs(dx)/max(lx,1e-5),0.0,1.0);len+=lx*lx*w;
 float ec=lE-lC,ca=lC-lA,ly=max(abs(ec),abs(ca)),dy=lE-lA;dir.y+=dy*w;ly=clamp(abs(dy)/max(ly,1e-5),0.0,1.0);len+=ly*ly*w;
}
void tap(inout vec3 sum,inout float total,vec2 off,vec2 dir,vec2 len,float lob,float clp,vec3 c){
 vec2 v=vec2(dot(off,dir),dot(off,vec2(-dir.y,dir.x)))*len;float d2=min(dot(v,v),clp);
 float wb=.4*d2-1.0,wa=lob*d2-1.0;wb*=wb;wa*=wa;wb=1.5625*wb-.5625;float w=wb*wa;sum+=c*w;total+=w;
}
void main(){
 vec2 pp=gl_FragCoord.xy*(inSize/outSize)-.5,fp=floor(pp);pp-=fp;ivec2 p=ivec2(fp),top=ivec2(inSize)-1;
 #define T(x,y) texelFetch(tInput,clamp(p+ivec2(x,y),ivec2(0),top),0).rgb
 vec3 b=T(0,-1),c=T(1,-1),e=T(-1,0),f=T(0,0),g=T(1,0),h=T(2,0),i=T(-1,1),j=T(0,1),k=T(1,1),l=T(2,1),n=T(0,2),o=T(1,2);
 float bL=lum(b),cL=lum(c),eL=lum(e),fL=lum(f),gL=lum(g),hL=lum(h),iL=lum(i),jL=lum(j),kL=lum(k),lL=lum(l),nL=lum(n),oL=lum(o);
 vec2 dir=vec2(0.0);float len=0.0;
 set(dir,len,(1.0-pp.x)*(1.0-pp.y),bL,eL,fL,gL,jL);
 set(dir,len,pp.x*(1.0-pp.y),cL,fL,gL,hL,kL);
 set(dir,len,(1.0-pp.x)*pp.y,fL,iL,jL,kL,nL);
 set(dir,len,pp.x*pp.y,gL,jL,kL,lL,oL);
 float r2=dot(dir,dir);dir=r2<1.0/32768.0?vec2(1.0,0.0):dir*inversesqrt(max(r2,1e-9));
 len=len*.5;len*=len;float stretch=dot(dir,dir)/max(abs(dir.x),abs(dir.y));
 vec2 len2=vec2(1.0+(stretch-1.0)*len,1.0-.5*len);float lob=.5+(.21-.5)*len,clp=1.0/lob;
 vec3 low=min(min(f,g),min(j,k)),high=max(max(f,g),max(j,k)),sum=vec3(0.0);float total=0.0;
 tap(sum,total,vec2(0.0,-1.0)-pp,dir,len2,lob,clp,b);tap(sum,total,vec2(1.0,-1.0)-pp,dir,len2,lob,clp,c);
 tap(sum,total,vec2(-1.0,1.0)-pp,dir,len2,lob,clp,i);tap(sum,total,vec2(0.0,1.0)-pp,dir,len2,lob,clp,j);
 tap(sum,total,vec2(0.0,0.0)-pp,dir,len2,lob,clp,f);tap(sum,total,vec2(-1.0,0.0)-pp,dir,len2,lob,clp,e);
 tap(sum,total,vec2(1.0,1.0)-pp,dir,len2,lob,clp,k);tap(sum,total,vec2(2.0,1.0)-pp,dir,len2,lob,clp,l);
 tap(sum,total,vec2(2.0,0.0)-pp,dir,len2,lob,clp,h);tap(sum,total,vec2(1.0,0.0)-pp,dir,len2,lob,clp,g);
 tap(sum,total,vec2(1.0,2.0)-pp,dir,len2,lob,clp,o);tap(sum,total,vec2(0.0,2.0)-pp,dir,len2,lob,clp,n);
 gl_FragColor=vec4(clamp(sum/total,low,high),1.0);
}`;
const rcasShader=`precision highp float;
uniform sampler2D tInput;uniform vec2 inSize;uniform float sharp;
${grainGLSL}
void main(){
 ivec2 p=ivec2(gl_FragCoord.xy),top=ivec2(inSize)-1;
 #define T(x,y) texelFetch(tInput,clamp(p+ivec2(x,y),ivec2(0),top),0).rgb
 vec3 b=T(0,-1),d=T(-1,0),e=T(0,0),f=T(1,0),h=T(0,1);
 vec3 low=min(min(b,d),min(f,h)),high=max(max(b,d),max(f,h));
 vec3 hitMin=low/max(4.0*high,vec3(1e-4)),hitMax=(1.0-high)/min(4.0*low-4.0,vec3(-1e-4)),lobe3=max(-hitMin,hitMax);
 float lobe=max(-.1875,min(max(lobe3.r,max(lobe3.g,lobe3.b)),0.0))*sharp;
 gl_FragColor=vec4(film(clamp((lobe*(b+d+f+h)+e)/(4.0*lobe+1.0),0.0,1.0)),1.0);
}`;

export class Upscaler{
 constructor(renderer){
  this.renderer=renderer;this.scene=new THREE.Scene();this.camera=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  const triangle=this.triangle=new THREE.BufferGeometry();triangle.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
  this.quad=new THREE.Mesh(triangle);this.quad.frustumCulled=false;this.scene.add(this.quad);
  const pass=(name,fragmentShader,uniforms)=>{const m=new THREE.ShaderMaterial({name,vertexShader,fragmentShader,uniforms:{tInput:{value:null},inSize:{value:new THREE.Vector2()},...uniforms},depthTest:false,depthWrite:false,toneMapped:false});return m;};
  this.grain={value:0};this.time={value:0};const {grain,time}=this;
  this.light=pass('ampliar_leve',lightShader,{grain,time,sharp:{value:0},edge:{value:0},edgeMin:{value:0}});
  this.easu=pass('ampliar_easu',easuShader,{outSize:{value:new THREE.Vector2()}});this.rcas=pass('ampliar_rcas',rcasShader,{grain,time,sharp:{value:1}});
  this.middle=null;this.passes=0;
 }
 // The light way with the film's grain, or without its lines.
 grainy(on){const d=this.light.defines;if(!!d.GRAIN===on)return;if(on)d.GRAIN=1;else delete d.GRAIN;this.light.needsUpdate=true;}
 draw(material,output){this.quad.material=material;this.renderer.setRenderTarget(output);this.renderer.render(this.scene,this.camera);this.passes++;}
 // The picture (a render target in display colours) onto the canvas, width x height pixels, with the film's grain.
 render(input,width,height,quality='leve',{grain=0,time=0}={}){
  this.passes=0;this.grain.value=grain;this.time.value=time;const texture=input.texture;
  if(quality==='fsr'){
   if(!this.middle){this.middle=new THREE.WebGLRenderTarget(width,height,{depthBuffer:false});this.middle.texture.generateMipmaps=false;}
   else if(this.middle.width!==width||this.middle.height!==height)this.middle.setSize(width,height);
   const e=this.easu.uniforms,r=this.rcas.uniforms;e.tInput.value=texture;e.inSize.value.set(input.width,input.height);e.outSize.value.set(width,height);this.draw(this.easu,this.middle);
   r.tInput.value=this.middle.texture;r.inSize.value.set(width,height);r.sharp.value=UPSCALE_LOOK.fsr;this.draw(this.rcas,null);
  }else{
   this.grainy(grain>0);const u=this.light.uniforms;u.tInput.value=texture;u.inSize.value.set(input.width,input.height);u.sharp.value=UPSCALE_LOOK.leve*(UPSCALE_LOOK.native+(1-UPSCALE_LOOK.native)*Math.min(1,Math.max(0,width/input.width-1)*2.5));u.edge.value=UPSCALE_LOOK.edge;u.edgeMin.value=UPSCALE_LOOK.edgeMin;this.draw(this.light,null);
  }
  return this.passes;
 }
 // The programs a quality draws with, built ahead (cinematic.js compile).
 compile(quality='leve',{grain=0}={}){this.grainy(grain>0);for(const m of quality==='fsr'?[this.easu,this.rcas]:[this.light]){this.quad.material=m;this.renderer.compile(this.scene,this.camera);}}
 // The full-screen middle picture of 'fsr' freed when nothing is enlarged any more.
 release(){this.middle?.dispose();this.middle=null;}
 dispose(){this.release();for(const m of [this.light,this.easu,this.rcas])m.dispose();this.triangle.dispose();}
}
