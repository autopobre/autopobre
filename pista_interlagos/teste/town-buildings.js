import * as THREE from 'three';
import {EFFECT_LIGHT} from './weather.js';

// The buildings of every circuit but Floripa's surveyed city (city-buildings.js): the houses, blocks and sheds on the
// terrain grid and the skyline past it (user, 2026-12-26: "parecendo minecraft de tão simples e quadradas": they were one
// box each, their windows painted by a hash). Each comes as a measured rectangle and a height; from its own seed, size,
// kind and neighbours it is planned here as a real Brazilian building: a street storey with shops, a gate or a garage; a
// shaft with light wells, set-backs, blank party walls, balconies; its lift room, tanks and aerials; houses cut into the
// lots a block is made of, with tiled, corrugated or slab roofs, yards and walls; sheds in spans.
// Every piece is one instance of a small kit (a box, a roof, a drum, a balcony), so a building is some 5 to 15 pieces of a
// hundred bytes and near the lap some 50 more of relief. What a face shows is a style (STYLE): the shader picks, bay by
// bay and floor by floor, one of the photographed modules (assets/texturas/fachadas_v1.webp, scripts/gerar_fachadas.py) by
// a hash of whole numbers, in columns as buildings have them, on the building's own paint. The pictures are an array
// texture with mip levels, so far off a facade goes to its own average and never shimmers.
// Levels of detail, by the camera's distance to each square of town: the relief (balconies, slabs, piers, signs) by the
// lap, folded into the wall before it goes; the whole plan; and from afar its main volumes only.
// It stands on the drawn ground: the street floor by the highest ground round it, a base (garages, a retaining wall) down
// to the lowest (user: "Casas e prédios dentro do chão"). Every opening is asked of the ground in front of it, bay by bay:
// none is cut by the hill (Plan.wall), a garage under the street floor stands on its own piece of ground (Plan.foot), and a
// door over the pavement has its steps or its ramp (Plan.entry).

// The camera's far plane (main.js applyViewDistance): the skyline's towers are wholly fog before it cuts them.
export const SKYLINE_FAR={value:1900};
// near: how far from the camera a square of town shows its whole plan (m); detail: its relief; lap: how far from the lap
// a building has any; rich: the relief of the picture itself (normals, windows sunk in the wall, the sun's shadow in them).
export const TOWN_LEVELS=Object.freeze({basico:{rich:false,small:true,near:110,detail:0,lap:0},leve:{rich:false,small:true,near:190,detail:80,lap:45},
 completo:{rich:true,small:false,near:340,detail:170,lap:120},denso:{rich:true,small:false,near:600,detail:260,lap:190}});

// ---------- The pictures: 32 square cells (8 x 4), colour and data (the normal's x and y, what each pixel is)
const CELLS=32,COLUMNS=8,PICTURE='fachadas_v1',DATA='fachadas_mapa_v1';
let pictures=null;
function cellPixels(image,k,size,context){
 context.clearRect(0,0,size,size);context.drawImage(image,k%COLUMNS*size,Math.floor(k/COLUMNS)*size,size,size,0,0,size,size);
 return context.getImageData(0,0,size,size).data;
}
function arrayTexture(name,data,size,format,anisotropy){
 const map=new THREE.DataArrayTexture(data,size,size,CELLS);map.name=name;map.format=format;map.type=THREE.UnsignedByteType;map.wrapS=map.wrapT=THREE.RepeatWrapping;
 map.magFilter=THREE.LinearFilter;map.minFilter=THREE.LinearMipmapLinearFilter;map.generateMipmaps=true;map.anisotropy=anisotropy;map.needsUpdate=true;return map;
}
const LINEAR=Float32Array.from({length:256},(_,v)=>(v/=255,v<=.04045?v/12.92:((v+.055)/1.055)**2.4));
// One read gives a pixel's colour and what it is (alpha: 0 glass, .5 its own colour, 1 wall that takes the paint); rows
// go bottom up. mean: the wall's own colour in each cell (linear), so the paint is the building's, whichever the module: by
// the cell's rim, where it meets its neighbours (round an opening there is dirt: over the whole cell each module came out 1
// to 4% paler than the blank wall beside it, a square round every window).
export async function loadTownTextures(renderer,{small=false}={}){
 if(pictures?.small===small)return pictures;
 const loader=new THREE.ImageLoader(),tag=small?'_p':'',limit=renderer.capabilities.getMaxAnisotropy();let color=null,data=null;
 try{[color,data]=await Promise.all([PICTURE,DATA].map(name=>loader.loadAsync(`./assets/texturas/${name}${tag}.webp`)));}catch(err){console.warn('Fachadas sem as imagens',err);}
 const size=color?color.width/COLUMNS:4,out=new Uint8Array(size*size*CELLS*4).fill(200),slope=new Uint8Array(size*size*CELLS*2).fill(128),mean=Array.from({length:CELLS},()=>new THREE.Vector3(.66,.63,.58));
 if(color){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=size;const context=canvas.getContext('2d',{willReadFrequently:true});
  for(let k=0;k<CELLS;k++){
   const c=cellPixels(color,k,size,context),d=cellPixels(data,k,size,context),base=k*size*size,rim=k<27?size/12:size;let r=0,g=0,b=0,n=0;
   for(let y=0;y<size;y++){
    let from=(size-1-y)*size*4,to=(base+y*size)*4,low=(base+y*size)*2;
    for(let x=0;x<size;x++,from+=4,to+=4,low+=2){
     out[to]=c[from];out[to+1]=c[from+1];out[to+2]=c[from+2];out[to+3]=d[from+2];slope[low]=d[from];slope[low+1]=d[from+1];
     if(d[from+2]>235&&(x<rim||y<rim||x>=size-rim||y>=size-rim)){r+=LINEAR[c[from]];g+=LINEAR[c[from+1]];b+=LINEAR[c[from+2]];n++;}
    }
   }
   if(n>size)mean[k].set(r/n,g/n,b/n);
  }
  canvas.width=canvas.height=1;
 }else for(let i=3;i<out.length;i+=4)out[i]=255;
 pictures?.color.dispose();pictures?.slope.dispose();
 const map=arrayTexture('Fachadas_cor',out,size,THREE.RGBAFormat,Math.min(small?4:8,limit)),relief=arrayTexture('Fachadas_relevo',slope,size,THREE.RGFormat,Math.min(4,limit));map.colorSpace=THREE.SRGBColorSpace;
 return pictures={color:map,slope:relief,mean,small};
}

// ---------- What a face shows
export const STYLE=Object.freeze({PLASTER:0,TILES:1,BRICK:2,SLIDE:3,SHUTTER:4,BALCONY:5,OFFICE:6,GRID:7,FINS:8,CURTAIN:9,SHOPS:10,LOBBY:11,BASE:12,HOUSE:13,HOUSE_SIDE:14,SERVICE:15,PARTY:16,SHEET:17,SHED:18,SHED_SIDE:19,
 TILE_ROOF:20,SHEET_ROOF:21,FLAT_ROOF:22,PLAIN:23,GLASS:24,LOUVRE:25,GATE:26,MURAL:27,UNIT:28,SHEET_SIDE:29,DOOR:30,HATCH:31,GRILLE:32});
const S=STYLE;
// A piece's flags: folded into its wall far off (its +z is outwards), walls clad in small tiles, its columns in two tones
// (on the sides of a house or a shed and on the base under them: rainwater pipes, where the two have the same bays).
// Over them, 5 bits for each of its right, back and left sides (and over a street front's 6 bits of door bay, its own 5):
// which bays of the lowest floor may open (openRun): 0 all, 1-15 the first 0-14 from the left, 16-31 the last 0-15.
const FOLD=1,CLAD=2,TWO_TONE=4;
const openRun=ok=>{const n=ok.length;let l=0,r=0;while(l<n&&ok[l])l++;if(l===n)return 0;while(ok[n-1-r])r++;return l>=r?1+Math.min(14,l):16+Math.min(15,r);};
const opens=(run,i,n)=>!run||(run<16?i<run-1:i>=n-(run-16));
// Where the lowest opening of a style starts, as a part of its floor (none: the style has none), the street fronts, and what
// the floors over a street storey show when the hill parts them from it.
const SILL={[S.HOUSE_SIDE]:.32,[S.SERVICE]:.2,[S.PARTY]:.48,[S.BASE]:.48,[S.SLIDE]:.04,[S.SHUTTER]:.2,[S.OFFICE]:.3,[S.GRID]:.04,[S.FINS]:.04,[S.BALCONY]:0,[S.CURTAIN]:0,[S.LOUVRE]:.1,[S.SHED_SIDE]:.04,[S.SHEET_SIDE]:.04};
const STREET=[S.HOUSE,S.SHOPS,S.LOBBY,S.SHED,S.GATE],UPPER={[S.HOUSE]:S.SLIDE,[S.SHED]:S.SHED_SIDE,[S.SHOPS]:S.SLIDE,[S.LOBBY]:S.SLIDE};

// ---------- The kit. tF: how far along and up its face (0-1) and which face (0 front +z, 1 +x, 2 back, 3 -x, 4 top,
// 5 round; 10-14 a roof's slopes, ends and eaves; 20-22 a balcony's guard, slab and bars; 30-32 a pair, TURN).
function kitGeometry(name,build){
 const p=[],n=[],f=[],index=[];
 const quad=(a,b,c,d,normal,fa,fb,fc,fd)=>{const o=p.length/3;for(const [v,t] of [[a,fa],[b,fb],[c,fc],[d,fd]]){p.push(...v);n.push(...normal);f.push(...t);}index.push(o,o+1,o+2,o,o+2,o+3);};
 // A box from (x0,y0,z0) to (x1,y1,z1); face(k): the tF.z of its side k (null: left out).
 const box=(x0,x1,y0,y1,z0,z1,face)=>{
  const side=(k,a,b,normal)=>{const id=face(k);if(id==null)return;quad([a[0],y0,a[1]],[b[0],y0,b[1]],[b[0],y1,b[1]],[a[0],y1,a[1]],normal,[0,0,id],[1,0,id],[1,1,id],[0,1,id]);};
  side(0,[x0,z1],[x1,z1],[0,0,1]);side(1,[x1,z1],[x1,z0],[1,0,0]);side(2,[x1,z0],[x0,z0],[0,0,-1]);side(3,[x0,z0],[x0,z1],[-1,0,0]);
  const top=face(4),low=face(5);if(top!=null)quad([x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[x0,y1,z0],[0,1,0],[0,0,top],[1,0,top],[1,1,top],[0,1,top]);
  if(low!=null)quad([x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1],[0,-1,0],[0,0,low],[1,0,low],[1,1,low],[0,1,low]);
 };
 build({quad,box,p,n,f,index});
 const g=new THREE.BufferGeometry();g.name=name;g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(n,3));g.setAttribute('tF',new THREE.Float32BufferAttribute(f,3));g.setIndex(index);
 // (its size in the scene is the instance's: the mirrors leave out what is under two of their pixels, a house here, perf-probe.js)
 g.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,.5,0),name==='balcony'||name==='bars'||name==='slab'?2:9);return g;
}
const round=sides=>({quad,p,n,f,index})=>{
 for(let i=0;i<sides;i++){const a=i/sides*Math.PI*2,b=(i+1)/sides*Math.PI*2,A=[Math.sin(a)*.5,Math.cos(a)*.5],B=[Math.sin(b)*.5,Math.cos(b)*.5],o=p.length/3;
  for(const [q,y,u,t] of [[A,0,i/sides,a],[B,0,(i+1)/sides,b],[B,1,(i+1)/sides,b],[A,1,i/sides,a]]){p.push(q[0],y,q[1]);n.push(Math.sin(t),0,Math.cos(t));f.push(u,y,5);}index.push(o,o+1,o+2,o,o+2,o+3);
  const c=p.length/3;for(const q of [A,B,[0,0]]){p.push(q[0],1,q[1]);n.push(0,1,0);f.push(q[0]+.5,q[1]+.5,4);}index.push(c,c+1,c+2);}
};
const KIT={
 // One wall of each pair, 30 the front or the back, 31 the right or the left: the vertex shader turns each to the side the
 // picture is taken from (TURN), for the other two never show. A town is thousands of boxes, most of them far off, and on a
 // small chip their corners cost more than their pixels.
 // (no bottom: volumes stand on something; the slab, for what overhangs, has one, 32: its top or its underside)
 box:()=>kitGeometry('box',({box})=>box(-.5,.5,0,1,-.5,.5,k=>[30,31,null,null,4,null][k])),
 slab:()=>kitGeometry('slab',({box})=>box(-.5,.5,0,1,-.5,.5,k=>[30,31,null,null,32,null][k])),
 drum:()=>kitGeometry('drum',round(10)),
 round:()=>kitGeometry('round',round(56)),
 // A roof: eaves at y 0, the ridge at y 1, as long as tB.x says (1 a gable, 0 a pyramid) and as far to a side as tB.y
 // (1: one slope); tF: which end, eave or ridge, which face (10 +z, 11 -z, 12 +x, 13 -x, 14 the eaves' board and lining).
 roof:()=>kitGeometry('roof',({quad})=>{
  const e=.5,slope=(z,id)=>quad([-e*z,0,e*z],[e*z,0,e*z],[e*z,1,0],[-e*z,1,0],[0,1,z],[-z,0,id],[z,0,id],[z,1,id],[-z,1,id]);slope(1,10);slope(-1,11);
  const end=(x,id)=>quad([e*x,0,e*x],[e*x,0,-e*x],[e*x,1,0],[e*x,1,0],[x,0,0],[x,0,id],[x,0,id],[x,1,id],[x,1,id]);end(1,12);end(-1,13);
  const C=[[-e,e],[e,e],[e,-e],[-e,-e]],N=[[0,0,1],[1,0,0],[0,0,-1],[-1,0,0]];
  for(let k=0;k<4;k++){const a=C[k],b=C[(k+1)%4];quad([a[0],-1,a[1]],[b[0],-1,b[1]],[b[0],0,b[1]],[a[0],0,a[1]],N[k],[0,-1,14],[1,-1,14],[1,0,14],[0,0,14]);}
  quad([-e,-1,-e],[e,-1,-e],[e,-1,e],[-e,-1,e],[0,-1,0],[0,-1,14],[1,-1,14],[1,-1,14],[0,-1,14]);
 }),
 // Balconies: the guard's height is 1, its slab hangs under it; walled or glazed, or with bars.
 balcony:()=>kitGeometry('balcony',({box})=>{box(-.5,.5,-.15,0,-.5,.5,k=>k===2?null:21);box(-.5,.5,0,1,.42,.5,k=>k===5?null:20);box(-.5,-.47,0,1,-.5,.42,k=>k===5||k===0||k===2?null:20);box(.47,.5,0,1,-.5,.42,k=>k===5||k===0||k===2?null:20);}),
 bars:()=>kitGeometry('bars',({box})=>{box(-.5,.5,-.15,0,-.5,.5,k=>k===2?null:21);
  for(const [y,t] of [[.94,.06],[.7,.03],[.47,.03],[.24,.03]]){box(-.5,.5,y,y+t,.46,.5,k=>k===5&&y<.9?null:22);box(-.5,-.485,y,y+t,-.5,.46,k=>k===3||k===1||k===4?22:null);box(.485,.5,y,y+t,-.5,.46,k=>k===3||k===1||k===4?22:null);}
  for(const x of [-.5,-.01,.48])box(x,x+.02,0,.94,.46,.5,k=>k===5||k===4?null:22);})
};

// ---------- The material
// Three draws from whole numbers (a bay, a floor, the building): the same in every pixel of a window, at every frame.
const HASH=`vec3 townHash(vec2 g,float s){uvec3 v=uvec3(uint(int(g.x)+4096),uint(int(g.y)+4096),floatBitsToUint(s));v=v*1664525u+1013904223u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;v^=v>>16u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;return vec3(v>>8u)/16777216.0;}`;
const VERTEX_HEAD=`
attribute vec3 tF;attribute vec4 tA,tB;uniform vec2 townReach;
varying vec2 vCell,vMet;varying float vUp;flat varying vec4 vS,vT;flat varying vec3 vOwn;
${HASH}
vec3 townRgb(float v){return vec3(floor(v/65536.0),floor(mod(v,65536.0)/256.0),mod(v,256.0))/255.0;}`;
// Which of a pair of opposite faces is drawn: the one towards the eye; in the sun's map, which three.js draws from the faces
// turned away from it, the other. tP, tN, tK: the corner, its normal and its face from here on.
const turn=toEye=>`
 vec3 tP=position,tN=normal;float tK=tF.z;
 if(tK>29.5){
  vec3 axis=mat3(modelMatrix)*(tK<30.5?instanceMatrix[2].xyz:tK<31.5?instanceMatrix[0].xyz:instanceMatrix[1].xyz),middle=(modelMatrix*(instanceMatrix*vec4(0.0,.5,0.0,1.0))).xyz;
  bool back=dot(axis,${toEye})<0.0;
  if(tK>31.5){tK=4.0;if(back){tP.yz=vec2(1.0-tP.y,-tP.z);tN.y=-tN.y;}}
  else{tK-=30.0;if(back){tP.xz=-tP.xz;tN.xz=-tN.xz;tK+=2.0;}}
 }`,VIEW_Z='vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2])';
const TURN=turn(`(isOrthographic?${VIEW_Z}:cameraPosition-middle)`),TURN_SUN=turn(`-${VIEW_Z}`);
// A roof's own shape, shared by the colour and shadow passes.
const ROOF_SHAPE=`
 if(tF.z>9.5&&tF.z<14.5){
  if(tF.y>.5){transformed.x*=tB.x;transformed.z=.5*tB.y;}
  if(tF.y<-.5)transformed.y=-.16/max(.05,length(instanceMatrix[1].xyz));
 }`;
const VERTEX_FACE=`
 vec3 sc=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
 // (whole numbers of up to 24 bits: no rounding, half a unit more would go up to the next)
 int face=int(tK+.5),sides=int(tA.y),flags=int(tA.z)>>6,top=int(tA.z)&63,st=0,kept=0;float own=tB.y;
 float L=sc.x;
 if(face<4){L=face==0||face==2?sc.x:sc.z;st=(sides>>(6*face))&63;}
 else if(face==5){L=3.14159*sc.x;st=sides&63;}
 else if(face==4)st=top;
 if(face>0&&face<4)kept=(flags>>(5*face-2))&31;
 else if(face==0&&(${STREET.map(k=>'st=='+k).join('||')})){int door=int(tB.y);kept=door>>6;own=float(door&63);}
 flags=(flags&7)|(kept<<3);
 float bays=max(1.0,floor(L/max(.5,tB.x)+.5));
 vCell=vec2(tF.x*bays,tF.y*tA.w);vMet=vec2(tF.x*L+tA.x*61.0,tF.y*sc.y+tB.z);vUp=tF.y*sc.y+tB.z;
 if(face==4)vMet=position.xz*sc.xz+tA.x*61.0;
 if(face>9&&face<15){
  // (a slope steeper than any roof is the gable's own wall, in the wall's paint)
  float run=face<12?abs(.5*(face==10?1.0:-1.0)-.5*tB.y)*sc.z:face<14?.5*(1.0-tB.x)*sc.x:1.0,len=length(vec2(run,sc.y));
  float at=face<12?transformed.x*sc.x*(face==10?1.0:-1.0):transformed.z*sc.z*(face==12?-1.0:1.0);
  st=top;vMet=vec2(at+tA.x*61.0,(tF.y-1.0)*len);vCell=vec2(0.0);vUp=tB.z+tF.y*sc.y;bays=1.0;
  if(run<.05*sc.y||run<.02){st=int(tB.w+.5);vMet=vec2(at,vUp);vColor.rgb=townRgb(tA.y);}
  if(face==14){st=${S.PLAIN};vColor.rgb=mix(townRgb(tA.y),vec3(.42,.36,.3),.4)*(tF.y<-.5?.55:.9);}
 }
 if(face>19){st=face==20?top:${S.PLAIN};vMet=vec2(position.x*sc.x+position.z*sc.z+tA.x*61.0,position.y*sc.y+tB.z);if(face==21)vColor.rgb=townRgb(tA.y);if(face==21&&normal.y<-.5)vColor.rgb*=.62;}
 vS=vec4(float(st),tA.x+float(face<4?face:0)*.137,bays,tA.w);vT=vec4(own,face>9?1e3:tB.w,float(flags),face==4||face>9&&face<15?1.0:0.0);vOwn=townHash(vec2(-9.0),vS.y);
 if((flags&1)==1){
  // The relief folds into its wall over the last fifth of its reach.
  vec3 at=(modelMatrix*(instanceMatrix*vec4(0.0,0.5,-.5,1.0))).xyz;
  transformed.z=mix(-.5,transformed.z,1.0-smoothstep(townReach.x,townReach.y,distance(cameraPosition,at)));
 }`;
const FRAGMENT_HEAD=`
uniform sampler2DArray townColor;uniform vec3 townMean[${CELLS}];uniform float townLight,skylineFar;
#ifdef TOWN_RICH
uniform sampler2DArray townSlope;
#endif
varying vec2 vCell,vMet;varying float vUp;flat varying vec4 vS,vT;flat varying vec3 vOwn;
${HASH}
#ifdef TOWN_RICH
#define TOWN_TEX(p,dx,dy) textureGrad(townColor,p,dx,dy)
#else
// The light build reads one level it works out itself (about the middle of a pixel's long and short side on the wall): a
// small chip's sampler takes twice as long over slopes and along a grazing view.
vec4 townTex(vec3 p,vec2 dx,vec2 dy){float a=.5*log2(max(dot(dx,dx),1e-12))+8.0,b=.5*log2(max(dot(dy,dy),1e-12))+8.0,most=max(a,b);return textureLod(townColor,p,max(.5*(a+b),most-1.6));}
#define TOWN_TEX(p,dx,dy) townTex(p,dx,dy)
#endif
#ifdef TOWN_RICH
// The painted gables São Paulo's viaduct looks at (abstract: discs, waves and leaves cut by a lattice into flat tones).
// p: metres on the wall, size: the wall's.
vec3 townInk(float k,float s){vec3 h=townHash(vec2(k,31.0),s);return mix(vec3(.42,.08,.05),mix(vec3(.55,.3,.04),mix(vec3(.04,.2,.28),mix(vec3(.05,.24,.12),vec3(.5,.42,.32),step(.8,h.x)),step(.55,h.x)),step(.28,h.x)),step(.14,h.x))*(.7+.6*h.y);}
vec3 townMural(vec2 p,vec2 size,float s){
 float w=max(length(fwidth(p)),.02),unit=max(size.x,8.0);vec3 own=townHash(vec2(3.0,17.0),s),c=townInk(0.0,s);
 float bend=size.y*.3+unit*.18*sin(p.x/unit*(3.0+4.0*own.x)+own.y*6.3);c=mix(c,townInk(1.0,s),smoothstep(w,-w,p.y-bend));c=mix(c,townInk(2.0,s),smoothstep(w,-w,abs(p.y-bend-unit*.12)-unit*.05));
 for(int i=0;i<4;i++){vec3 h=townHash(vec2(float(i)+5.0,9.0),s);vec2 at=vec2(h.x*size.x,size.y*(.34+.6*(float(i)+h.y)/4.0)),q=p-at;float r=unit*(.16+.2*h.z),a=own.z*3.0+float(i),d=length(q);
  // (a disc and its ring, or a leaf: two discs' overlap)
  if(h.y<.5)d-=r;else{vec2 n=vec2(cos(a),sin(a))*r*.72;d=max(length(q-n),length(q+n))-r*1.2;}
  c=mix(c,townInk(float(i)+3.0,s),smoothstep(w,-w,d));c=mix(c,townInk(float(i)+8.0,s),smoothstep(w,-w,abs(d+r*.32)-r*.09));}
 vec2 g=mat2(.866,.5,-.5,.866)*p/(unit*.3),k=floor(g),u=fract(g);float side=step(u.x,u.y);vec3 h=townHash(k,s+side);
 return c*mix(1.0,.72+.6*h.x,1.0-smoothstep(.1,.4,w/unit*3.0));
}
#endif
float townGlass=0.0,townRough=.86,townSunk=0.0,townShine=1.0;vec2 townTilt=vec2(0.0);
vec3 townT=vec3(1.0,0.0,0.0),townB=vec3(0.0,1.0,0.0);`;
const FRAGMENT_FACE=`
{
 int st=int(vS.x+.5),flags=int(vT.z+.5),kept=flags>>3;float seed=vS.y;vec3 paint=diffuseColor.rgb;
 vec2 cdx=dFdx(vCell),cdy=dFdy(vCell),mdx=dFdx(vMet),mdy=dFdy(vMet);
 // px: bays (or floors) to a pixel.
 float px=max(max(abs(cdx.x)+abs(cdy.x),abs(cdx.y)+abs(cdy.y)),1e-5);
 vec2 cells=vS.zw,g=clamp(floor(vCell),vec2(0.0),cells-1.0),f=vCell-g;
 vec3 own=vOwn,h=townHash(g,seed),column=vec3(1.0),tenant=vec3(.5);
 if(st==${S.SLIDE}||st==${S.BALCONY}||st==${S.SHUTTER}||st==${S.SERVICE}||st==${S.PARTY})column=townHash(vec2(min(g.x,cells.x-1.0-g.x),-7.0),seed);
 // Tenants: blocks of a few bays and floors with their own blinds and lights, so a tower far off stays mottled.
 // Where a bay is a pixel or two its own module gives way to the wall's usual one, bay by bay: nothing sparkles.
 float detail=1.0-smoothstep(.18,.5,px);bool usual=h.z>detail;
 if(st==${S.OFFICE}||detail<1.0||townLight<.8)tenant=townHash(floor(g/vec2(3.0+floor(2.0*own.x),2.0+floor(2.0*own.y)))+vec2(50.0),seed);
 int layer=27;bool cell=true;float metres=6.0,sunk=.05;townRough=.86;
 float bath=cells.x>2.5?column.x:1.0;
 if(st==${S.SLIDE}||st==${S.BALCONY}||st==${S.SHUTTER}){
  bool balcony=st==${S.BALCONY}&&((int(vT.x+.5)>>int(g.x))&1)==1;
  if(balcony){layer=usual?8:h.x<.36?8:h.x<.7?9:h.x<.88?10:11;sunk=.045;}
  else if(bath<.2&&!usual){layer=bath<.05?7:6;}
  else if(st==${S.SHUTTER})layer=usual?5:h.x<.38?4:h.x<.76?5:h.x<.9?1:0;
  else layer=usual?0:h.x<.4?0:h.x<.7?1:h.x<.88?2:3;
 }else if(st==${S.OFFICE}){float w=mix(tenant.x,h.x,.35);layer=usual?12:w<.38?12:w<.62?13:w<.82?14:15;sunk=.06;}
 else if(st==${S.GRID}){layer=16;sunk=.12;}
 else if(st==${S.FINS}){layer=17;sunk=.14;}
 else if(st==${S.CURTAIN}){layer=own.z<.5?18:19;sunk=0.0;}
 else if(st==${S.SHOPS}){layer=g.x==vT.x?22:h.x<.42?20:h.x<.93?21:23;sunk=.07;}
 else if(st==${S.LOBBY}){layer=g.x==vT.x?22:h.x<.3?23:h.x<.55?24:h.x<.7?7:27;if(layer==27)cell=false;}
 else if(st==${S.BASE}){if(h.x<.3&&g.y<.5)layer=23;else if(h.x<.45)layer=6;else cell=false;}
 else if(st==${S.HOUSE}){
  if(g.y<.5){layer=g.x==vT.x?25:g.x==cells.x-1.0&&cells.x>2.5&&own.x<.6?26:24;if(cells.x<1.5)layer=own.x<.5?25:24;}
  else layer=own.y<.4?1:own.y<.7?5:0;
 }else if(st==${S.HOUSE_SIDE}){if(h.x<.26)layer=24;else if(h.x<.46)layer=6;else cell=false;}
 else if(st==${S.SERVICE}){if(g.x==floor(own.y*cells.x)&&own.x<.7)layer=7;else if(column.x<.38)layer=6;else if(column.x<.86)layer=h.x<.5?0:h.x<.8?2:1;else cell=false;}
 else if(st==${S.PARTY}){if(column.y<.12&&h.x<.8)layer=6;else cell=false;}
 else if(st==${S.SHED}){if(g.y<.5)layer=h.x<.3?26:h.x<.55?20:h.x<.7?23:27;else layer=h.x<.35?15:27;if(layer==27)cell=false;}
 else if(st==${S.SHED_SIDE}){if(g.y>cells.y-1.5&&h.x<.8)layer=own.x<.5?17:15;else cell=false;}
 // (a sheet shed's long side: louvres under the eaves in runs of bays)
 else if(st==${S.SHEET_SIDE}){float run=townHash(vec2(floor(g.x/3.0),-9.0),seed).x;if(cells.y>1.5&&g.y>cells.y-1.5&&run<.45)layer=17;else cell=false;}
 else if(st==${S.GATE}){layer=g.x==vT.x?25:26;}
 else if(st==${S.UNIT}){layer=3;sunk=0.0;}
 else if(st==${S.DOOR}){layer=23;sunk=.04;}
 else if(st==${S.HATCH}){layer=6;sunk=.04;}
 else if(st==${S.GRILLE}){layer=24;sunk=.04;}
 else cell=false;
 // Bays the hill stands before are blank wall; those of a street front too high over the pavement have a barred window at most.
 if(kept>0&&cell&&g.y<.5&&(kept<16?g.x>float(kept)-1.5:g.x<cells.x-float(kept-16)-.5)){
  if(st==${S.HOUSE}||st==${S.SHOPS}||st==${S.LOBBY}){if(layer>19&&layer!=24){if(st==${S.HOUSE}||h.y<.6)layer=24;else if(h.y<.85)layer=7;else cell=false;}}else cell=false;
 }
 if(!cell){
  layer=st==${S.TILES}?28:st==${S.BRICK}?29:st==${S.TILE_ROOF}?30:st==${S.SHEET}||st==${S.SHEET_SIDE}||st==${S.SHEET_ROOF}?31:27;metres=layer==27?6.0:3.0;
 }
 if(st==${S.PLAIN}||st==${S.GLASS}||st==${S.LOUVRE}){
  // Rails, tanks, boards, glazed guards and louvres: the piece's own colour.
  diffuseColor.rgb=paint;townRough=st==${S.GLASS}?.12:.6;townGlass=st==${S.GLASS}?.6:0.0;
  if(st==${S.LOUVRE}){float slat=fract(vMet.y/.22),fine=1.0-smoothstep(.12,.4,abs(mdy.y)+abs(mdx.y));diffuseColor.rgb*=mix(.62,mix(.3,1.0,smoothstep(.0,.75,slat)),fine);}
 }else{
  #ifdef TOWN_RICH
  if(st==${S.MURAL})paint=mix(paint,townMural(vCell*vec2(3.0,2.95),cells*vec2(3.0,2.95),seed),.88);
  #endif
  vec2 uv=cell?f:vMet/metres,ux=cell?cdx:mdx/metres,uy=cell?cdy:mdy/metres;
  // (an air conditioner's front, a garage door, a small window: each out of the module that has it)
  if(st==${S.UNIT}||st>=${S.DOOR}){vec4 part=st==${S.UNIT}?vec4(.37,.098,.303,.197):st==${S.DOOR}?vec4(.108,.004,.778,.812):st==${S.HATCH}?vec4(.388,.47,.224,.262):vec4(.23,.31,.536,.416);uv=part.xy+f*part.zw;ux*=part.zw;uy*=part.zw;}
  vec4 t=TOWN_TEX(vec3(uv,float(layer)),ux,uy);
  float near=1.0-smoothstep(.02,.055,px);
  #ifdef TOWN_RICH
  vec3 N=normalize(vNormal),up=(viewMatrix*vec4(0.0,1.0,0.0,0.0)).xyz;
  if(abs(dot(N,up))<.97){townT=normalize(cross(up,N));townB=cross(N,townT);}
  if(cell&&sunk>0.0&&near>0.0&&t.a<.9){
   // The window lies back in the wall: seen from a side the jamb comes over the glass, and the sun leaves its shadow in it.
   vec3 V=normalize(vViewPosition);vec2 lean=clamp(vec2(dot(V,townT),dot(V,townB))/max(.2,dot(V,N)),-2.0,2.0),q=uv-lean*sunk*near;
   vec4 deep=textureGrad(townColor,vec3(q,float(layer)),ux,uy);float jamb=smoothstep(.7,.96,deep.a)*(1.0-smoothstep(.6,.95,t.a));
   t=mix(deep,vec4(deep.rgb*.62,1.0),jamb);
   #if NUM_DIR_LIGHTS>0
   vec3 sun=directionalLights[0].direction;float facing=dot(sun,N);
   if(facing>0.0){vec2 slant=clamp(vec2(dot(sun,townT),dot(sun,townB))/max(.18,facing),-2.4,2.4);townSunk=near*(1.0-jamb)*smoothstep(.72,.95,textureGrad(townColor,vec3(q+slant*sunk,float(layer)),ux,uy).a);}
   #endif
  }
  #endif
  float wall=mix(t.a,smoothstep(.62,.9,t.a),near),glass=mix(1.0-t.a,1.0-smoothstep(.08,.42,t.a),near);
  if(!cell)glass=0.0;if(layer==29||layer==30||layer==31){wall=0.0;t.rgb*=paint;}
  vec3 coat=paint/townMean[layer];
  // (sheets go one by one: some new, some rusted)
  if(layer==31&&px<.15){float sheet=townHash(floor(vMet/vec2(1.1,2.44)),seed).x;t.rgb*=mix(sheet<.1?vec3(1.35):sheet>.9?vec3(.95,.62,.46):vec3(.92+.16*fract(sheet*37.0)),vec3(1.0),smoothstep(.05,.15,px));}
  // (over the whole of a wall: on the bays with a window alone it was a pale square round each; a blank gable has one tone)
  if((flags&${TWO_TONE})!=0&&(st==${S.SLIDE}||st==${S.BALCONY}||st==${S.SHUTTER}||st==${S.SERVICE})&&mod(g.x+(own.z<.5?0.0:1.0),2.0)<.5)coat*=own.x<.5?vec3(.66,.6,.56):vec3(1.22,1.2,1.16);
  // Years of rain: broad stains, dark runs from the parapet and under the slabs, dirt splashed up from the pavement.
  float age=.35+.65*own.y,toTop=vT.y-vUp;
  float stain=1.0;
  #ifdef TOWN_RICH
  {vec2 broad=vec2(9.0+5.0*own.z,16.0);vec3 w=textureGrad(townColor,vec3(vMet/broad+own.xy,27.0),mdx/broad,mdy/broad).rgb/townMean[27];stain=mix(1.0,clamp(w.g*w.g,.45,1.2),age);}
  if((flags&${CLAD})!=0&&wall>.05){vec3 w=textureGrad(townColor,vec3(vMet/3.0,28.0),mdx/3.0,mdy/3.0).rgb/townMean[28];coat*=w;}
  #endif
  stain*=1.0-age*.3*(1.0-smoothstep(0.0,2.6,toTop))*(vT.w<.5?1.0:0.0);
  stain*=1.0-(.16+.2*age)*(1.0-smoothstep(0.0,1.5,abs(vUp)))*(vT.w<.5?1.0:0.0);
  if(vT.w>.5&&st==${S.FLAT_ROOF})stain*=.8+.25*own.x;
  vec3 col=t.rgb*mix(vec3(1.0),coat,wall)*mix(1.0,stain,max(wall,.4));
  // (each tenant's glass a little its own; the block's tone while its bays are too small to tell)
  col*=1.0+(tenant.y-.5)*.24*(1.0-detail)*(cell?1.0:0.0);
  // Streets are canyons: the lower floors get less of the sky.
  if(vT.w<.5)col*=mix(.8,1.0,smoothstep(0.0,9.0,vUp));
  diffuseColor.rgb=col;townGlass=glass;townShine=vT.w>.5?.25:mix(.3,1.0,smoothstep(2.0,30.0,vUp));
  townRough=mix(layer==31?.5:layer==28||(flags&${CLAD})!=0?.62:.88,.07,glass);
  townTilt=(vec2(h.y,h.z)-.5)*.05*glass*detail;
  #ifdef TOWN_RICH
  if(near>0.0||!cell){float k=cell?near:1.0-smoothstep(.02,.09,length(ux)+length(uy));if(k>0.0)townTilt+=(textureGrad(townSlope,vec3(uv,float(layer)),ux,uy).xy*2.0-1.0)*k*(layer==30||layer==31?1.0:layer==27?.35:.8);}
  #endif
  // Night (weather.js EFFECT_LIGHT: 1 by day, .62 at dusk, under .05 at night): about a quarter of the tenants are in,
  // their windows lit one by one up close, the block's glow farther off, the building's own share beyond that.
  float night=1.0-smoothstep(.08,.75,townLight);
  if(night>0.0&&cell&&glass>0.0){
   float blockDetail=1.0-smoothstep(.5,1.2,px/2.5),in1=pow(tenant.z,2.6)*(st==${S.CURTAIN}||st==${S.GRID}||st==${S.FINS}?.42:.75),shop=st==${S.SHOPS}?1.0:0.0;
   float lit=mix(mix(.2,in1,blockDetail),step(h.y,max(in1+.03,shop*.55)),detail);
   vec3 tone=mix(vec3(1.0,.66,.34),vec3(.72,.78,.86),step(.72,max(tenant.y,st==${S.OFFICE}||st==${S.CURTAIN}?.6+.4*tenant.y:0.0)));
   // Up close a room, not a lit panel: its lamp somewhere under the ceiling, the dark rising from the floor.
   vec2 lamp=(f-vec2(.3+.4*h.z,.8))*vec2(1.0+shop,1.6);float room=mix(1.0,(.12+.5*smoothstep(.12,.85,f.y))*(.55+1.5*exp(-7.0*dot(lamp,lamp)))*(1.0+.5*shop),1.0-smoothstep(.02,.16,px));
   totalEmissiveRadiance+=night*lit*glass*tone*(.35+3.2*min(.35,dot(t.rgb,vec3(.33))))*(1.0+shop)*(.55+.6*h.x)*room;
  }
 }
}`;
const FRAGMENT_FOG=`#ifdef USE_FOG
 // The skyline's towers stand beyond the fog's far end: their feet melt into the ground haze with the land round them,
 // but above it up to half of their own tone stays, so their facades, setbacks and lit blocks read through the haze.
 // Only where the fog reaches far (a clear day's Média view and beyond: a short view, a drizzle or the rain keep them in
 // it, as the land round them), and every tower is wholly fog before the view's far end cuts it (skylineFar: the
 // camera's far plane, main.js applyViewDistance; Curta's 1.9 km sliced the towers standing past it).
 #ifdef FOG_EXP2
  float fogFactor=1.0-exp(-fogDensity*fogDensity*vFogDepth*vFogDepth),fogReach=0.0;
 #else
  float fogFactor=smoothstep(fogNear,fogFar,vFogDepth),fogReach=fogFar;
 #endif
 if(vT.y>30.0&&vT.y<900.0)fogFactor=min(fogFactor,mix(1.0,.45,smoothstep(6.0,55.0,vUp)*smoothstep(1850.0,2300.0,fogReach)));
 fogFactor=max(fogFactor,smoothstep(skylineFar*.8,skylineFar*.97,vFogDepth));
 gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,fogFactor);
#endif`;
const sunCall='getDirectionalLightInfo( directionalLight, directLight );';
export function townMaterial({rich=true,reach=170}={}){
 const maps=pictures??{color:null,slope:null,mean:Array.from({length:CELLS},()=>new THREE.Vector3(.66,.63,.58))};
 const material=new THREE.MeshStandardMaterial({name:'Predios_fachadas',roughness:.86,metalness:0});
 const uniforms={townColor:{value:maps.color},townMean:{value:maps.mean},townLight:EFFECT_LIGHT,skylineFar:SKYLINE_FAR,townReach:{value:new THREE.Vector2(reach*.78,reach*.97)},...(rich?{townSlope:{value:maps.slope}}:{})};
 material.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,uniforms);
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>'+VERTEX_HEAD)
   .replace('#include <beginnormal_vertex>',TURN+`
#include <beginnormal_vertex>
 objectNormal=tN;
 if(tF.z>9.5&&tF.z<13.5)objectNormal=tF.z<11.5?normalize(vec3(0.0,abs((tF.z<10.5?.5:-.5)-.5*tB.y),tF.z<10.5?1.0:-1.0)):normalize(vec3(tF.z<12.5?1.0:-1.0,.5*(1.0-tB.x),0.0));`)
   .replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed=tP;'+ROOF_SHAPE+VERTEX_FACE);
  let lights=THREE.ShaderChunk.lights_fragment_begin;if(rich&&lights.includes(sunCall))lights=lights.replace(sunCall,sunCall+'\n\t\tif(UNROLLED_LOOP_INDEX==0)directLight.color*=1.0-.92*townSunk;');
  shader.fragmentShader=shader.fragmentShader.replace('#include <lights_pars_begin>','#include <lights_pars_begin>'+FRAGMENT_HEAD).replace('#include <color_fragment>','#include <color_fragment>'+FRAGMENT_FACE)
   .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=townRough;')
   .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
#ifdef TOWN_RICH
 normal=normalize(normal+townT*townTilt.x+townB*townTilt.y);
#endif`)
   .replace('#include <lights_physical_fragment>',`#include <lights_physical_fragment>
 // Window glass throws back more than plain dielectric (two faces, a film); down in the street it mirrors the other side.
 material.specularColor=mix(material.specularColor,vec3(.1,.105,.11),townGlass);`)
   .replace('#include <lights_fragment_begin>',lights)
   .replace('#include <lights_fragment_maps>','#include <lights_fragment_maps>\n#if defined(USE_ENVMAP)&&defined(STANDARD)\n radiance*=townShine;\n#endif')
   .replace('#include <fog_fragment>',FRAGMENT_FOG);
 };
 if(rich)material.defines={...material.defines,TOWN_RICH:''};
 material.customProgramCacheKey=()=>'town-v8-'+rich;material.userData.uniforms=uniforms;return material;
}
// Roofs take their shape in the vertex shader, boxes their sides: so do their shadows.
function townDepthMaterial(){
 const material=new THREE.MeshDepthMaterial();
 material.onBeforeCompile=shader=>{shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute vec3 tF;attribute vec4 tB;').replace('#include <begin_vertex>',TURN_SUN+'\n#include <begin_vertex>\ntransformed=tP;'+ROOF_SHAPE);};
 material.customProgramCacheKey=()=>'town-depth-v2';return material;
}

// ---------- Instances by square of town
class Grow{
 constructor(n){this.a=new Float32Array(n);this.n=0;}
 room(k){if(this.n+k>this.a.length){const b=new Float32Array(this.a.length*2+k);b.set(this.a);this.a=b;}return this.a;}
}
class Bucket{
 constructor(){this.m=new Grow(512);this.c=new Grow(96);this.p=new Grow(128);this.q=new Grow(128);this.count=0;this.low=[Infinity,Infinity,Infinity];this.high=[-Infinity,-Infinity,-Infinity];}
 put(x,y,z,sx,sy,sz,c,s,color,a0,a1,a2,a3,b0,b1,b2,b3){
  let {m}=this,a=m.room(16),n=m.n;a[n]=c*sx;a[n+2]=-s*sx;a[n+5]=sy;a[n+8]=s*sz;a[n+10]=c*sz;a[n+12]=x;a[n+13]=y;a[n+14]=z;a[n+15]=1;m.n+=16;
  let g=this.c;a=g.room(3);a[g.n]=color[0];a[g.n+1]=color[1];a[g.n+2]=color[2];g.n+=3;
  g=this.p;a=g.room(4);n=g.n;a[n]=a0;a[n+1]=a1;a[n+2]=a2;a[n+3]=a3;g.n+=4;g=this.q;a=g.room(4);n=g.n;a[n]=b0;a[n+1]=b1;a[n+2]=b2;a[n+3]=b3;g.n+=4;
  const r=Math.hypot(sx,sz)/2,{low,high}=this;if(x-r<low[0])low[0]=x-r;if(x+r>high[0])high[0]=x+r;if(z-r<low[2])low[2]=z-r;if(z+r>high[2])high[2]=z+r;if(y-sy*.2<low[1])low[1]=y-sy*.2;if(y+sy>high[1])high[1]=y+sy;this.count++;
 }
}
const rgb24=c=>c.reduce((s,v)=>s*256+Math.max(0,Math.min(255,Math.round(v*255))),0);
const shade=(c,k)=>[c[0]*k,c[1]*k,c[2]*k];
const blend=(a,b,k)=>[a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k,a[2]+(b[2]-a[2])*k];

// ---------- Paint (linear albedo): what walls are after some years of a Brazilian city's sun and rain
const TOWER_PAINT=[[[.6,.58,.53],3],[[.56,.52,.45],3],[[.55,.47,.35],2.4],[[.5,.49,.47],2.4],[[.42,.41,.39],1.6],[[.52,.4,.28],1.3],[[.43,.27,.19],1],[[.4,.45,.47],1.1],[[.47,.52,.46],.8],[[.56,.46,.39],1],[[.3,.29,.28],.6],[[.26,.15,.1],.7],[[.2,.26,.33],.6],[[.6,.55,.42],1.2]];
const HOUSE_PAINT=[[[.6,.58,.54],3],[[.58,.53,.42],2],[[.57,.46,.27],1.5],[[.54,.35,.22],1.2],[[.44,.21,.14],.8],[[.33,.45,.5],1],[[.37,.47,.36],1],[[.55,.42,.4],1],[[.48,.47,.45],1.4],[[.25,.36,.45],.5],[[.6,.56,.34],.9]];
const BRICK_TINTS=[[1,1,1],[.9,.86,.84],[1.08,1,.94],[.8,.78,.78]],ROOF_TINTS=[[1,1,1],[.78,.76,.76],[.62,.62,.64],[1.1,1.02,.96],[.9,.84,.8]],SHEET_TINTS=[[1,1,1],[.82,.83,.85],[1.15,1.14,1.1],[.75,.6,.5],[.66,.7,.72]];
const SIGN_PAINT=[[.45,.05,.04],[.05,.14,.36],[.5,.34,.03],[.04,.22,.1],[.5,.48,.45],[.5,.17,.03],[.06,.06,.07],[.24,.05,.2]];
const pick=(list,k)=>list[Math.min(list.length-1,Math.floor(k*list.length))];
const weighed=(list,k)=>{let t=0;for(const [,w] of list)t+=w;t*=k;for(const [v,w] of list){t-=w;if(t<=0)return v;}return list[0][0];};
function dice(seed){let t=seed>>>0;return ()=>{t=t+0x6D2B79F5>>>0;let r=Math.imul(t^t>>>15,1|t);r=r+Math.imul(r^r>>>7,61|r)^r;return ((r^r>>>14)>>>0)/4294967296;};}
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
// The shader's own draws (HASH), bit for bit, for what has to know which module a bay shows.
const float32=new Float32Array(1),word32=new Uint32Array(float32.buffer),FACE_SEED=Math.fround(.137);
export function townHash(gx,gy,seed){
 float32[0]=seed;let x=Math.imul(gx+4096,1664525)+1013904223>>>0,y=Math.imul(gy+4096,1664525)+1013904223>>>0,z=Math.imul(word32[0],1664525)+1013904223>>>0;
 const mix=()=>{x=x+Math.imul(y,z)>>>0;y=y+Math.imul(z,x)>>>0;z=z+Math.imul(x,y)>>>0;};mix();x=(x^x>>>16)>>>0;y=(y^y>>>16)>>>0;z=(z^z>>>16)>>>0;mix();return [(x>>>8)/16777216,(y>>>8)/16777216,(z>>>8)/16777216];
}
// Metres a bay of a house, a shop, a base, a shed, a rear wing: no width measured to the centimetre is a whole number of
// bays and a half (4.35 m of 2.9 m were one bay to the video chip and two here).
const HOME=2.9037,SHOP=3.5041,CELLAR=3.4039,SPAN=4.2043,WING=3.2039;
const bayCount=(L,bay)=>Math.max(1,Math.floor(L/Math.max(.5,bay)+.5));
// What leads to the street in a bay of a street front: 0 nothing (a window, a wall), 1 people (steps), 2 a car (a ramp).
function doorAt(style,i,n,seed,mask){
 const h=townHash(i,0,seed)[0];if(style===S.HOUSE){const own=townHash(-9,-9,seed)[0];return n<2?+(own<.5):i===mask?1:i===n-1&&n>2&&own<.6?2:0;}
 return style===S.SHOPS?i===mask||h<.93?1:2:style===S.LOBBY?i===mask?1:h<.3?2:0:style===S.GATE?i===mask?1:2:style===S.SHED?h<.7?2:0:0;
}
// The highest a door may stand over the pavement on steps of its own; over that the bay has a window.
const STAIR=1.05;

// ---------- One building being planned. Its own frame: a across its front (left to right as seen from the street), b in from
// the front, z over its street floor.
class Plan{
 constructor(town,{x,y,turn,W,D,H,floor,base,seed,near=false,far=false,party=[0,0,0,0],lapped=false,hill=0,kerb=false,over=0,ground=null,item=null}){
  Object.assign(this,{town,x,y,W,D,H,floor,base,near,far,party,lapped,hill,kerb,over,ground,item,block:far&&town.level.small});this.turn=turn;this.c=Math.cos(turn);this.s=Math.sin(turn);this.r=dice(seed);this.seed=(seed>>>0)%65521/65521;
 }
 // out: 'core' (the main volumes, seen from any distance), 'plan' (what the whole building has besides), 'relief' (by the lap).
 emit(out,kit,a,b,z,sx,sy,sz,k,color,A,B){
  // (one draw for all the relief's boxes, the ones that show their underside or not)
  if(out==='relief'){if(kit==='box')kit='slab';}else if(kit==='slab')kit='box';
  if(out!=='core'&&this.far||out==='relief'&&!this.near||!(sx>.01&&sy>.01&&sz>.01))return;
  const lx=a-this.W/2,lz=this.D/2-b,X=this.x+this.c*lx+this.s*lz,Y=this.y+this.s*lx-this.c*lz,c=k===0?this.c:k===1?-this.s:k===2?-this.c:this.s,s=k===0?this.s:k===1?this.c:k===2?-this.s:-this.c;
  this.town.bucket(out,kit,this.x,this.y,this.far).put(X,this.floor+z,-Y,sx,sy,sz,c,s,color,...A,...B);
 }
 // A point in front of a face k of a volume, s along it, o out of the wall: where it is, and the drawn ground there over the
 // street floor.
 place(k,[a0,a1,b0,b1],s,o){
  const a=k===0?a0+s:k===1?a1+o:k===2?a1-s:a0-o,b=k===0?b0-o:k===1?b0+s:k===2?b1+o:b1-s,lx=a-this.W/2,lz=this.D/2-b;return [this.x+this.c*lx+this.s*lz,this.y+this.s*lx-this.c*lz];
 }
 soil(k,q,s,o=.05){const p=this.place(k,q,s,o),z=this.ground(p[0],p[1]);return z==null||!Number.isFinite(z)?this.base-this.floor:z-this.floor;}
 // The highest and lowest ground in front of s0..s1.
 slope(k,q,s0,s1,o=.05){let hi=-Infinity,lo=Infinity;for(let i=0,n=Math.max(2,Math.ceil((s1-s0)/1.3));i<=n;i++){const z=this.soil(k,q,s0+(s1-s0)*i/n,o);if(z>hi)hi=z;if(z<lo)lo=z;}return {hi,lo};}
 // Is a point in front of a face clear of the next building and of the lap?
 clear(k,q,s,o){const p=this.place(k,q,s,o);return !this.town.built(p[0],p[1],this.item)&&!((this.town.lapNear(p[0],p[1],12)?.d??99)<11);}
 // A volume that may stand in the hill at its sides: the bays of its lowest floor whose openings the ground would cut are
 // blank (user: "Casas e prédios dentro do chão": windows sliced by the slope); where the hill reaches the floor over it,
 // that one is a volume of its own, and so on up.
 wall(out,q,z0,z1,faces,color,how={}){
  if(this.over<z0+.1)return this.box(out,q,z0,z1,faces,color,how);
  const {floors=1,bay=3}=how,[f,r=f,b=f,l=r]=faces,side=[r,b,l],fh=(z1-z0)/floors,length=[q[3]-q[2],q[1]-q[0],q[3]-q[2]],most=this.far?this.over:Math.max(...length.map((L,i)=>this.slope(i+1,q,0,L).hi));let front=f,z=z0,n=floors;
  for(;;){
   const shut=side.map((st,i)=>{const sill=SILL[st];if(sill==null||most<z+sill*fh)return 0;if(this.far)return 1;
    const N=bayCount(length[i],bay),w=length[i]/N,ok=[];for(let j=0;j<N;j++)ok.push(this.slope(i+1,q,j*w,(j+1)*w).hi<z+sill*fh);return openRun(ok);});
   if(n<2||most<z+fh*1.03){this.box(out,q,z,z1,[front,...side],color,{...how,floors:n,shut});return;}
   this.box(out,q,z,z+fh,[front,...side],color,{...how,floors:1,shut});z+=fh;n--;front=UPPER[front]??front;
  }
 }
 // The street doors of a front n bays wide, their floor at the pavement's highest point: on a street that falls away the
 // door goes to the bay that stands lowest over it, steps lead up to the ones left over it (a ramp to a garage), and where
 // it is more than STAIR under them the bays have windows. Returns the front's mask (its door's bay, and the bays kept).
 entry(style,bay,mask,seed=this.seed){
  if(this.far)return mask;
  const q=[0,this.W,0,this.D],n=bayCount(this.W,bay),w=this.W/n,gaps=[];for(let i=0;i<n;i++)gaps.push(-this.slope(0,q,(i+.12)*w,(i+.88)*w).lo);
  if(Math.max(...gaps)<.3)return mask;
  if(gaps[mask]>.35){let k=mask;for(let i=0;i<n;i++)if(gaps[i]<gaps[k]-.02&&doorAt(style,i,n,seed,mask)<2)k=i;mask=k;}
  // (steps need their room: not into the next building, not onto the lap, nor down a bank that falls faster than they do)
  const run=openRun(gaps.map((g,i)=>{const far=.5+g*1.75;return g<.4||(g<STAIR||i===mask&&g<STAIR*1.5)&&this.clear(0,q,(i+.5)*w,far)&&-this.slope(0,q,(i+.12)*w,(i+.88)*w,far).lo<g+.45;}));
  if(this.kerb)for(let i=0;i<n;i++){const kind=opens(run,i,n)&&gaps[i]>.3?doorAt(style,i,n,seed,mask):0;if(!kind)continue;
   if(kind===2){this.ramp(q,(i+.1)*w,(i+.9)*w);continue;}
   // (a row of shops shares its steps; a house's door has its own)
   let j=i+1;if(style===S.SHOPS)while(j<n&&opens(run,j,n)&&gaps[j]>.3&&doorAt(style,j,n,seed,mask)===1)j++;
   const half=style===S.SHOPS?.5*w:Math.min(.5*w,style===S.LOBBY?1.7:.95);this.steps(q,(i+.5)*w-half,(j-.5)*w+half);i=j-1;}
  return mask+64*run;
 }
 // (concrete the street has walked on for years: no paler than the pavement)
 trodden(){return shade([.19,.183,.17],.8+.35*townHash(3,5,this.seed)[0]);}
 steps(q,s0,s1){
  let n=1,g=0;for(let i=0;i<3;i++){g=-Math.min(this.slope(0,q,s0,s1).lo,this.slope(0,q,s0,s1,.4+.29*n).lo);n=clamp(Math.round(g/.175),2,11);}
  const c=this.trodden();for(let j=0;j<n;j++){const o=j?.45+.29*j:0;this.on('plan','box',0,q,s0,s1,j?o-.3:0,j?o:.45,-g-.3,-.02-j*g/n,j%2?c:shade(c,.97),{flags:0});}
 }
 ramp(q,s0,s1){
  let o=1,g=0;for(let i=0;i<3;i++){g=-this.slope(0,q,s0,s1,o).lo;o=clamp(g*2.7,.8,3);}
  const c=shade(this.trodden(),.72);this.on('plan','roof',0,q,s0,s1,0,o,-g-.04,-.015,c,{top:S.PLASTER,flags:0,packed:rgb24(c),x:1,y:-1,w:S.PLASTER});
 }
 // A volume a0..a1 x b0..b1 from z0 to z1; faces: styles of its front, right, back and left; bay: metres a module.
 // shut: the bays kept of its lowest floor, right, back and left (openRun); at: the volume whose draws it shares.
 box(out,[a0,a1,b0,b1],z0,z1,faces,color,{top=S.FLAT_ROOF,floors=1,bay=3,mask=0,flags=0,kit='box',H=this.H,shut=null,at=null}={}){
  if(shut)flags+=shut[0]*8+shut[1]*256+shut[2]*8192;
  const [f,r=f,b=f,l=r]=faces;
  this.emit(out,kit,(a0+a1)/2,(b0+b1)/2,z0,a1-a0,z1-z0,b1-b0,0,color,[this.seed+(at?.[0]??a0)*.013+(at?.[2]??b0)*.0071,f+64*r+4096*b+262144*l,top+64*flags,floors],[bay,mask,z0,H]);
 }
 // Something on a face k of a volume: s0..s1 along it (from its left as seen from outside), o0..o1 out from the wall.
 on(out,kit,k,[a0,a1,b0,b1],s0,s1,o0,o1,z0,z1,color,{style=S.PLASTER,top=style,floors=1,bay=3,mask=0,flags=FOLD,packed=null,x=null,y=null,w=null}={}){
  const s=(s0+s1)/2,o=(o0+o1)/2,a=k===0?a0+s:k===1?a1+o:k===2?a1-s:a0-o,b=k===0?b0-o:k===1?b0+s:k===2?b1+o:b1-s;
  this.emit(out,kit,a,b,z0,s1-s0,z1-z0,o1-o0,k,color,[this.seed+s0*.017+z0*.0031,packed??style+64*style+4096*style+262144*style,top+64*flags,floors],[x??bay,y??mask,z0,w??this.H]);
 }
 // A roof over a0..a1 x b0..b1, its ridge along a or b. ridge: 1 a gable, less a hip; lean: 1 one slope, its ridge over
 // the front (along a) or the right side (along b), -1 the other way.
 roof(out,[a0,a1,b0,b1],z,rise,along,{ridge=1,lean=0,style=S.TILE_ROOF,color=[1,1,1],wall=[.5,.48,.44],gable=S.PLASTER,flip=0}={}){
  const w=a1-a0,d=b1-b0;this.emit(out,'roof',(a0+a1)/2,(b0+b1)/2,z,along==='a'?w:d,rise,along==='a'?d:w,(along==='a'?0:1)+flip,color,[this.seed+a0*.01,rgb24(wall),style,1],[ridge,lean,z,gable]);
 }
 drum(out,a,b,z0,z1,r,color,{kit='drum',style=S.PLAIN,top=style,floors=1,bay=3}={}){this.emit(out,kit,a,b,z0,r*2,z1-z0,r*2,0,color,[this.seed,style,top,floors],[bay,0,z0,this.H]);}
 // The base down to the ground on a slope, blank where the hill rises; where it stands a storey out of it, near the lap: a
 // garage on the ground at its own door, small windows under each floor, all of them whole over the ground.
 // It stands a hair inside the walls over it and rises behind their foot: edge to edge the light behind showed through the joint, a hair outside its own top caught the sun, both a
 // line of white dots. piers: a shed's columns come down over it, no opening behind one.
 foot(color,piers=false){
  const deep=this.floor-this.base;if(deep<.02)return;const q=[0,this.W,0,this.D],e=this.far?0:.004,tall=deep>2.6,c=shade(color,tall?.92:.72);
  this.box('core',[q[0]+e,q[1]-e,q[2]+e,q[3]-e],-deep,e*2,[S.PLASTER],c,{top:S.PLASTER,at:q});
  if(!tall||!this.kerb)return;
  for(let k=0;k<4;k++){if(k&&this.party[k]>0)continue;const L=k%2?q[3]-q[2]:q[1]-q[0],n=bayCount(L,CELLAR),w=L/n,step=L/Math.max(2,Math.round(L/6)),apart=s=>piers&&k!==2?Math.abs(s-Math.round(s/step)*step)-.24:9;let doors=0;
   for(let i=0;i<n;i++){const h=townHash(i,k+20,this.seed),{hi,lo}=this.slope(k,q,(i+.1)*w,(i+.9)*w),room=apart((i+.5)*w);let free=-hi;
    if(free<1.35||!this.clear(k,q,(i+.5)*w,1.2))continue;
    if(free>2.75&&hi-lo<.3&&doors<3&&w>2.4&&room>Math.min(1.25,w*.42)&&(h[0]<.4||!doors&&i>n-2)){const half=Math.min(1.25,w*.42);doors++;this.on('plan','box',k,q,(i+.5)*w-half,(i+.5)*w+half,-.02,.045,hi+.02,hi+2.42,c,{top:S.PLASTER,packed:S.DOOR+266304*S.PLASTER,flags:0});free=-hi-2.5;}
    // (a column of them, one a floor, as the stairs and bathrooms down there are)
    if(h[1]<.5&&room>.34)for(let z=-.5;-z+1.05<free;z-=2.9){const wide=h[2]<.45&&room>.8&&-z+1.5<free,a=wide?.8:.34,t=wide?1.25:.76;this.on('plan','box',k,q,(i+.5)*w-a,(i+.5)*w+a,-.02,.035,z-t,z,c,{top:S.PLASTER,packed:(wide?S.GRILLE:S.HATCH)+266304*S.PLASTER,flags:0});}}
  }
 }
}

// Past the grid a light build shows each building as the one box it is from there.
function block(P,faces,color,top=S.FLAT_ROOF,bay=3){P.box('core',[0,P.W,0,P.D],0,P.H*(top===S.FLAT_ROOF?1:.94),faces,color,{floors:Math.max(1,Math.round(P.H/3.1)),bay,top});}

// ---------- Blocks and towers
// The plan of a shaft w x d as rectangles: whole, two blocks joined by a core between light wells (the old city's), an L, or
// wings round a yard.
function wings(r,w,d,far,plain){
 const k=r(),whole=[[0,w,0,d]];if(plain||Math.min(w,d)<13||far&&k<.5)return whole;
 if(w>32&&d>22){const t=11+r()*3;return k<.45?[[0,w,0,t],[0,t,t,d],[w-t,w,t,d]]:k<.75?[[0,w,0,t],[0,t,t,d-t],[w-t,w,t,d-t],[0,w,d-t,d]]:[[0,w,0,t],[(w-t)/2,(w+t)/2,t,d]];}
 if(d>17&&w>=13){const well=Math.min(w*.24,2.2+r()*2),f=d*(.3+r()*.12),b=d*(.28+r()*.12),L=k<.8?well:0,R=k<.55||k>=.8?well:0;return [[0,w,0,f],[L,w-R,f,d-b],[0,w,d-b,d]];}
 if(w>19&&k<.7){const t=d*(.5+r()*.15),u=w*(.38+r()*.2);return k<.35?[[0,w,0,t],[0,u,t,d]]:[[0,w,0,t],[w-u,w,t,d]];}
 return whole;
}
const outer=(P,[a0,a1,b0,b1],faces,inner)=>[b0<.01?faces[0]:inner,a1>P.W-.01?faces[1]:inner,b1>P.D-.01?faces[2]:inner,a0<.01?faces[3]:inner];
function balconies(P,rect,k,bays,mask,z0,fh,n,depth,{kit,style,color,slab}){
 const L=k%2?rect[3]-rect[2]:rect[1]-rect[0],bw=L/bays;let from=-1;
 for(let i=0;i<=bays;i++){const on=i<bays&&mask>>i&1;if(on&&from<0)from=i;
  // (neighbouring bays of one flat share a balcony, two at most)
  if(from>=0&&(!on||i-from===2)){const s0=from*bw+.12,s1=i*bw-.12;
   for(let j=0;j<n;j++)P.on('relief',kit,k,rect,s0,s1,0,depth,z0+j*fh+.04,z0+j*fh+1.1,color,{top:style,packed:rgb24(slab)});from=on?i:-1;}
 }
}
function tower(P){
 const {W,D,H,r,party,far}=P,k=r(),paint=shade(weighed(TOWER_PAINT,r()),.86+r()*.28),pale=blend(paint,[.62,.6,.56],.55),dark=shade(paint,.6);
 const kind=H>24&&W>13&&D>13&&k<.1?'curtain':k<.24&&H>14?'office':k<.36&&H>18?'grid':H>42&&W>17&&D>17&&k<.62?'recent':H>16&&k<.72?'flats':'old';
 const shops=r()<(H<50?.62:.45),gh=Math.min(H*.45,kind==='curtain'?5.4:shops?3.9+r()*.7:3.3),n=Math.max(1,Math.round((H-gh)/(kind==='office'||kind==='curtain'?3.35:2.95))),fh=(H-gh)/n,bay=kind==='old'?2.7+r()*.5:2.9+r()*.6,clad=(kind==='flats'||kind==='old')&&r()<.45?CLAD:0;
 if(P.block)return block(P,kind==='office'?[S.OFFICE,S.PARTY]:kind==='curtain'?[S.CURTAIN]:kind==='grid'?[S.GRID,S.PARTY,S.SLIDE]:[S.SLIDE,r()<.4?S.PARTY:S.SLIDE,S.SLIDE],paint);
 const blank=i=>party[i]===1?S.PARTY:null,street=shade(blend(paint,[.4,.38,.36],.35),.95);
 // The street storey, the full footprint; its front sometimes back under the floors above.
 const lobby=Math.floor(r()*Math.max(1,Math.round(W/3.5))),back=shops&&r()<.4&&D>12?1:0;
 P.foot(blend(street,paint,.5));
 // (garages on its sides only where the ground runs level by them: on a slope their doors would hang over it, or be cut)
 const foot=[0,W,back,D],flank=k=>{if(P.far)return P.floor-P.base>1.5?S.SERVICE:S.BASE;const {hi,lo}=P.slope(k,foot,0,D-back);return hi<.04&&lo>-.36?S.BASE:S.SERVICE;};
 const entry=kind==='curtain'&&!shops?0:P.entry(shops?S.SHOPS:S.LOBBY,SHOP,lobby,P.seed+back*.0071);
 P.wall('core',foot,0,gh,[shops?S.SHOPS:kind==='curtain'?S.CURTAIN:S.LOBBY,blank(1)??flank(1),blank(2)??S.SERVICE,blank(3)??flank(3)],street,{bay:SHOP,mask:entry});
 if(back)P.box('relief',[0,W,0,back+.05],gh-.3,gh,[S.PLAIN],pale,{kit:'slab',top:S.PLASTER});
 if(P.near)street1(P,W,back,gh,shops,lobby,entry%64,entry>>6);
 let front=S.SLIDE,rear=S.SLIDE,side=r()<.22?S.PARTY:r()<.3?S.SERVICE:S.SLIDE,mask=0,depth=0,wall=paint,flags=clad|(kind==='flats'&&r()<.35?TWO_TONE:0);
 const at=[0,W,0,D];
 if(kind==='recent'){
  // Garages under the whole lot, a slender tower set back on them.
  const pn=1+Math.floor(r()*2.6),ph=gh+pn*2.9,m=[W,D].map(v=>Math.min((v-11)/2,2.5+r()*3.5));P.wall('core',at,gh,ph,[S.LOUVRE,blank(1)??S.LOUVRE,blank(2)??S.LOUVRE,blank(3)??S.LOUVRE],pale,{floors:pn});
  const rect=[m[0],W-m[0],m[1],D-m[1]],tn=Math.max(3,Math.round((H-ph)/3)),th=(H-ph)/tn,bays=Math.max(2,Math.round((rect[1]-rect[0])/3.3)),sideBays=Math.max(2,Math.round((rect[3]-rect[2])/3.3));
  mask=bays<=3?(1<<bays)-1:1|1<<Math.min(22,bays)-1|(r()<.5?2|1<<Math.min(22,bays)-2:0);const light=blend(paint,[.62,.61,.58],.7);
  P.box('core',rect,ph,H,[S.BALCONY,S.SLIDE,S.BALCONY,S.SLIDE],light,{floors:tn,bay:(rect[1]-rect[0])/bays,mask,flags:r()<.5?TWO_TONE:0});
  const guard={kit:'balcony',style:r()<.75?S.GLASS:S.PLASTER,color:r()<.75?[.2,.27,.27]:light,slab:light};
  for(const f of [0,2])balconies(P,rect,f,bays,mask,ph,th,tn,1.5,guard);
  // The dark band that runs up the middle, a frame round the top.
  if(P.near)for(const f of [1,3])P.on('relief','box',f,rect,(rect[3]-rect[2])*.42,(rect[3]-rect[2])*.58,0,.35,ph,H+1.2,dark,{flags:0});
  crown(P,[rect],H,light,{lift:true,frame:r()<.5});return;
 }
 if(kind==='flats'||kind==='old'&&r()<.3){
  const bays=Math.max(1,Math.round(W/bay));
  if(W>8&&D>9&&r()<.72){front=S.BALCONY;depth=1.1;const p=r(),m=Math.min(22,bays),all=(1<<m)-1;mask=p<.3?all:p<.6?1|1<<m-1|(m>5?3<<(m>>1)-1:0):0x555555<<(r()<.5?1:0)&all;if(!mask)mask=1;}
 }else if(kind==='office'){front=S.OFFICE;rear=r()<.6?S.OFFICE:S.SLIDE;side=r()<.25?S.PARTY:r()<.4?S.SLIDE:S.OFFICE;}
 else if(kind==='grid'){front=r()<.5?S.GRID:S.FINS;rear=S.SLIDE;side=r()<.35?S.PARTY:S.SLIDE;wall=blend(paint,[.5,.48,.44],.6);}
 else if(kind==='curtain'){front=rear=side=S.CURTAIN;flags=0;}
 else if(r()<.5)front=rear=S.SHUTTER;
 if(front===S.BALCONY&&r()<.35)rear=S.SERVICE;
 const mural=P.near&&P.lapped&&H>20&&P.town.level.rich&&r()<.3,faces=[front,blank(1)??side,blank(2)??rear,blank(3)??side],inner=S.SERVICE,rects=wings(r,W,D,far,P.town.level.small).map(q=>[q[0],q[1],q[2]<.01?depth:q[2],q[3]]);
 // The old town's by-law crown: the top floors step back from the street.
 // (as many as leave the last one a room's width)
 const wanted=(kind==='old'||kind==='flats'&&r()<.3)&&H>17&&D>11?1+Math.floor(r()*2.6):0,inset=2+r(),F=rects[0],slim=(party[3]>0?0:.7)+(party[1]>0?0:.7);
 const steps=Math.max(0,Math.min(wanted,Math.floor((F[3]-F[2]-4)/inset),slim?Math.floor((F[1]-F[0]-5)/inset/slim):9)),stepFloors=steps?1+Math.floor(r()*1.6):0;
 const shaftTop=H-steps*stepFloors*fh;
 rects.forEach((q,i)=>{const own=outer(P,q,faces,inner);if(q[2]<=depth+.01)own[0]=front;const z=i===0?shaftTop:H,m=Math.round((z-gh)/fh);if(m<1)return;
  // (blank gables by the viaduct are São Paulo's open-air gallery)
  if(mural)for(const f of [1,2,3])if(own[f]===S.PARTY)own[f]=S.MURAL;
  P.wall('core',q,gh,z,own,wall,{floors:m,bay:q[1]-q[0]>=W-.01?W/Math.max(1,Math.round(W/bay)):bay,mask,flags});});
 let below=F;for(let i=0;i<steps;i++){const m=inset*(i+1),L=party[3]>0?0:m*.7,R=party[1]>0?0:m*.7,q=[F[0]+L,F[1]-R,F[2]+m,F[3]];const z=shaftTop+i*stepFloors*fh;
  P.box('core',q,z,i===steps-1?H:z+stepFloors*fh,[front===S.BALCONY?S.SLIDE:front,blank(1)??side,rear,blank(3)??side],wall,{floors:stepFloors,bay,flags});if(P.near&&i)P.on('relief','box',0,below,.1,below[1]-below[0]-.1,-.18,-.05,z,z+.95,pale,{flags:0});below=q;}
 if(P.near)relief(P,{kind,rects,F,gh,fh,n:Math.round((shaftTop-gh)/fh),shaftTop,front,rear,faces,mask,depth,bay,paint:wall,pale,dark,steps,mural});
 crown(P,steps?rects.slice(1).concat([[F[0]+inset,F[1]-inset,F[2]+inset*steps,F[3]]]):rects,H,wall,{lift:H>14,frame:kind==='curtain'||kind==='office'&&r()<.5,edges:rects,pale,first:shaftTop});
}
// What the street sees of a street storey up close: a marquee over the pavement, the shops' boards, their awnings.
// (lobby: the bay its door was drawn in, which paces the signs; door: where it went, kept: the bays that are still shops)
function street1(P,W,back,gh,shops,lobby,door,kept){
 const {r}=P,at=[0,W,back,P.D],rich=P.town.level.rich;
 if(r()<(shops?.6:.35))P.on('relief','slab',0,[0,W,0,P.D],.1,W-.1,0,.55,gh-.28,gh-.08,shade([.5,.49,.46],.7+r()*.4),{flags:0});
 if(!shops||!rich)return;const bays=bayCount(W,SHOP),bw=W/bays;
 for(let i=0;i<bays;){const m=Math.min(bays-i,1+Math.floor(r()*2.5));if(i<=lobby&&lobby<i+m){i=lobby===i?i+1:lobby;continue;}
  const c=pick(SIGN_PAINT,r()),board=r()<.78,awning=r()<.3;if(!opens(kept,i,bays)||!opens(kept,i+m-1,bays)||door>=i&&door<i+m){i+=m;continue;}
  if(board)P.on('relief','box',0,at,i*bw+.15,(i+m)*bw-.15,.02,.16,gh-1.05,gh-.38,c,{style:S.PLAIN,flags:0});
  if(awning)P.on('plan','roof',0,at,i*bw+.2,(i+m)*bw-.2,0,.95,gh-1.5,gh-1.08,c,{top:S.PLAIN,flags:0,packed:rgb24(c),x:1,y:-1,w:S.PLAIN});i+=m;}
}
function relief(P,{kind,rects,F,gh,fh,n,shaftTop,front,faces,mask,depth,bay,paint,pale,dark,steps,mural}){
 const {r,W}=P,rich=P.town.level.rich,bays=Math.max(1,Math.round((F[1]-F[0])/bay)),bw=(F[1]-F[0])/bays;
 // A band round the block; the ones behind it that share its side walls carry it on to their own far corner (it stopped half
 // way along a flat wall), each starting where the one before it ends.
 const ring=(q,z0,z1,out,c)=>{if(mural)return P.on('relief','slab',0,q,0,q[1]-q[0],-.02,out,z0,z1,c);
  rects.forEach((e,i)=>{if(i&&!(e[0]<.01||e[1]>W-.01)||i&&z1>P.H+.3)return;if(!i){if(z0>shaftTop)return;e=q;}
   P.box('relief',[e[0]-(e[0]<.01&&P.party[3]?0:out),e[1]+(e[1]>W-.01&&P.party[1]?0:out),e[2]+(i?out:-out),e[3]+(e[3]>P.D-.01&&P.party[2]?0:out)],z0,z1,[S.PLASTER],c,{kit:'slab',top:S.PLASTER});});};
 if(mask&&front===S.BALCONY){const g=r(),kit=g<.4?'bars':'balcony',style=g<.72?S.PLASTER:S.GLASS,slab=pale;balconies(P,F,0,bays,mask,gh,fh,n,depth,{kit,style:kit==='bars'?S.PLAIN:style,color:kit==='bars'?pick([[.05,.05,.05],[.5,.5,.48],[.12,.1,.08]],r()):style===S.GLASS?[.2,.27,.26]:r()<.5?paint:pale,slab});}
 if(!rich)return;
 // (the blocks behind go on up past the terraces of the front one)
 const all=rects.length>1?Math.round((P.H-gh)/fh):n;
 // Slab edges, floor by floor, on the front block; or bands under the windows on the offices.
 if(kind==='office'){const out=.16+r()*.2,h=fh*.3,c=r()<.5?pale:dark;for(let j=0;j<=all;j++)ring(F,gh+j*fh-.12,gh+j*fh+(j<n?h:.3),out,c);}
 else if(front===S.GRID||front===S.FINS){
  // A deep concrete frame of its own in front of the glass.
  const out=.55,c=blend(pale,[.5,.49,.46],.5),every=bw>2.6?2:1;for(let j=0;j<=n;j++)P.on('relief','slab',0,F,0,F[1]-F[0],-.02,out,gh+j*fh-.1,gh+j*fh+.08,c);
  for(let i=0;i<=bays*every;i++){const s=i*bw/every;P.on('relief','box',0,F,Math.max(0,s-.07),Math.min(F[1]-F[0],s+.07),-.02,out,gh,shaftTop,c);}
 }else if(kind!=='curtain'){
  if(r()<.62){const out=.05+r()*.06,c=r()<.6?pale:dark;for(let j=1;j<=all;j++)ring(F,gh+j*fh-.16,gh+j*fh+.06,out,c);}
  // Piers between the bays, foot to cornice.
  if(front!==S.BALCONY&&r()<.55){const every=1+Math.floor(r()*2.4),c=r()<.5?pale:paint;for(let i=0;i<=bays;i+=every)P.on('relief','box',0,F,clamp(i*bw-.18,0,F[1]-F[0]-.36),clamp(i*bw+.18,.36,F[1]-F[0]),-.02,.2,gh,shaftTop+.1,c);}
  // Air conditioners where their owners hung them.
  // (not in a bay whose picture has one of its own: two hung one through the other; nor in the hill)
  const some=r()*.16,at0=r()*.3-.35,seed=Math.fround(P.seed+F[0]*.013+F[2]*.0071),step=F[1]-F[0]>=W-.01?W/Math.max(1,Math.round(W/bay)):bay,hillside=P.over>gh;for(const k of [0,1,2,3]){if(k&&(faces[k]===S.PARTY||mural)||k===0&&front===S.BALCONY&&r()<.6)continue;const L=k%2?F[3]-F[2]:F[1]-F[0],m=bayCount(L,step),w=L/m,style=k?faces[k]:front,own=Math.fround(seed+Math.fround(k*FACE_SEED));
   for(let i=0;i<m;i++)for(let j=0;j<n;j++)if(r()<some&&!(k===0&&mask>>i&1)&&!((style===S.SLIDE||style===S.BALCONY)&&townHash(i,j,own)[0]>=.88)&&!(hillside&&P.soil(k,F,(i+.5)*w)>gh+j*fh))P.on('relief','box',k,F,(i+.5+at0)*w,(i+.5+at0)*w+.9,0,.34,gh+j*fh+.27,gh+j*fh+.86,shade([.55,.54,.5],.8+r()*.3),{top:S.PLAIN,packed:S.UNIT+266304*S.PLAIN});}
 }
 // The cornice under the terraces and the roof.
 ring(F,shaftTop-.05,shaftTop+.22,steps?.35:.22,pale);
}
// What stands on a roof: the parapet, the lift room and its tank, aerials.
function crown(P,rects,H,color,{lift=true,frame=false,edges=rects,pale=color,first=H}={}){
 const {r}=P,q=rects.reduce((a,b)=>(b[1]-b[0])*(b[3]-b[2])>(a[1]-a[0])*(a[3]-a[2])?b:a),w=q[1]-q[0],d=q[3]-q[2],t=.18,up=frame?1.8+r()*1.6:.7+r()*.4;
 if(!P.far)edges.forEach((e,i)=>{const z=i===0?first:H;for(const [k,L] of [[0,e[1]-e[0]],[1,e[3]-e[2]],[2,e[1]-e[0]],[3,e[3]-e[2]]])P.on('plan','box',k,e,0,L,-t,0,z,z+up,color,{flags:0});});
 if(!lift||w<4||d<4)return;
 const lw=clamp(w*(.25+r()*.2),3,9),ld=clamp(d*(.25+r()*.25),3,8),a=q[0]+w*(.3+r()*.4),b=q[2]+d*(.35+r()*.35),lh=2.8+r()*2.2,room=[clamp(a-lw/2,q[0],q[1]-lw),0,clamp(b-ld/2,q[2],q[3]-ld),0];room[1]=room[0]+lw;room[3]=room[2]+ld;
 if(!P.far||!P.town.level.small||H>40)P.box('core',room,H,H+lh,[S.PARTY],shade(color,.9),{bay:3});
 if(P.far)return;
 if(r()<.75){const g=r();if(g<.45){const s=.32+r()*.25;P.box('plan',[room[0]+lw*(.5-s),room[0]+lw*(.5+s),room[2]+ld*.15,room[2]+ld*.85],H+lh,H+lh+1.4+r(),[S.PLASTER],shade(pale,.85));}
  else for(let i=0,m=1+Math.floor(r()*3);i<m;i++)P.drum('plan',clamp(room[1]+1.3+i*1.9,q[0]+1,q[1]-1),room[2]+ld*.5,H+.3,H+1.9,.8,pick([[.06,.17,.36],[.38,.38,.36],[.08,.2,.4]],r()));}
 if(r()<.55){const m=1+Math.floor(r()*3);for(let i=0;i<m;i++){const x=room[0]+r()*lw,y=room[2]+r()*ld,h=3+r()*5;P.box('plan',[x,x+.07,y,y+.07],H+lh,H+lh+h,[S.PLAIN],[.3,.3,.3]);if(r()<.6)P.box('plan',[x-.5,x+.57,y,y+.05],H+lh+h*.8,H+lh+h*.8+.05,[S.PLAIN],[.3,.3,.3]);}}
}

// ---------- Houses: the lots of a block
const YARD_WALL=1.9;
function house(P,{party}){
 const {W,D,H,r,far}=P,near=P.near&&P.town.level.rich,k=r(),paint=shade(weighed(HOUSE_PAINT,r()),.85+r()*.3),trim=blend(paint,[.62,.61,.58],.6);
 const poor=k<.3,kind=H-P.hill<3.3&&k<.5?'sheet':poor?'slab':k<.42?'front':'tiled';
 if(P.block)return block(P,[S.HOUSE,S.HOUSE_SIDE],paint,poor?S.FLAT_ROOF:S.TILE_ROOF);
 // The yard in front, behind its wall and gate; the house; a lower wing at the back.
 let yard=D>10.5&&W>4.5&&r()<.62&&!P.hill?1.8+r()*Math.min(3.5,D-10):0;
 // (no yard where the ground climbs in it: it would come up through its floor and over the door's step)
 if(yard&&!far&&P.over>.03&&P.slope(0,[0,W,yard,D],0,W).hi>.03)yard=0;
 const rest=D-yard,main=rest>13?clamp(rest*(.55+r()*.2),8,13):rest,at=[0,W,yard,yard+main],span=Math.min(W,main);
 const pitch=kind==='sheet'||kind==='front'?.16:.36+r()*.16,along=kind==='tiled'&&W>main*1.25||kind==='tiled'&&r()<.4&&W>main*.8?'a':'b',half=(along==='a'?main:W)/2,rise=kind==='slab'?0:Math.min((H-P.hill)*.42,pitch*(kind==='tiled'?half:half*1.4));
 const eave=Math.max(2.4,H-rise),floors=clamp(Math.round(eave/2.95),1,9),brick=poor&&r()<.72,wall=brick?pick(BRICK_TINTS,r()):paint,door=Math.floor(r()*Math.max(1,Math.round(W/2.9))),mask=yard?door:P.entry(S.HOUSE,HOME,door);
 const sides=[1,2,3].map(i=>brick?S.BRICK:party[i]>0?S.PARTY:S.HOUSE_SIDE);P.foot(paint);
 P.wall('core',at,0,eave,[S.HOUSE,...sides],wall,{floors,bay:HOME,mask});
 // (a rainwater pipe down a side, between two of its bays)
 if(near&&!brick)for(const k of [1,2,3]){const L=k===2?W:main,n=bayCount(L,HOME),h=townHash(k,41,P.seed);if(party[k]>0||n<2||h[0]>.5)continue;
  const s=(1+Math.floor(h[1]*(n-1)))*L/n;P.on('relief','box',k,at,s-.05,s+.05,0,.1,main>D-.01?P.base-P.floor:0,eave-.04,h[2]<.5?shade(paint,.7):[.2,.2,.19],{style:S.PLAIN});}
 // (bare brick all round: only the front, with its openings, was ever plastered, now and then painted)
 if(brick)P.on(P.far?'core':'plan','box',0,at,0,W,-.05,.03,0,eave,r()<.5?paint:[.44,.42,.39],{top:S.PLASTER,packed:S.HOUSE+266304*S.PLASTER,floors,bay:HOME,mask,flags:0});
 if(kind==='tiled'){
  const o=.45,q=[party[3]>0?0:-o,W+(party[1]>0?0:o),yard-o,yard+main+(party[2]>0?0:o)],g=r(),long=along==='a'?q[1]-q[0]:q[3]-q[2],short=along==='a'?q[3]-q[2]:q[1]-q[0],hip=clamp(1-short/long,.02,.9);
  P.roof('core',q,eave,rise,along,{ridge:g<.45?1:hip,color:shade(pick(ROOF_TINTS,r()),.62+r()*.26),wall:paint});
 }else if(kind==='slab'){
  // The slab waiting for the next floor: a parapet begun, bare columns with their rebar, the blue tank.
  const lip=.25+r()*.7;P.box('core',[-.07,W+.07,yard-.08,yard+main+.07],eave-.18,eave+.16,[S.PLASTER],[.42,.41,.38]);
  if(!far){if(r()<.7)for(const i of [0,1,3])P.on('plan','box',i,at,0,i===0?W:main,-.14,0,eave+.16,eave+.16+lip,brick?pick(BRICK_TINTS,r()):paint,{style:brick?S.BRICK:S.PLASTER,flags:0});
   if(r()<.75){const a=1.2+r()*(W-2.4),b=yard+1.2+r()*(main-2.4),c=pick([[.05,.17,.4],[.06,.2,.42],[.42,.41,.38]],r()),up=r()<.5?.9:0;if(up)P.box('plan',[a-.6,a+.6,b-.6,b+.6],eave+.16,eave+.16+up,[S.BRICK],[1,1,1]);P.drum('plan',a,b,eave+.16+up,eave+1.3+up,.72,c);P.drum('plan',a,b,eave+1.3+up,eave+1.42+up,.78,shade(c,1.15));}
   if(near&&r()<.4)for(const [a,b] of [[.2,yard+.2],[W-.2,yard+.2],[.2,yard+main-.2],[W-.2,yard+main-.2]])for(const [i,j] of [[-.07,-.07],[.07,.07]])P.box('relief',[a+i-.012,a+i+.012,b+j-.012,b+j+.012],eave+.1,eave+.8+r()*.4,[S.PLAIN],[.16,.07,.04]);
   if(r()<.3){const c=pick(SHEET_TINTS,r()),z=eave+2.5;P.roof('plan',[.3,W-.3,yard+main*.35,yard+main-.2],z,.45,'a',{lean:1,style:S.SHEET_ROOF,color:c,gable:S.PLAIN});for(const [a,b] of [[.4,yard+main*.37],[W-.4,yard+main*.37],[.4,yard+main-.35],[W-.4,yard+main-.35]])P.box('plan',[a-.07,a+.07,b-.07,b+.07],eave+.1,z+.1,[S.PLASTER],[.4,.38,.35]);}}
 }else{
  // Corrugated sheets falling to the back, behind a parapet on the street or bare.
  P.roof('core',[-.1,W+.1,yard+.1,yard+main+.25],eave,rise,'a',{lean:1,style:S.SHEET_ROOF,color:shade(pick(SHEET_TINTS,r()),.8+r()*.4),wall:paint});
  if(kind==='front'&&!far)P.on('plan','box',0,at,0,W,-.16,.04,eave-.1,eave+rise+.35,trim,{flags:0});
 }
 if(rest>main+1.5&&!far){const w=W*(.5+r()*.5),left=r()<.5,q=[left?0:W-w,left?w:W,yard+main,D],h=Math.min(2.7+r()*.4,eave);P.wall('plan',q,0,h,[S.HOUSE_SIDE],shade(paint,.92),{bay:WING});P.roof('plan',[q[0],q[1],q[2],q[3]+.2],h,.4,'a',{lean:-1,style:r()<.5?S.SHEET_ROOF:S.TILE_ROOF,color:pick(SHEET_TINTS,r()),wall:paint});}
 if(yard>1){const h=YARD_WALL+r()*.6,open=r()<.25,bay=clamp(W/2,2.6037,4.0047),gate=r()<.6?0:1;P.box('plan',[0,W,0,.16],0,h,open?[S.PLASTER]:[S.GATE,S.PLASTER,S.PLASTER,S.PLASTER],shade(trim,.9),{bay,mask:open?0:P.entry(S.GATE,bay,gate),top:S.PLASTER});
  if(!far)for(const i of [1,3])if(!(party[i]>0&&r()<.5))P.on('plan','box',i,[0,W,0,yard],0,yard,-.14,0,0,h*.95,shade(paint,.85),{flags:0});}
 if(near){
  // A slab over the door, an air conditioner, a dish on the roof's edge.
  if(floors>1&&r()<.5)P.on('relief','slab',0,at,.3,W*(.4+r()*.5),0,.8,2.75,2.9,trim);
  if(floors>1&&r()<.45)P.on('relief','balcony',0,at,W*.1,W*(.45+r()*.45),0,1,2.95,3.95,paint,{top:S.PLASTER,packed:rgb24(trim)});
  // (the air conditioner between two bays: over a door or a window it hid half of it)
  if(r()<.5){const k=r()<.6?0:party[1]>0?0:1,L=k?main:W,n=bayCount(L,HOME),s=(1+Math.floor(r()*(n-1)))*L/n,tone=.8+r()*.3;
   if(n>1)P.on('relief','box',k,at,s-.42,s+.42,0,.34,eave-1.02,eave-.44,shade([.55,.54,.5],tone),{top:S.PLAIN,packed:S.UNIT+266304*S.PLAIN});}
 }
}
// Sheds: spans of corrugated roof over sheet, block or brick walls, big doors on the street.
function shed(P,{party}){
 const {W,D,H,r}=P,deep=D>W*1.05,cross=deep?W:D,spans=Math.max(1,Math.round(cross/(15+r()*7))),sw=cross/spans,saw=spans>2&&r()<.35,rise=Math.min((H-P.hill)*.3,sw*(saw?.2:.1+r()*.06)),eave=H-rise;
 const g=r(),style=g<.45?S.SHEET:S.PLASTER,wall=style===S.SHEET?shade(pick(SHEET_TINTS,r()),.9+r()*.3):shade(weighed(HOUSE_PAINT,r()),.9),sheet=shade(pick(SHEET_TINTS,r()),.75+r()*.4),floors=Math.max(1,Math.round(eave/3.6)),side=style===S.SHEET?S.SHEET_SIDE:S.SHED_SIDE;
 const paint=style===S.SHEET?shade([.5,.51,.52],.9):wall;if(P.block)return block(P,[S.SHED,side],paint,S.SHEET_ROOF,4.2);const sides=[1,2,3].map(i=>party[i]>0?side===S.SHED_SIDE?S.PARTY:S.SHEET:side);P.foot([.45,.44,.41],true);
 P.wall('core',[0,W,0,D],0,eave,[S.SHED,...sides],paint,{floors,bay:SPAN,mask:P.entry(S.SHED,SPAN,0)});
 for(let i=0;i<spans;i++){const q=deep?[i*sw,(i+1)*sw,0,D]:[0,W,i*sw,(i+1)*sw];P.roof('core',q,eave,rise,deep?'b':'a',{lean:saw?1:0,style:S.SHEET_ROOF,color:sheet,wall:paint,gable:style===S.SHEET?S.SHEET:S.PLASTER});}
 if(P.near&&P.town.level.rich){
  // (its columns, down to the ground over the base)
  const m=Math.max(2,Math.round(W/6)),down=P.base-P.floor;for(let i=0;i<=m;i++){const s=clamp(i*W/m,.2,W-.2);P.on('relief','box',0,[0,W,0,D],s-.18,s+.18,0,.22,down,eave,shade([.5,.49,.46],.9),{flags:0});}
  for(const k of [1,3])if(!(party[k]>0)){const n=Math.max(2,Math.round(D/6));for(let i=0;i<=n;i++){const s=clamp(i*D/n,.2,D-.2);P.on('relief','box',k,[0,W,0,D],s-.16,s+.16,0,.2,down,eave,shade([.5,.49,.46],.9),{flags:0});}}
  if(r()<.6)P.on('relief','slab',0,[0,W,0,D],W*.1,W*(.5+r()*.4),0,1.1,3.9,4.1,[.42,.42,.4],{flags:0});
 }
}
// Round halls: a gymnasium's drum under its low dome; the big ones a ring of columns under a wide flat roof (Brasília's
// stadium).
function hall(P){
 const {W,D,H}=P,R=Math.min(W,D)/2,a=W/2,b=D/2,light=[.62,.62,.6];P.foot([.45,.44,.42]);
 if(H>25){P.drum('core',a,b,0,H*.82,R*.86,[.46,.46,.45],{kit:'round',style:S.GRID,top:S.FLAT_ROOF,floors:Math.max(2,Math.round(H/7)),bay:7});P.drum('core',a,b,H*.86,H,R,light,{kit:'round',style:S.PLASTER,top:S.PLASTER});
  for(let i=0;i<48;i++){const t=i/48*Math.PI*2;P.drum('core',a+Math.cos(t)*R*.95,b+Math.sin(t)*R*.95,0,H*.86,.6,light,{kit:'drum',style:S.PLASTER});}return;}
 P.drum('core',a,b,0,H*.72,R*.97,[.54,.52,.48],{kit:'round',style:S.SHED_SIDE,top:S.FLAT_ROOF,floors:Math.max(1,Math.round(H/4)),bay:5});
 P.drum('core',a,b,H*.72,H*.8,R,light,{kit:'round',style:S.PLASTER,top:S.SHEET_ROOF});P.drum('core',a,b,H*.8,H*.93,R*.72,[.8,.82,.85],{kit:'round',style:S.SHEET,top:S.SHEET_ROOF});P.drum('core',a,b,H*.93,H,R*.36,[.8,.82,.85],{kit:'round',style:S.SHEET,top:S.SHEET_ROOF});
}

// ---------- The town
// items: {x, y, w, d, h, turn, kind: 'casa' | 'predio' | 'galpao' | 'redondo' | 'sitio' (a farmhouse)}; ground(x, y): the
// drawn ground (null where there is none); far: past the terrain's grid (the main volumes only). lap: the lap's samples.
// Squares of town each list is cut in (m): wide for what is always drawn, small for what comes and goes; twice as wide where
// the buildings are few (farms, sheds round a circuit in the fields: a square was a draw for three of them).
const CORE_CELL=420,PLAN_CELL=340,RELIEF_CELL=110,FAR_CELL=900,FEW=500;
export class Town{
 constructor({level='completo',lap=null,name='Predios',murals=false}={}){
  this.murals=murals;this.level=TOWN_LEVELS[level]??TOWN_LEVELS.completo;this.root=new THREE.Group();this.root.name=name;this.cells=new Map();this.meshes=[];this.stats={buildings:0,pieces:0,relief:0,draws:0};this.audit=[];
  this.lapGrid=new Map();if(lap?.length){const G=60;this.lapCell=G;let last=null;for(const p of lap){if(last&&Math.hypot(p[1]-last[1],p[2]-last[2])<7)continue;last=p;const k=Math.floor(p[1]/G)+':'+Math.floor(p[2]/G);if(!this.lapGrid.has(k))this.lapGrid.set(k,[]);this.lapGrid.get(k).push([p[1],p[2]]);}}
  // (within some 120 to 180 m of the lap, by squares: where a door over the pavement gets its steps)
  this.kerbs=new Set();for(const k of this.lapGrid.keys()){const [i,j]=k.split(':').map(Number);for(let u=-3;u<=3;u++)for(let v=-3;v<=3;v++)this.kerbs.add((i+u)*8192+j+v);}
 }
 lapNear(x,y,reach){
  const G=this.lapCell;if(!G)return null;const i=Math.floor(x/G),j=Math.floor(y/G),n=Math.ceil(reach/G);let best=reach*reach,at=null;
  for(let u=-n;u<=n;u++)for(let v=-n;v<=n;v++)for(const p of this.lapGrid.get(i+u+':'+(j+v))??[]){const d=(p[0]-x)**2+(p[1]-y)**2;if(d<best){best=d;at=p;}}
  return at?{x:at[0],y:at[1],d:Math.sqrt(best)}:null;
 }
 bucket(out,kit,x,y,far){
  const G=out==='relief'?RELIEF_CELL:(far?FAR_CELL:out==='core'?CORE_CELL:PLAN_CELL)*(this.sparse?2:1),key=`${out}${far?'_longe':''}${Math.floor(x/G)}:${Math.floor(y/G)}`;let c=this.cells.get(key);if(!c)this.cells.set(key,c={far,out,kits:new Map()});
  let b=c.kits.get(kit);if(!b)c.kits.set(kit,b=new Bucket());return b;
 }
 // What stands round every building, for its fronts and party walls: a hash of rectangles.
 index(items){
  const G=30,grid=this.grid??=new Map();
  for(const t of items){t.c=Math.cos(t.turn);t.s=Math.sin(t.turn);const r=Math.hypot(t.w,t.d)/2,i0=Math.floor((t.x-r)/G),i1=Math.floor((t.x+r)/G),j0=Math.floor((t.y-r)/G),j1=Math.floor((t.y+r)/G);
   for(let i=i0;i<=i1;i++)for(let j=j0;j<=j1;j++){const k=i*8192+j;const l=grid.get(k);if(l)l.push(t);else grid.set(k,[t]);}}
 }
 // The height of whatever else stands at a point (0: nothing does).
 built(x,y,self){
  let top=0;for(const t of this.grid?.get(Math.floor(x/30)*8192+Math.floor(y/30))??[]){if(t===self)continue;const dx=x-t.x,dy=y-t.y;if(Math.abs(dx*t.c+dy*t.s)<t.w/2&&Math.abs(-dx*t.s+dy*t.c)<t.d/2&&t.h>top)top=t.h;}
  return top;
 }
 add(items,{ground:drawn,far=false}){
  this.index(items);this.sparse=items.length<FEW;let id=this.stats.buildings;
  for(const t of items){
   // (where nothing is drawn under it, the height it was measured at)
   const ground=t.z==null?drawn:(x,y)=>drawn(x,y)??t.z;
   const seed=(Math.round(t.x*10)*73856093^Math.round(t.y*10)*19349663^id*83492791)>>>0,r=dice(seed),lap=far?null:this.lapNear(t.x,t.y,Math.max(this.level.lap,60)+Math.hypot(t.w,t.d)/2);id++;
   // Its front: toward the lap when that runs by; else the side with the most room before the next building, the narrower
   // when two are as open (lots are deeper than wide).
   let k=0,best=-Infinity;const free=[];
   for(let i=0;i<4;i++){
    const a=t.turn+i*Math.PI/2,nx=Math.sin(a),ny=-Math.cos(a),half=(i%2?t.w:t.d)/2,L=i%2?t.d:t.w;let room=0,wall=0;
    for(const e of [1.2,4,8,13])if(this.built(t.x+nx*(half+e),t.y+ny*(half+e),t))break;else room=e;
    for(const s of [-.33,0,.33]){const h=this.built(t.x+nx*(half+.9)-ny*s*L,t.y+ny*(half+.9)+nx*s*L,t);if(h)wall+=1+h*1e-3;}
    // (a wall against a neighbour on most of its length: 1, blank; .5 where that one is much lower: now and then windows
    // over its roof, now and then the bare gable of a neighbour that never came)
    // (how close the lap runs by in front of this side: on a corner lot it does on two)
    const by=lap&&lap.d<95+half?this.lapNear(t.x+nx*(half+18),t.y+ny*(half+18),55):null,seen=by?1-by.d/70:0,covered=wall>=2&&(wall%1)*1e3/Math.floor(wall)>t.h*.6;
    free.push(wall<2?0:covered||r()<(seen>.2?.12:.4)?1:.5);
    const v=room*(far?.6:1)+r()*2+(L===Math.min(t.w,t.d)?1.5:0)-(covered?30:wall>=1?6:0)+seen*22;
    if(v>best){best=v;k=i;}
   }
   const W=k%2?t.d:t.w,D=k%2?t.w:t.d,turn=t.turn+k*Math.PI/2,party=[0,1,2,3].map(i=>free[(k+i)%4]);
   this.one({x:t.x,y:t.y,turn,W,D,H:t.h,kind:t.kind,party,seed,far,near:!!lap&&this.level.lap>0&&lap.d-Math.min(t.w,t.d)/2<this.level.lap,kerb:!far&&[[0,0],[1,0],[0,1],[-1,0],[0,-1]].some(([u,v])=>this.kerbs.has(Math.floor((t.x+(u*t.c*t.w-v*t.s*t.d)/2)/60)*8192+Math.floor((t.y+(u*t.s*t.w+v*t.c*t.d)/2)/60))),ground,item:t,r});
  }
  this.stats.buildings+=items.length;
 }
 // The drawn ground under a rectangle: its highest and lowest points, the highest along its front.
 stand(ground,x,y,turn,W,D){
  const c=Math.cos(turn),s=Math.sin(turn),nw=clamp(Math.ceil(W/5),2,16),nd=clamp(Math.ceil(D/5),2,16);let lo=Infinity,hi=-Infinity,front=-Infinity,sum=0,n=0;
  for(let i=0;i<=nw;i++)for(let j=0;j<=nd;j++){const lx=(i/nw-.5)*W,lz=(.5-j/nd)*D,z=ground(x+c*lx+s*lz,y+s*lx-c*lz);if(z==null||!Number.isFinite(z))continue;if(z<lo)lo=z;if(z>hi)hi=z;if(!j&&z>front)front=z;sum+=z;n++;}
  // (closely along its front, where the doors are)
  for(let i=1,m=Math.ceil(W/1.2);i<m;i++){const lx=(i/m-.5)*W,z=ground(x+c*lx+s*D/2,y+s*lx-c*D/2);if(z>front){front=z;if(z>hi)hi=z;}else if(z<lo&&z!=null)lo=z;}
  return n?{lo,hi,front:front>-Infinity?front:hi,mean:sum/n}:{lo:0,hi:0,front:0,mean:0};
 }
 one({x,y,turn,W,D,H,kind,party,seed,far,near,kerb,ground,item,r}){
  const make=(sub,flip=false)=>{
   // A lot of the footprint, sub: [a0, a1, b0, b1, its height, its party walls], on its own ground.
   const [a0,a1,b0,b1,h,walls]=sub,c=Math.cos(turn),s=Math.sin(turn),lx=(a0+a1-W)/2,lz=(D-b0-b1)/2,px=x+c*lx+s*lz,py=y+s*lx-c*lz,w=a1-a0,d=b1-b0,t=turn+(flip?Math.PI:0),g=this.stand(ground,px,py,t,w,d),drop=g.hi-g.front,cut=drop>.35&&drop<1?drop-.3:0,floor=g.hi+.04-cut;
   const tall=Math.max(2.4,h-(floor-g.mean),Math.min(h,Math.max(2.6,h*.6))),hill=drop>=1?drop:0;
   // Its doors open to the street: one step over it, the back dug in by as much (cut), where the lot rises under a metre.
   // On a hillside whose street is the low side, the street storey is down there and the floors against the hill are blind
   // behind (hill: how high that stands over the street).
   // (far off, and over a light build's town past the lap's own streets, a building on nearly flat ground has no base of its
   // own: its walls go down to it, and the feet of its doors with them)
   const foot=floor-hill-g.lo+.6+(g.hi-g.lo)*.1,merged=far&&this.level.small||(far||this.level.small&&!kerb)&&!hill&&foot<1.3?foot:0;
   const plan=new Plan(this,{lapped:this.murals,hill,x:px,y:py,turn:t,W:w,D:d,H:tall+hill+merged,floor:floor-hill-merged,base:g.lo-.6-(g.hi-g.lo)*.1,seed:seed+Math.round(a0*37+b0*911),near,far,party:walls,kerb,ground,item,over:g.hi-(floor-hill-merged)});
   this.audit.push(px,py,t,w,d,floor,plan.base,tall,g.hi,g.lo,far?1:0,hill);return plan;
  };
  const whole=[0,W,0,D,H,party],area=W*D;
  if(kind==='redondo')return hall(make(whole));
  if(kind==='predio'&&H>9||H>(area>45?13:10)&&kind!=='sitio')return tower(make(whole));
  if(kind==='galpao'||kind==='casa'&&area>700&&H<9&&r()<.5)return shed(make(whole),{party});
  if(kind==='predio'||kind==='casa'&&H>7.5&&area>130&&r()<.4)return tower(make(whole));
  // Houses: a big footprint is a run of them seen from the air, each on its own lot.
  if(kind==='sitio'||W<13&&D<24){const P=make(whole);return house(P,{party});}
  const across=Math.max(1,Math.round(W/(far||this.level.small?11:7+r()*3))),rows=D>(far||this.level.small?30:23)?2:1,w=W/across,d=D/rows;
  for(let j=0;j<rows;j++)for(let i=0;i<across;i++){
   const h=(i+j)%across===0?H:Math.max(2.8,H*(.72+r()*.28)),flip=j>0,left=i?1:party[3],right=i<across-1?1:party[1],walls=flip?[0,left,1,right]:[0,right,rows>1?1:party[2],left];
   house(make([i*w,(i+1)*w,j*d,(j+1)*d,h,walls],flip),{party:walls});
  }
 }
 // The meshes, one of each piece of the kit in every square of town.
 // warm(mesh): builds the roofs' shadow program on the first frames (landscape.js warmShadow).
 build(warm=null){
  const kit={},material=townMaterial({rich:this.level.rich,reach:this.level.detail||1});this.material=material;this.depth=null;
  const make=(out,name,b)=>{
   const base=kit[name]??=KIT[name](),g=new THREE.BufferGeometry();g.name=name;for(const [k,a] of Object.entries(base.attributes))g.setAttribute(k,a);g.setIndex(base.index);g.boundingSphere=base.boundingSphere.clone();
   const cut=(grow,k)=>grow.a.slice(0,b.count*k);g.setAttribute('tA',new THREE.InstancedBufferAttribute(cut(b.p,4),4));g.setAttribute('tB',new THREE.InstancedBufferAttribute(cut(b.q,4),4));
   const mesh=new THREE.InstancedMesh(g,material,0);mesh.instanceMatrix=new THREE.InstancedBufferAttribute(cut(b.m,16),16);mesh.instanceColor=new THREE.InstancedBufferAttribute(cut(b.c,3),3);mesh.count=b.count;
   const box=new THREE.Box3(new THREE.Vector3(...b.low),new THREE.Vector3(...b.high));mesh.name=`Predios_${out}_${name}`;mesh.boundingBox=box;mesh.boundingSphere=box.getBoundingSphere(new THREE.Sphere());mesh.userData.cullBox=box.clone();mesh.userData.ownBox=true;
   mesh.receiveShadow=true;if(['roof','box','slab'].includes(name))mesh.customDepthMaterial=this.depth??=townDepthMaterial();return mesh;
  };
  this.groups=[];let roof=null;
  for(const {far,out,kits} of this.cells.values()){
   const group={out,meshes:[],box:new THREE.Box3()};
   for(const [name,b] of kits){
    const mesh=make(out,name,b);mesh.castShadow=!far;mesh.visible=out==='core';group.meshes.push(mesh);group.box.union(mesh.userData.cullBox);this.root.add(mesh);this.stats.draws++;this.stats[out==='relief'?'relief':'pieces']+=b.count;if(!far&&mesh.customDepthMaterial)roof??=mesh;
   }
   if(out!=='core')this.groups.push(group);
  }
  if(warm&&roof)warm(roof);
  this.cells=null;this.grid=null;this.lapGrid=null;return this;
 }
 // Which squares show what, from where the picture is taken (before every pass of the frame). A long lens brings them near.
 update(camera){
  if(!this.groups)return;const {near,detail}=this.level,lens=Math.max(.3,Math.tan((camera.fov??60)*Math.PI/360)/.577);
  for(const g of this.groups){const on=g.box.distanceToPoint(camera.position)*lens<(g.out==='plan'?near:detail);if(g.on!==on){g.on=on;for(const m of g.meshes)m.visible=on;}}
 }
 dispose(){this.root.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.dispose?.();}});this.material?.dispose();this.depth?.dispose();}
}
