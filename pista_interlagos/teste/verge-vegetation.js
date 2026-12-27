import * as THREE from 'three';
import {carShadowPatch} from './car-shadow.js';
import {groundNoiseTexture,GROUND_NOISE_GLSL} from './ground-noise.js';
import {GROUND_TONE_GLSL,GROUND_MEAN,LAND_BROAD,LAND_MID,LAND_NEAR,LAND_FINE} from './ground-textures.js';
import {smoothBankNormals} from './track-clearance.js';
import {curveloAprons} from './curvelo-scene.js';

// Grass standing on the verges round the camera: photographed tufts on small upright cards (assets/texturas/capim_v1.webp,
// scripts/gerar_capim.py), a few thousand of them for the whole circuit. They are not planted: each card keeps a fixed
// place in a square that slides with the camera and repeats, and its vertices read there, in the ground's own maps, whether
// grass grows (a mask built once per circuit), how high the ground lies and how lush and what colour it is
// (ground-textures.js, the very sums the ground's shader does). So a card always takes the colour of the lawn it stands
// in, by day, dusk or lamplight, bare patches of the ground stay bare, nothing is rebuilt while driving, and a lap costs
// the same draw or two anywhere. Two squares: a dense one a few metres ahead of the camera, a sparser one of bigger
// cards out to where the ground's photograph carries the grass alone; both thin out toward their rims.
//
// half: half the square's side (m); ahead: how far in front of the camera its middle is; count: cards; width, height:
// metres, from..to; grow: how much a card widens by the rim.
const RINGS=Object.freeze({
 leve:[{half:15,ahead:11,count:2600,width:[.36,.6],height:[.1,.19],grow:.6}],
 completo:[{half:15,ahead:11,count:8600,width:[.3,.5],height:[.1,.19],grow:.3},{half:54,ahead:40,count:13500,width:[.55,.95],height:[.12,.23],grow:1}],
 denso:[{half:19,ahead:14,count:17000,width:[.3,.5],height:[.1,.2],grow:.3},{half:74,ahead:55,count:27000,width:[.55,.95],height:[.12,.24],grow:1.2}]
});
// The mown verge ends about here from the asphalt (metres); past it, as far as FAR_EDGE, wild tufts among the dry grass.
const FAR_EDGE=46;
// How near a band of the track field (track-clearance.js sceneryBands) grass may stand: to the lap's asphalt itself, but
// off the pit lane, the garages, the stands and their aprons.
const KEEP={pista:.1,trecho_fechado:.25,ramal:.25},KEEP_OTHER=2.4,KERB=1.22;
// How far out (metres from the asphalt's edge) the ground is read that decides for the cells under that edge.
const BESIDE=1.5;
// The widest strip (metres) between the lap's asphalt and the pit wall that is kept clear.
const STRIP=3.6;

// Cars passing close (speed-particles.js wakeCars, 'Sensação de velocidade' Completa): world x, z
// and velocity x, z of up to WAKE_CARS of them.
export const WAKE_CARS=6;
// Cars whose floor presses the grass down (x, z and the way they point), so no blade comes up inside one.
const PRESS_CARS=4;

function random(seed){let s=seed>>>0;return()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};}
const bandKeep=name=>KEEP[name]??(name?.startsWith?.('ramal')?KEEP.ramal:KEEP_OTHER);

// Where grass may grow, in the track field's cells (it is read with the same coordinates): R allowed, G metres kept from
// the band's edge (quarters: the kerbs), B a kept city lawn. vegetated/dry: the circuit's own exclusions (landscape.js);
// a scene's own aprons (curvelo-scene.js) are paved too.
export function grassMask({data,field,ground,vegetated,dry}){
 const {nx,ny,sx,sy,x0,y0,edge,owner,bands,water}=field,out=new Uint8Array(nx*ny*4),a=data.samples,n=a.length,keep=new Float32Array(nx*ny),cell=Math.max(sx,sy);
 const step=Math.min(sx,sy)*.6;
 for(const side of [-1,1])for(let i=0;i<n;i++){
  const p=a[i],q=a[(i+1)%n],flag=side<0?13:14;if(p.length>flag&&!p[flag]&&!q[flag])continue;
  const len=Math.hypot(q[1]-p[1],q[2]-p[2])||1;
  for(let f=0;f<1;f+=Math.min(1,step/len))for(let d=-step;d<=KERB+cell*1.5;d+=step){
   const o=side*(p[4]/2+d),c=field.cell(p[1]+(q[1]-p[1])*f-p[8]*o,p[2]+(q[2]-p[2])*f+p[7]*o);if(c>=0)keep[c]=KERB;
  }
 }
 const bare=new Uint8Array(nx*ny);
 for(const {from,to,lo,hi} of curveloAprons(data))for(let i=0;i<n;i++){
  const p=a[i],q=a[(i+1)%n];if(p[0]<from||p[0]>to)continue;const len=Math.hypot(q[1]-p[1],q[2]-p[2])*2||1;   // (outside a bend it opens out like a fan)
  for(let f=0;f<1;f+=Math.min(1,step/len))for(let d=lo;d<hi+step;d+=step){const o=Math.min(d,hi),c=field.cell(p[1]+(q[1]-p[1])*f-p[8]*o,p[2]+(q[2]-p[2])*f+p[7]*o);if(c>=0)bare[c]=1;}
 }
 // Nor in the strip between the lap and the pit wall, a couple of metres wide and swept on every race day.
 for(const wall of data.pit?.walls??[])if(wall.name==='Muro_boxes')for(let i=0;i+1<wall.points.length;i++){
  const [ax,ay]=wall.points[i],[bx,by]=wall.points[i+1],len=Math.hypot(bx-ax,by-ay)||1,u=(bx-ax)/len,v=(by-ay)/len;
  for(let g=0;g<len+step;g+=step)for(const side of [-1,1]){
   const f=Math.min(g,len),strip=[];let lap=false;
   for(let o=0;o<STRIP+cell*2&&(lap||o<STRIP);o+=step){const c=field.cell(ax+u*f-v*side*o,ay+v*f+u*side*o);if(c<0)break;strip.push(c);if(bands?.[owner?.[c]]==='pista'&&edge[c]<cell*.3)lap=true;if(edge[c]<-cell)break;}
   if(lap)for(const c of strip)bare[c]=1;
  }
 }
 let cells=0;
 for(let j=0;j<ny;j++)for(let k=0;k<nx;k++){
  const i=j*nx+k,e=edge[i];if(e<-cell||e>FAR_EDGE+cell||water[i]||bare[i])continue;
  const own=bandKeep(bands?.[owner?.[i]]);if(own>2&&e<own)continue;
  const x=x0+(k+.5)*sx,y=y0+(j+.5)*sy;
  // Cells under the asphalt's own edge take the answer of the ground just outside it (the mask is read between cell
  // centres): grass beside a lawn, none beside a paved or painted run-off.
  let u=0,v=0;
  if(e<.4){u=(edge[k+1<nx?i+1:i]-edge[k?i-1:i])/sx;v=(edge[j+1<ny?i+nx:i]-edge[j?i-nx:i])/sy;const g=(BESIDE-e)/(Math.hypot(u,v)||1);u*=g;v*=g;}
  const kind=vegetated(x+u,y+v);if(!kind||!dry(x,y,.6))continue;
  const slope=Math.hypot(ground(x+1,y)-ground(x-1,y),ground(x,y+1)-ground(x,y-1))/2;if(!(slope<1.15))continue;
  out[i*4]=255;out[i*4+1]=Math.round(Math.max(keep[i],own)/4*255);out[i*4+2]=kind===2?255:0;cells++;
 }
 const texture=new THREE.DataTexture(out,nx,ny,THREE.RGBAFormat,THREE.UnsignedByteType);texture.magFilter=texture.minFilter=THREE.LinearFilter;texture.wrapS=texture.wrapT=THREE.ClampToEdgeWrapping;texture.needsUpdate=true;
 return {texture,cells,cellArea:sx*sy};
}
// The ground at the terrain grid's nodes, as the visible ground is laid: its height, and the normal it is lit by (its
// triangles', smoothed on the banks), x and z packed in one float. With each card's own triangle for a normal, the cards at
// the foot of a bank stood lit by a low sun on ground the bank's light had already turned dark. near(x, y): whether grass
// may stand round there (the rest of a big circuit's grid is left as the data has it, flat: nothing reads it).
export function groundMap(t,ground,near=()=>true){
 const {nx,ny,step}=t,n=nx*ny,out=new Float32Array(n*2),z=new Float32Array(n),lit=new Float32Array(n*3);
 const beside=new Uint8Array(n);
 for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){const g=j*nx+i,x=t.x0+i*step,y=t.y0+j*step,h=(beside[g]=near(x,y)?1:0)?ground(x,y):NaN;z[g]=Number.isFinite(h)?h:t.z[g];}
 // (every triangle of the grid covers the same plan, so a node's normal is the mean of its triangles' slopes)
 const add=(g,u,v)=>{lit[g*3]-=u;lit[g*3+1]+=step;lit[g*3+2]+=v;};
 for(let j=0;j<ny-1;j++)for(let i=0;i<nx-1;i++){
  const a=j*nx+i,b=a+1,c=b+nx,d=a+nx;if(!beside[a])continue;const u1=z[b]-z[a],v1=z[c]-z[b],u2=z[c]-z[d],v2=z[d]-z[a];
  add(a,u1,v1);add(b,u1,v1);add(c,u1,v1);add(a,u2,v2);add(c,u2,v2);add(d,u2,v2);
 }
 const normal=new THREE.BufferAttribute(lit,3);for(let g=0;g<n;g++){if(!beside[g]){lit[g*3]=lit[g*3+2]=0;lit[g*3+1]=1;continue;}const l=Math.hypot(lit[g*3],lit[g*3+1],lit[g*3+2])||1;lit[g*3]/=l;lit[g*3+1]/=l;lit[g*3+2]/=l;}
 smoothBankNormals({attributes:{normal}},t);
 for(let g=0;g<n;g++){out[g*2]=z[g];out[g*2+1]=Math.round((lit[g*3]*.5+.5)*2047)*2048+Math.round((lit[g*3+2]*.5+.5)*2047);}
 const texture=new THREE.DataTexture(out,nx,ny,THREE.RGFormat,THREE.FloatType);texture.magFilter=texture.minFilter=THREE.NearestFilter;texture.needsUpdate=true;return texture;
}
// One card: a quad with its foot on the ground. card: its place in the square (0..1) and two random numbers; places on a
// jittered grid, so no two bunch up nor leave a hole.
function cardGeometry(count,seed){
 const g=new THREE.InstancedBufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute([-.5,0,0,.5,0,0,-.5,1,0,.5,1,0],3));g.setAttribute('normal',new THREE.Float32BufferAttribute([0,1,0,0,1,0,0,1,0,0,1,0],3));
 g.setAttribute('uv',new THREE.Float32BufferAttribute([0,0,1,0,0,1,1,1],2));g.setIndex([0,1,2,1,3,2]);
 const rand=random(seed),side=Math.ceil(Math.sqrt(count)),cards=new Float32Array(count*4),order=Array.from({length:side*side},(_,i)=>i);
 for(let i=order.length-1;i>0;i--){const j=Math.floor(rand()*(i+1));[order[i],order[j]]=[order[j],order[i]];}
 for(let i=0;i<count;i++){const k=order[i];cards.set([(k%side+rand())/side,(Math.floor(k/side)+rand())/side,rand(),rand()],i*4);}
 g.setAttribute('card',new THREE.InstancedBufferAttribute(cards,4));g.instanceCount=count;
 g.boundingSphere=new THREE.Sphere(new THREE.Vector3(),1e5);g.boundingBox=new THREE.Box3(new THREE.Vector3(-1e5,-1e5,-1e5),new THREE.Vector3(1e5,1e5,1e5));
 return g;
}

const vertexPars=`#include <common>
attribute vec4 card;
uniform vec4 grassRing,grassSize,fieldBounds,grassHeightBox,grassPhotoUv;uniform float grassGrow,vergeTime;uniform sampler2D grassHeight,grassMask,trackField,grassPhoto;
uniform vec4 vergeCars[${WAKE_CARS}],pressCars[${PRESS_CARS}];uniform int vergeCarCount,pressCarCount;
varying vec3 vGrassTone;varying float vGrassUp;
${GROUND_NOISE_GLSL}${GROUND_TONE_GLSL}
vec3 groundLit(float q){float a=floor(q/2048.0);vec2 h=vec2(a,q-a*2048.0)/1023.5-1.0;return vec3(h.x,sqrt(max(0.0,1.0-dot(h,h))),h.y);}
float grassRand(float a){return fract(sin(card.z*91.7+card.w*47.3+a*12.99)*43758.5453);}
`;
// The card's foot, its size and turn, the breeze and the cars' air, worked out in world metres: transformed is the world
// position (the mesh stands at the origin).
const vertexBody=`#include <begin_vertex>
vec2 w=card.xy*grassRing.z*2.0;w+=grassRing.z*2.0*floor((grassRing.xy-w)/(grassRing.z*2.0)+.5);
vec2 p=vec2(w.x,-w.y),fuv=(p-fieldBounds.xy)/fieldBounds.zw;
vec4 field=textureLod(trackField,fuv,0.0),grows=textureLod(grassMask,fuv,0.0);
float edge=field.r,r1=grassRand(1.0),r2=grassRand(2.0),r3=grassRand(3.0),r4=grassRand(4.0),r5=grassRand(5.0);
// Fewer toward the square's rim, by each card's own draw; none past the verges.
vec2 out2=abs(w-grassRing.xy)/grassRing.z;float rim=max(out2.x,out2.y);
float stay=clamp((1.0-smoothstep(grassRing.w,1.0,rim)-r4)*5.0,0.0,1.0)*step(.5,grows.r)*step(grows.g*4.0+r5*.3,edge)*(1.0-smoothstep(${(FAR_EDGE-14).toFixed(1)},${FAR_EDGE.toFixed(1)},edge+r5*6.0));
vec3 foot=vec3(0.0);vec2 sway=vec2(0.0);float tall=0.0;vGrassTone=vec3(0.0);vGrassUp=position.y;
if(stay>0.0){
 vec4 broad=${LAND_BROAD},mid=${LAND_MID},near=${LAND_NEAR},fine4=${LAND_FINE};
#ifdef GRASS_PHOTO
 vec3 photo=textureLod(grassPhoto,vec2(w.x*grassPhotoUv.x+grassPhotoUv.y,w.y*grassPhotoUv.z+grassPhotoUv.w),3.0).rgb;float seen=dot(photo,vec3(.2126,.7152,.0722));
#else
 vec3 photo=landChain(.9+.8*broad.b)*(.85+.3*broad.a);float seen=landTune.w;
#endif
 float t=landLush(w,edge,pow(max(photo,vec3(0.0)),vec3(1.0/2.2)),broad,mid)+(near.b-.5)*.5-landWear(edge,landRagged(near,fine4,mid),mid,near);
 t=mix(t,1.72+(near.b-.5)*.4+(mid.r-.5)*.4,step(.5,grows.b));t=clamp(t,0.0,1.99);
 // Thick on the lawn, thinner where it dries, none on the bare earth.
 float lush=smoothstep(.75,1.7,t),groomed=max(landGroomed(edge),step(.5,grows.b));
 stay*=step(r3,smoothstep(.5,1.35,t)*mix(.62,1.0,groomed));
 // Mown short beside the track; the mower leaves a longer fringe along the asphalt and clumps past its reach.
 float wild=1.0-groomed,fringe=1.0-smoothstep(.2,1.1,edge),clump=step(r1,.035+.3*wild+.1*fringe);
 tall=mix(grassSize.z,grassSize.w,r2)*mix(.75,1.15,lush)*(.75+.5*mid.a)*(1.0+.45*fringe)*mix(1.0,1.7+1.5*r5,clump);
 float width=mix(grassSize.x,grassSize.y,r5)*mix(1.0,.8,clump)*(1.0+grassGrow*rim);
 // The atlas: eight lawn strips (their blades fill the lower part) over four taller clumps (scripts/gerar_capim.py).
 float cell=floor(r1*7.999);vec2 cuv=uv;cuv.x=r2>.5?1.0-cuv.x:cuv.x;cuv=clamp(cuv,vec2(.012,.012),vec2(.988,.985));
 vMapUv=clump>.5?vec2((floor(fract(r1*39.7)*3.999)+cuv.x)*.25,cuv.y*.5):vec2((mod(cell,4.0)+cuv.x)*.25,.5+(floor(cell*.25)+cuv.y*.62)*.25);
 vGrassUp=position.y*mix(1.7,1.15,clump);
 // The ground under the foot: the terrain's grid, split along the same diagonal as its triangles.
 vec2 g=(p-grassHeightBox.xy)/grassHeightBox.z,gi=floor(g),gf=g-gi;ivec2 k=ivec2(gi);
 vec2 g00=texelFetch(grassHeight,k,0).rg,g11=texelFetch(grassHeight,k+ivec2(1,1),0).rg,gSide=texelFetch(grassHeight,k+(gf.x>gf.y?ivec2(1,0):ivec2(0,1)),0).rg;
 vec2 rise=gf.x>gf.y?vec2(gSide.r-g00.r,g11.r-gSide.r):vec2(g11.r-gSide.r,gSide.r-g00.r);
 foot=vec3(w.x,g00.r+rise.x*gf.x+rise.y*gf.y-.012,w.y);objectNormal=normalize(groundLit(g00.g)*(1.0-max(gf.x,gf.y))+groundLit(gSide.g)*abs(gf.x-gf.y)+groundLit(g11.g)*min(gf.x,gf.y));
 // None on a bank, nor at its foot, where the ground's light already turns into the bank's: an upright card sinks in the
 // slope to its tips, a dash of paint on it.
 stay*=1.0-smoothstep(.18,.33,max(length(rise)/grassHeightBox.z,length(objectNormal.xz)/max(objectNormal.y,.1)));
 // Far off a card is a few pixels tall: its dark foot and light tips would lie on the lawn as dashes, so they even out.
 vec2 toEye=foot.xz-cameraPosition.xz;float away=length(foot-cameraPosition);stay*=smoothstep(.35,.8,away);vGrassUp=mix(vGrassUp,.52,.8*smoothstep(16.0,55.0,away));
 // The breeze travels through the verge instead of all blades moving together.
 float gust=sin(w.x*.13+w.y*.17-vergeTime*1.7)*.5+sin(w.x*.7-w.y*.3+vergeTime*3.1)*.2+sin(vergeTime*(4.0+3.0*r2)+r1*40.0)*.12;
 sway=vec2(.22,.13)*(gust+.25);
 // A passing car's air: blades lean away from it and along its way, strongest beside it and
 // trailing behind for about half a second, and shiver while they are pushed.
 vec2 wake=vec2(0.0);float shiver=0.0;
 for(int i=0;i<${WAKE_CARS};i++){
  if(i>=vergeCarCount)break;
  vec4 car=vergeCars[i];float speed=length(car.zw);vec2 dir=car.zw/max(speed,.001),rel=w-car.xy;
  float trail=speed*.55+.001,behind=clamp(-dot(rel,dir)/trail,0.0,1.0);vec2 off=rel+dir*behind*trail;float gap=length(off);
  float push=smoothstep(3.0,32.0,speed)*exp(-gap*gap/48.0)*(1.0-behind*.7);
  wake+=(off/max(gap,.3)*.75+dir*.55)*push;shiver+=push;
 }
 float pushed=min(length(wake),1.1);
 if(pushed>.001)sway+=wake/max(length(wake),1e-3)*pushed*(.85+.15*sin(vergeTime*23.0+w.x*1.7+w.y*2.3))+vec2(-wake.y,wake.x)*sin(vergeTime*31.0+w.x*3.1+w.y*7.0)*min(shiver,1.0)*.35;
 // Under a car the grass lies flat.
 for(int i=0;i<${PRESS_CARS};i++){
  if(i>=pressCarCount)break;
  vec4 car=pressCars[i];vec2 rel=w-car.xy;vec2 local=abs(vec2(dot(rel,car.zw),dot(rel,vec2(-car.w,car.z))));
  tall*=mix(.16,1.0,smoothstep(0.0,.45,max(local.x-2.35,local.y-.95)));
 }
 vGrassTone=landTone(t,edge,seen,broad,mid)*(1.0+(near.a-.5)*.22)*(.86+.28*r2);
 // Each card turned its own way, but never edge on to the camera: it swings half way round to it.
 float turn=(r3*37.0+r1*11.0);vec2 across=vec2(cos(turn),sin(turn)),facing=vec2(-toEye.y,toEye.x)/max(length(toEye),1e-3);
 across=normalize(across+facing*(dot(across,facing)<0.0?-.8:.8));
 float grown=smoothstep(0.0,1.0,stay);
 transformed=foot+vec3(across.x*position.x*width,position.y*tall*grown,across.y*position.x*width);
 transformed.xz+=sway*position.y*tall*grown;transformed.y-=dot(sway,sway)*.35*position.y*tall*grown;
}
if(!(stay>0.0))transformed=vec3(0.0,-1e6,0.0);
`;

function grassMaterial(uniforms,atlas,photo){
 const material=new THREE.MeshStandardMaterial({name:'Capim_margens',map:atlas,roughness:.92,metalness:0,side:THREE.DoubleSide,alphaTest:.42,alphaToCoverage:true});
 material.defines={...material.defines,LAMP_BLADES:'',...(photo?{GRASS_PHOTO:''}:{})};
 material.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,uniforms);
  // (the normal comes out of the same sums as the place, so they go before three works on it)
  shader.vertexShader=shader.vertexShader.replace('#include <common>',vertexPars).replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>\n'+vertexBody.replace('#include <begin_vertex>','vec3 transformed=vec3(0.0);')).replace('#include <begin_vertex>','');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vGrassTone;varying float vGrassUp;')
   // The blades keep their coverage in the smaller mip levels (they would thin out with distance). Dark at the roots,
   // where the grass shades itself, lighter at the tips; the photograph lends its light and dark, the ground its colour.
   .replace('#include <map_fragment>',`vec4 grassTexel=texture2D(map,vMapUv);
vec2 grassPx=vec2(length(dFdx(vMapUv*vec2(1024.0,512.0))),length(dFdy(vMapUv*vec2(1024.0,512.0))));float grassLod=max(0.0,log2(max(max(grassPx.x,grassPx.y),1e-3)));
diffuseColor.a=min(1.0,grassTexel.a*(1.0+grassLod*.32));
diffuseColor.rgb=vGrassTone*mix(vec3(1.0),grassTexel.rgb*${(1/GROUND_MEAN).toFixed(4)},.85)*mix(.66,1.3,smoothstep(0.0,1.0,vGrassUp));`)
   // Both sides of a card take the ground's own light (three flips the back's normal): the grass is as bright as the lawn
   // it stands in whatever way it faces, and the sun shows through the blades when it is ahead.
   .replace('#include <normal_fragment_begin>',`#include <normal_fragment_begin>
#if defined(DOUBLE_SIDED) && !defined(FLAT_SHADED)
 normal*=faceDirection;
 nonPerturbedNormal=normal;
#endif`).replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
 float grassBack=pow(max(dot(normalize(-vViewPosition),directionalLights[0].direction),0.0),4.0);
 // (directLight: the sun as the lines above left it, its shadow counted; without it the blades glowed in the shade)
 reflectedLight.directDiffuse+=diffuseColor.rgb*directLight.color*grassBack*.14*min(vGrassUp,1.0);
#endif`);
  carShadowPatch(shader);
 };
 material.customProgramCacheKey=()=>'verge-cards-v2'+(photo?'-photo':'');
 return material;
}

// tone: the ground's colours (ground-textures.js groundToneUniforms); photo, photoUv: the aerial photograph and its
// projection (u = a x + b, v = c z + d, world x, z), or none; atlas: the cards' texture. time: the breeze's clock.
export function createVergeVegetation({data,field,ground,vegetated=()=>true,dry=()=>true,level='completo',tone=null,photo=null,photoUv=[0,0,0,0],atlas=null,time={value:0}}){
 const root=new THREE.Group();root.name='Vegetacao_das_margens';
 const mask=grassMask({data,field,ground,vegetated,dry}),heights=groundMap(data.terrain,ground,(x,y)=>{const c=field.cell(x,y);return c<0||field.edge[c]<FAR_EDGE+30;}),t=data.terrain;
 const wake={vergeCars:{value:Array.from({length:WAKE_CARS},()=>new THREE.Vector4())},vergeCarCount:{value:0},pressCars:{value:Array.from({length:PRESS_CARS},()=>new THREE.Vector4())},pressCarCount:{value:0}};
 const shared={groundNoiseMap:{value:groundNoiseTexture()},trackField:{value:field.texture},grassMask:{value:mask.texture},grassHeight:{value:heights},grassPhoto:{value:photo},grassPhotoUv:{value:new THREE.Vector4(...photoUv)},
  fieldBounds:{value:new THREE.Vector4(field.x0,field.y0,field.width,field.height)},grassHeightBox:{value:new THREE.Vector4(t.x0,t.y0,t.step,0)},vergeTime:time,...tone,...wake};
 const ahead=new THREE.Vector3(),rings=RINGS[level]??RINGS.completo;let main=null,on=true;
 const list=rings.map((ring,i)=>{
  const place={value:new THREE.Vector4(0,0,ring.half,.62)},material=grassMaterial({...shared,grassRing:place,grassSize:{value:new THREE.Vector4(...ring.width,...ring.height)},grassGrow:{value:ring.grow}},atlas,!!photo);
  // Lit by the cars' lamps as the ground is (main.js: every material marked terrain).
  material.userData.terrain=true;material.userData.wake=wake;
  const geometry=cardGeometry(ring.count,8841+i*977),mesh=new THREE.Mesh(geometry,material);mesh.name='Capim_'+(i?'longe':'perto');mesh.receiveShadow=true;mesh.frustumCulled=false;
  // Moves with the camera: never frozen nor culled by a box (perf-probe.js). Drawn before the ground, which its blades
  // then hide from the ground's costlier shader; only in the picture on screen: the mirrors, the water and the reflection
  // probe look elsewhere, where the square is not.
  mesh.userData.live=true;mesh.renderOrder=.24;mesh.onBeforeRender=(renderer,scene,camera)=>{geometry.instanceCount=camera===main?ring.count:0;};
  root.add(mesh);return {ring,place,mesh,material,geometry};
 });
 return {root,count:rings.reduce((n,r)=>n+r.count,0),cells:mask.cells,reach:Math.max(...rings.map(r=>r.half+r.ahead)),mask:mask.texture,
 // cars: those whose floor may stand on grass (TestCars), nearest first or not.
 update(camera,cars=null){
  main=camera;camera.getWorldDirection(ahead);const flat=Math.hypot(ahead.x,ahead.z)||1;
  const cell=field.cell(camera.position.x,-camera.position.z);on=cell<0||camera.position.y<(ground(camera.position.x,-camera.position.z)??0)+60;root.visible=on;if(!on)return;
  // A long lens looks further: its squares move out with it.
  const zoom=Math.min(3,Math.max(1,.62/Math.tan((camera.fov??58)*Math.PI/360)));
  for(const {ring,place} of list){const far=ring.ahead*Math.min(1.2,flat*1.4)*zoom;place.value.x=camera.position.x+ahead.x/flat*far;place.value.y=camera.position.z+ahead.z/flat*far;}
  let n=0;if(cars)for(const c of cars){if(n>=PRESS_CARS)break;if(!c||Math.hypot(c.x-camera.position.x,-c.y-camera.position.z)>45)continue;wake.pressCars.value[n++].set(c.x,-c.y,Math.cos(c.heading),-Math.sin(c.heading));}
  wake.pressCarCount.value=n;
 },
 // The cars that push the grass this frame (TestCars, nearest first; [] lets it be).
 setCars(cars){
  const {vergeCars,vergeCarCount}=wake,n=Math.min(WAKE_CARS,cars.length);
  for(let i=0;i<n;i++){const c=cars[i];vergeCars.value[i].set(c.x,-c.y,c.vx,-c.vy);}
  vergeCarCount.value=n;
 },
 wakeInfo:()=>({cars:wake.vergeCarCount.value}),
 // Later structures keep the grass off their feet: points {x, y, r} in track metres.
 clearAround(points){
  const out=mask.texture.image.data,{nx,ny,sx,sy,x0,y0}=field;let changed=false;
  for(const q of points){const r=q.r+.65+Math.max(sx,sy)*.35,k0=Math.max(0,Math.floor((q.x-r-x0)/sx)),k1=Math.min(nx-1,Math.ceil((q.x+r-x0)/sx)),j0=Math.max(0,Math.floor((q.y-r-y0)/sy)),j1=Math.min(ny-1,Math.ceil((q.y+r-y0)/sy));
   for(let j=j0;j<=j1;j++)for(let k=k0;k<=k1;k++){const i=(j*nx+k)*4;if(out[i]&&Math.hypot(x0+(k+.5)*sx-q.x,y0+(j+.5)*sy-q.y)<r){out[i]=0;changed=true;}}}
  if(changed)mask.texture.needsUpdate=true;
 },dispose(){mask.texture.dispose();heights.dispose();for(const {geometry,material} of list){geometry.dispose();material.dispose();}}};
}
