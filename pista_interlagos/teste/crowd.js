import * as THREE from 'three';
import {LAND_TIME,hash2,valueNoise,random} from './landscape.js';
import {STAND_LIGHTS} from './weather.js';
import {ATLAS_SIZE,FIGURES} from './crowd-figures.js';

// The people in the grandstands and on a city's sidewalks: photographic fans (scripts/gerar_torcida.py: 32 invented adults
// cut out of generated pictures), each an upright strip of three quads that turns toward the camera, its shirt in a colour
// of its own, swaying, cheering and jumping on its own clock. (Until round 4 each was a jointed doll of 200 to 400
// triangles, near and far versions, which read as toys up close and cost more than the cars.)

// Race-day shirts, linear albedo a little duller than paint: mostly white, black, grey and navy,
// Brazil yellow and green, a few team colours; null: any muted colour. Fan clubs fill a sector
// with their own colours: Brazil, a red team, a blue team.
const SHIRTS={white:[.58,.58,.56],black:[.03,.03,.034],grey:[.24,.24,.24],navy:[.04,.06,.15],denim:[.16,.26,.38],yellow:[.52,.42,.08],green:[.05,.19,.08],red:[.33,.06,.05],orange:[.44,.2,.06],wine:[.17,.04,.06],sky:[.3,.44,.58]};
const SHIRT_MIX=[['white',18],['black',13],['grey',8],['navy',10],['denim',5],['yellow',13],['green',7],['red',7],['orange',3],['wine',3],['sky',3],[null,10]];
const FAN_CLUBS=[null,[['yellow',45],['green',30],['navy',10],['white',15]],[['red',45],['white',25],['black',30]],[['navy',35],['sky',25],['white',30],['yellow',10]]];
// Worn and washed: a shirt is about 15% greyer than its dye (the flat, full colours read as toys).
const washed=c=>{const l=.2126*c[0]+.7152*c[1]+.0722*c[2];return c.map(v=>l+(v-l)*.85);};
function pickShirt(table,rand){
 let r=rand()*table.reduce((s,[,w])=>s+w,0);
 for(const [name,w] of table)if((r-=w)<=0){
  if(name)return washed(SHIRTS[name]);
  const c=[.08+rand()*.3,.08+rand()*.26,.08+rand()*.26],l=(c[0]+c[1]+c[2])/3;return c.map(v=>l+(v-l)*.7);
 }
 return SHIRTS.white;
}

// Who sits, stands and cheers (FIGURES' numbers), and who can hold a flag: the fist up, where it is across and up the
// picture's box (0-1).
const OF=pose=>FIGURES.flatMap((f,i)=>f.pose===pose?[i]:[]),SEATED=OF('sentado'),STANDING=OF('de_pe'),CHEERING=OF('festa');
const FLAG_HANDS=[{figure:CHEERING[0],u:.06,v:.97},{figure:CHEERING[4],u:.25,v:.97}];
// A seat's height over the floor its fan's shoes are on, and how far in front of the seat the shins hang.
const SEAT=.38,SHINS=.44;
// Blocks of CROWD_CELL metres, one draw each: out of view, not drawn.
const CROWD_CELL=120;
// The stands' lamps on a fan after dark (as a light of this intensity; the moon is .2, the day's sun 7): the photographs'
// clothes and skin are paler than the dolls' flat colours were (2.2), and a full stand must not outshine the lit track.
const STAND_LAMP=1.15;

export async function loadCrowdTextures(renderer){
 const loader=new THREE.TextureLoader(),[people,shirts]=await Promise.all(['torcida_v1','torcida_camisas_v1'].map(n=>loader.loadAsync(`./assets/texturas/${n}.webp`)));
 people.colorSpace=THREE.SRGBColorSpace;people.anisotropy=Math.min(4,renderer?.capabilities.getMaxAnisotropy()??1);
 return {people,shirts};
}

// Turning toward the camera, shared by the fans and their flags: the strip's own right hand (in the fan's frame: x along
// the row, z where it looks), up to about 55° off the way it faces, so from down the straight the stand still is a crowd
// and not a row of lines, and from behind nobody is seen face on.
const FAN_TURN=`
vec2 fanRight(mat4 at,float seed){
 vec3 to=cameraPosition-at[3].xyz;vec2 c=vec2(dot(to,normalize(at[0].xyz)),dot(to,normalize(at[2].xyz)));
 float a=atan(c.x,c.y);a=abs(a)>1.9?-sign(a)*(3.14159-abs(a)):a;
 a=clamp(a,-.96,.96)+(fract(seed*5.13)-.5)*.3;return vec2(cos(a),-sin(a));
}`;
const FAN_CLOCK='float t=landTime*(.7+.6*fract(seed*7.31))+seed*61.0,excite=clamp((sin(t*.21)-.35)*1.6,0.0,1.0);';

function fanMaterial(textures){
 const material=new THREE.MeshStandardMaterial({name:'Torcida_instanciada',roughness:.95,metalness:0,map:textures?.people??null,alphaTest:.5,alphaToCoverage:true,side:THREE.DoubleSide});
 // Each figure's box in the picture (its lower left corner and size, 0-1) and its size and middle in metres.
 const boxes=FIGURES.map(f=>new THREE.Vector4(f.x/ATLAS_SIZE,1-(f.y+f.h)/ATLAS_SIZE,f.w/ATLAS_SIZE,f.h/ATLAS_SIZE)),sizes=FIGURES.map(f=>new THREE.Vector4(f.width,f.height,f.middle,f.pose==='sentado'?0:f.pose==='de_pe'?1:2));
 material.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,{landTime:LAND_TIME,standLights:STAND_LIGHTS,fanShirts:{value:textures?.shirts??null},fanBox:{value:boxes},fanSize:{value:sizes}});
  shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
attribute vec4 fanData;attribute vec3 fanShirt;uniform float landTime;uniform vec4 fanBox[${FIGURES.length}],fanSize[${FIGURES.length}];
varying vec2 vFanLight;varying vec3 vShirt,vFanFront;varying float vLampPool,vFanTone;
${FAN_TURN}`).replace('#include <uv_vertex>',`#include <uv_vertex>
// fanData: figure (negative: mirrored; from 1), seed, sun share, sky share. position: across (-1, 1), up (0-1).
int who=int(abs(fanData.x)+.5)-1;float seed=fanData.y;vec4 box=fanBox[who],size=fanSize[who];
vec2 onBox=vec2(position.x*sign(fanData.x)*.5+.5,position.y);
#ifdef USE_MAP
vMapUv=box.xy+onBox*box.zw;
#endif`).replace('#include <beginnormal_vertex>',`
mat4 fanAt=modelMatrix*instanceMatrix;vec2 right=fanRight(fanAt,seed);
// Round like a body: the edges look aside, the shoulders a little up.
vec3 objectNormal=normalize(vec3(right.x*position.x*.75-right.y*.7,.25+.2*position.y,right.y*position.x*.75+right.x*.7));`).replace('#include <begin_vertex>',`
${FAN_CLOCK}
float up=position.y*size.y,across=(onBox.x-size.z)*sign(fanData.x)*size.x,seated=step(size.w,.5),cheer=step(1.5,size.w);
// The shins of the seated hang before the seat, their hips are on it.
float ahead=seated*${SHINS.toFixed(2)}*(1.0-smoothstep(.36,.52,position.y));
// Weight from one side to the other, a nod to a neighbour; now and then excited: a bounce in the seat, a jump on the feet.
float high=max(0.0,position.y-.35*seated);
across+=high*high*(.035*sin(t*.83)+.02*sin(t*1.9+seed*9.0)+cheer*.07*sin(t*5.3));
up+=excite*max(0.0,sin(t*7.0))*(seated*high*.05+cheer*.16)+high*.012*sin(t*1.3);
vec3 transformed=vec3(right.x*across,up-seated*${SEAT.toFixed(2)},right.y*across+ahead);
vFanLight=fanData.zw;vShirt=fanShirt;vFanTone=.84+.24*fract(seed*17.7);
// Where the fan looks and how near a lamp of the stand's roof it sits: the fixtures every few metres along the row, each
// pool a little off the last (1 under a lamp).
vec3 fanRow=normalize(fanAt[0].xyz);vFanFront=normalize(fanAt[2].xyz);float fanAlong=dot(fanAt[3].xz,fanRow.xz);
vLampPool=(.5+.5*cos(fanAlong*1.05+seed*.7))*(.78+.22*cos(fanAlong*.19+seed*2.0));`);
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec2 vFanLight;varying vec3 vShirt,vFanFront;varying float vLampPool,vFanTone;uniform float standLights;uniform sampler2D fanShirts;').replace('#include <map_fragment>',`
#ifdef USE_MAP
vec4 fanTexel=texture2D(map,vMapUv);
// The smaller mipmaps keep the body's coverage (heads and arms would thin out with distance).
float fanLod=max(0.0,log2(max(length(dFdx(vMapUv)),length(dFdy(vMapUv)))*${ATLAS_SIZE}.0));
fanTexel.a=min(1.0,fanTexel.a*(1.0+fanLod*.22));
// The shirt: its folds in grey (middle .4) times this fan's colour.
fanTexel.rgb=mix(fanTexel.rgb*vFanTone*.95,fanTexel.rgb*2.5*vShirt,texture2D(fanShirts,vMapUv).g);
diffuseColor*=fanTexel;
#endif`).replace('#include <normal_fragment_begin>',`#include <normal_fragment_begin>
normal=normalize(vNormal);nonPerturbedNormal=normal;`).replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
// Under the stand's roof: the sun reaches only some rows, and the back rows see little sky.
reflectedLight.directDiffuse*=vFanLight.x;reflectedLight.directSpecular*=vFanLight.x;
reflectedLight.indirectDiffuse*=vFanLight.y;reflectedLight.indirectSpecular*=vFanLight.y;
#if NUM_DIR_LIGHTS > 0
 // Even in the roof's shade a fan has a side toward the sun (the light bounced off the sunlit track and apron) and one
 // away from it, and more sky on the shoulders than the lap: wrapped light, so torsos are not lit flat like cut-outs.
 float fanWrap=clamp((dot(normal,directionalLights[0].direction)+.6)/1.6,0.0,1.0);
 reflectedLight.indirectDiffuse*=mix(.8,1.3,fanWrap)*(.9+.16*inverseTransformDirection(normal,viewMatrix).y);
#endif
// After dark the stands' lamps (STAND_LIGHTS, weather.js): the fixtures along the roof's front edge over the rows and the
// track's floodlights before them, a warm light from above and in front of each fan (under the roof too: the lamps hang
// there), stronger under a fixture, wrapped round the shoulders so a torso is not lit flat.
if(standLights>0.0){
 vec3 lampUp=normalize((viewMatrix*vec4(0.0,1.0,0.0,0.0)).xyz),lampFront=normalize((viewMatrix*vec4(vFanFront,0.0)).xyz);
 float lampLit=clamp((dot(normal,normalize(lampUp*.8+lampFront*.6))+.5)/1.5,0.0,1.0)*(.45+.55*vLampPool)*(.55+.45*vFanLight.y);
 reflectedLight.directDiffuse+=diffuseColor.rgb*RECIPROCAL_PI*vec3(1.0,.9,.76)*(${STAND_LAMP.toFixed(2)}*standLights*lampLit);
}`);
 };
 material.customProgramCacheKey=()=>'crowd-photo-v1';return material;
}

// The strip a fan is drawn on: shoes, knees, hips and the top of the picture (the seated bend at the knees and hips).
function fanStrip(){
 const g=new THREE.BufferGeometry(),pos=[],index=[];
 for(const v of [0,.36,.52,1])pos.push(-1,v,0,1,v,0);
 for(let k=0;k<3;k++)index.push(k*2,k*2+1,k*2+3,k*2,k*2+3,k*2+2);
 g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(new Float32Array(24).map((_,i)=>i%3===2?1:0),3));g.setAttribute('uv',new THREE.Float32BufferAttribute(new Float32Array(16),2));g.setIndex(index);
 g.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,.7,.2),1.9);return g;
}

// The flags: stick and cloth waved from a cheering fan's fist, every flag of the circuit in one draw. Brazil's green
// (with its yellow diamond on some), its yellow, white, a blue or a red team's, or the fan's own shirt; plain or in two
// halves, across or down.
function flagGeometry(){
 const pos=[],index=[],n=6,quad=(a,b,c,d)=>index.push(a,b,d,a,d,c);
 // (x: how far from the stick, 0-1; y: up the cloth, 0-1; z: 0 the stick, 1 the cloth.)
 pos.push(-1,0,0,1,0,0,-1,1,0,1,1,0);quad(0,1,2,3);
 for(let v=0;v<2;v++)for(let u=0;u<=n;u++)pos.push(u/n,v,1);
 for(let u=0;u<n;u++)quad(4+u,5+u,4+u+n+1,5+u+n+1);
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_,i)=>i%3===2?1:0),3));g.setIndex(index);
 g.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,2,0),2.4);return g;
}
function flagMaterial(){
 const material=new THREE.MeshStandardMaterial({name:'Bandeiras_da_torcida',roughness:.9,metalness:0,side:THREE.DoubleSide});
 material.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,{landTime:LAND_TIME,standLights:STAND_LIGHTS});
  shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
attribute vec4 fanData;attribute vec3 fanShirt,flagHand;uniform float landTime;varying vec3 vFlag,vFlagA,vFlagB;varying vec2 vFanLight;
${FAN_TURN}`).replace('#include <beginnormal_vertex>',`
float seed=fanData.y;${FAN_CLOCK}
mat4 fanAt=modelMatrix*instanceMatrix;vec2 right=fanRight(fanAt,seed);float cloth=position.z,far=position.x*cloth,size=.8+.5*fract(seed*3.77);
float ripple=t*9.0-far*5.5;vec3 front=vec3(-right.y,0.0,right.x),side=vec3(right.x,0.0,right.y);
vec3 objectNormal=normalize(front+side*cos(ripple)*.45*far*cloth+vec3(0.0,.2,0.0));`).replace('#include <begin_vertex>',`
// The stick swings from side to side in the fist; the cloth trails behind the swing and ripples out from the stick.
float swing=.5*sin(t*3.1)+.12*sin(t*7.3);vec2 along=vec2(sin(swing),cos(swing)),out2=vec2(along.y,-along.x)*sign(flagHand.z);
float stick=.95*size;vec2 p=cloth<.5?along*(position.y*stick-.12)+vec2(along.y,-along.x)*position.x*.011:along*(stick*(.48+.52*position.y)-.12)+out2*position.x*.72*size;
p.y-=cloth*far*far*.16*(1.0-.6*abs(cos(t*3.1)));
vec3 transformed=side*(flagHand.x+p.x)+vec3(0.0,flagHand.y+p.y+cloth*sin(ripple*.8+1.0)*.035*far,0.0)+front*(.06+cloth*sin(ripple)*.09*far);
transformed.y+=excite*max(0.0,sin(t*7.0))*.16;
float fk=fract(seed*5.7),fp=fract(seed*29.1);
vec3 green=vec3(.02,.24,.07),yellow=vec3(.5,.4,.04),white=vec3(.55,.55,.53),blue=vec3(.03,.07,.26),red=vec3(.36,.04,.04);
vFlagA=cloth<.5?vec3(.2,.17,.13):fk<.3?green:fk<.45?yellow:fk<.55?white:fk<.66?blue:fk<.77?red:fanShirt;
vFlagB=fk<.3?yellow:fk<.45?green:fk<.55?(fp<.5?red:blue):fk<.66?white:fk<.77?(fp<.5?white:vec3(.03)):white;
vFlag=vec3(position.xy,cloth<.5?-1.0:fk<.3&&fp>.35?3.0:fp<.35?0.0:fp<.7?1.0:2.0);vFanLight=fanData.zw;`);
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vFlag,vFlagA,vFlagB;varying vec2 vFanLight;uniform float standLights;').replace('#include <color_fragment>',`
vec2 flagEdge=fwidth(vFlag.xy)+.02;diffuseColor.rgb=vFlagA;
if(vFlag.z>-.5){
 float second=vFlag.z<.5?0.0:vFlag.z<1.5?smoothstep(.5-flagEdge.x,.5+flagEdge.x,vFlag.x):vFlag.z<2.5?smoothstep(.5-flagEdge.y,.5+flagEdge.y,vFlag.y):1.0-smoothstep(.4-flagEdge.x,.4+flagEdge.x,abs(vFlag.x-.5)*.95+abs(vFlag.y-.5));
 diffuseColor.rgb=mix(diffuseColor.rgb,vFlagB,second);
}`).replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
reflectedLight.directDiffuse*=vFanLight.x;reflectedLight.indirectDiffuse*=vFanLight.y;
reflectedLight.directDiffuse+=diffuseColor.rgb*RECIPROCAL_PI*vec3(1.0,.9,.76)*(${(STAND_LAMP*.8).toFixed(2)}*standLights);`);
 };
 material.customProgramCacheKey=()=>'crowd-flags-v1';return material;
}

// Seated fans on every grandstand step found in the static scene. Each step is a box; its top face
// gives the row. A step may also be {corners, face: [x, z], depth, sun}: the direction its fans look,
// how deep the row sits under a roof (0 front, 1 back) and the share of it the sun reaches.
// Friends sit together in one colour, fan clubs fill sectors, seats empty in patches; some fans
// stand, cheer or wave a flag, and everyone moves on their own clock.
// lean (Baixo, integrated video): seats further apart, a tenth fewer fans.
// step.stand: a row of people standing (on a city's sidewalk behind the fences: city-crowd.js), none seated; step.ground(x, y):
// each one's feet on the ground there (a sidewalk climbing a hill), not on the row's highest corner.
export function createCrowd(steps,{mobile=false,lean=false,textures=null}={}){
 // keep: each fan's own draw, from a second stream so the stands' layout is as before; fill(f) shows the fans whose draw
 // is under f (Modo História's supporters' morale, story-career.js standsFill), so the empty seats fall anywhere.
 const rand=random(steps.length*131+7),keep=random(steps.length*977+3),items=[],spacing=lean||mobile?.78:.69;
 // Nobody beside their double: a figure waits until the row's last six and the row in front's nearest have gone by.
 let before=[];
 for(const step of steps){
  const corners=step.corners??step,face=step.face;
  // Order the four corners around the centre so consecutive points share an edge.
  const mx=corners.reduce((v,q)=>v+q.x,0)/4,mz=corners.reduce((v,q)=>v+q.z,0)/4,top=[...corners].sort((u,v)=>Math.atan2(u.z-mz,u.x-mx)-Math.atan2(v.z-mz,v.x-mx));
  const [a,b,c,d]=top,cx=(a.x+b.x+c.x+d.x)/4,cz=(a.z+b.z+c.z+d.z)/4,y=Math.max(a.y,b.y,c.y,d.y);
  // Longest edge of the top face is the row direction.
  const edges=[[a,b],[b,c],[c,d],[d,a]].map(([p,q])=>({dx:q.x-p.x,dz:q.z-p.z,l:Math.hypot(q.x-p.x,q.z-p.z)})).sort((u,v)=>v.l-u.l),row=edges[0];
  if(row.l<4)continue;let ux=row.dx/row.l,uz=row.dz/row.l;
  // Fans look along (-uz, ux): turn the row so that is the requested direction.
  if(face&&face[1]*ux-face[0]*uz<0){ux=-ux;uz=-uz;}
  const turn=Math.atan2(-uz,ux),covered=step.depth!==undefined,sun=step.sun??1,sky=covered?1.05-.5*Math.pow(step.depth,.75):1;
  // Each row starts at its own offset and seats are not evenly spaced, so fans never line up in columns.
  // (a standing row draws from few poses, so it looks further back)
  const far=step.stand?10:6;let group=0,shirt=null,standing=false,recent=[];const here=[];
  for(let t=-row.l/2+.3+rand()*spacing*.8;t<row.l/2-.3;t+=spacing*(.82+rand()*.36)){
   const px=cx+ux*t,pz=cz+uz*t;
   if(valueNoise(px*.23+7.3,pz*.23+(step.depth??0)*2.6)<.17||rand()<.04){group=0;continue;}
   const club=FAN_CLUBS[(n=>n<.27?1:n>.8?3:n>.7?2:0)(valueNoise(px/24+3.1,pz/24-1.7))];
   if(group<=0){group=1+Math.floor(Math.pow(rand(),1.7)*5);shirt=pickShirt(club&&rand()<.6?club:SHIRT_MIX,rand);standing=!!step.stand||rand()<.09;}
   group--;
   const own=rand()<.72?shirt:pickShirt(club&&rand()<.5?club:SHIRT_MIX,rand),bright=.8+rand()*.32,r=rand();
   // Standing groups watch, cheer or wave a flag; now and then somebody seated gets up alone.
   const up=standing||r<.035,near=[...recent,...before.filter(q=>Math.hypot(q.px-px,q.pz-pz)<1.9).map(q=>q.figure)];
   // None of the people around: those of the pool not seen here yet, else the one seen longest ago; the few who can hold a
   // flag leave it when they are all here already.
   const fresh=list=>list.filter(f=>!near.includes(f)),flags=up&&(standing?r>.86:r<.012)?fresh(FLAG_HANDS.map(h=>h.figure)):[],flag=flags.length>0;
   const all=!up?SEATED:r<(step.stand?.62:.4)?STANDING:CHEERING,rest=flag?flags:fresh(all),pool=rest.length?rest:[all.reduce((a,b)=>near.lastIndexOf(b)<near.lastIndexOf(a)?b:a)];
   const figure=pool[Math.floor(rand()*pool.length)];
   recent.push(figure);if(recent.length>far)recent.shift();here.push({px,pz,figure});
   // (On their feet: on the floor before a bench, its height below the seat; on the step itself where the step is the seat.)
   const depth=(rand()-.5)*.14+(up&&!step.stand?(covered?-.3:0):0),along=t+(rand()-.5)*.1;
   const ix=cx+ux*along+uz*depth,iy=-(cz+uz*along-ux*depth);
   items.push({x:ix,y:iy,z:(step.ground?.(ix,iy)??y)-(up&&covered?.36:0),turn,color:own.map(v=>v*bright),scale:.93+rand()*.12,figure,mirror:rand()<.5,flag,seed:rand(),sun,sky:sky*(.93+rand()*.14),street:!!step.stand,keep:step.stand?0:keep()});
  }
  before=before.concat(here).slice(-240);
 }
 const root=new THREE.Group();root.name='Torcida';
 const matrix=new THREE.Matrix4(),strip=fanStrip(),material=fanMaterial(textures),blocks=new Map(),shown=[],UP=new THREE.Vector3(0,1,0);
 for(const item of items){const key=Math.floor(item.x/CROWD_CELL)+':'+Math.floor(item.y/CROWD_CELL);if(!blocks.has(key))blocks.set(key,[]);blocks.get(key).push(item);}
 // One draw of a list of fans (or of their flags): in the order of their draws, so the first `count` instances are the
 // fans a fill shows (a city's street fans always, their posts stay solid).
 const draw=(name,shape,look,list,extra)=>{
  list.sort((a,b)=>a.keep-b.keep);
  const n=list.length,data=new Float32Array(n*4),shirts=new Float32Array(n*3),g=new THREE.BufferGeometry();
  for(const [k,v] of Object.entries(shape.attributes))g.setAttribute(k,v);g.setIndex(shape.index);g.boundingSphere=shape.boundingSphere.clone();
  g.setAttribute('fanData',new THREE.InstancedBufferAttribute(data,4));g.setAttribute('fanShirt',new THREE.InstancedBufferAttribute(shirts,3));
  const mesh=new THREE.InstancedMesh(g,look,n);mesh.name=name;mesh.castShadow=false;mesh.receiveShadow=true;
  list.forEach((item,i)=>{matrix.compose(new THREE.Vector3(item.x,item.z,-item.y),new THREE.Quaternion().setFromAxisAngle(UP,item.turn),new THREE.Vector3(item.scale,item.scale,item.scale));mesh.setMatrixAt(i,matrix);data.set([(item.figure+1)*(item.mirror?-1:1),item.seed,item.sun,item.sky],i*4);shirts.set(item.color,i*3);});
  extra?.(g,list);mesh.computeBoundingSphere();root.add(mesh);
  const block={mesh,keeps:list.map(item=>item.keep),people:shape===strip};shown.push(block);return mesh;
 };
 for(const list of blocks.values())draw('Torcida_bloco',strip,material,list);
 const flags=items.filter(item=>item.flag);
 if(flags.length)draw('Torcida_bandeiras',flagGeometry(),flagMaterial(),flags,(g,list)=>{
  const hands=new Float32Array(list.length*3);
  list.forEach((item,i)=>{const h=FLAG_HANDS.find(q=>q.figure===item.figure),f=FIGURES[item.figure],s=item.mirror?-1:1;hands.set([(h.u-f.middle)*f.width*s,h.v*f.height,-s],i*3);});
  g.setAttribute('flagHand',new THREE.InstancedBufferAttribute(hands,3));
 });
 let filled=1;
 const fill=f=>{f=Math.max(0,Math.min(1,f));if(f===filled)return;filled=f;for(const b of shown){let k=0;while(k<b.keeps.length&&b.keeps[k]<f)k++;b.mesh.count=f>=1?b.keeps.length:k;}root.visible=shown.some(b=>b.mesh.count>0);};
 // (Those standing on the ground, a city's sidewalks: posts where a car may come at them, physics.js addRoamSolids.)
 return {root,count:items.length,flags:flags.length,standing:items.filter(it=>it.street).map(it=>({x:it.x,y:it.y,r:.3})),fill,
  shown:()=>shown.reduce((sum,b)=>sum+(b.people?b.mesh.count:0),0)};
}
