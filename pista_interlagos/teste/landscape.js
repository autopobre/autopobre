import * as THREE from 'three';
import {clamp,guardrailPresent,guardrailClearance} from './physics.js';
import {sceneryBands} from './track-clearance.js';
import {LakeWaves,waveVertexCommon,waveVertex,waveFragmentCommon,waveClip} from './lake-waves.js';
import {createVergeVegetation} from './verge-vegetation.js';
import {createTreeField,prepareTrees,treeQuality} from './tree-field.js';
import {SPECIES} from './tree-models.js';
import {carShadowPatch} from './car-shadow.js';
import {groundNoiseTexture,GROUND_NOISE_GLSL,TILE_VARIANT_GLSL} from './ground-noise.js';
import {loadGroundTextures,groundProfile,groundToneUniforms,photoMean,GROUND_TONE_GLSL,GROUND_TILE,GROUND_MEAN,LAND_BROAD,LAND_MID,LAND_NEAR,LAND_FINE} from './ground-textures.js';
import {asphaltTone} from './track-surface.js';
import {skyMirror} from './sky.js';
import {Town,SKYLINE_FAR} from './town-buildings.js';

// Land cover is read from the 2020 GeoSampa orthophoto already packed in the
// track GLB: woods become 3D trees, orange roofs become houses, dark smooth
// areas become water. This is a visual interpretation for the game, not a survey.
const FIELD_RANGE=80;
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
export function random(seed){let s=(seed>>>0)||1;return()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};}
const shared={time:{value:0}};
// The scenery's clock (wind, water), for the crowd's own moves (crowd.js).
export const LAND_TIME=shared.time;
export {SKYLINE_FAR};

export function terrainHeight(data,x,y){
 const t=data.terrain,fx=clamp((x-t.x0)/t.step,0,t.nx-1.001),fy=clamp((y-t.y0)/t.step,0,t.ny-1.001),ix=Math.floor(fx),iy=Math.floor(fy),u=fx-ix,v=fy-iy,k=iy*t.nx+ix;
 return (t.z[k]*(1-u)+t.z[k+1]*u)*(1-v)+(t.z[k+t.nx]*(1-u)+t.z[k+t.nx+1]*u)*v;
}

// The verges' grass cards (verge-vegetation.js), kept for the session with the ground's textures.
let grassAtlas=null;
// The land's own layers (ground-textures.js) and the plain tiles other scenery wears: gravel (Curvelo's trap), concrete.
export async function loadTerrainTextures(renderer){
 const loader=new THREE.TextureLoader(),[land,gravel,concrete,grass,wall]=await Promise.all([loadGroundTextures(renderer),...['brita_diff_v1.jpg','concreto_diff_v1.jpg','capim_v1.webp','concreto_parede_v1.jpg'].map(name=>loader.loadAsync(`./assets/texturas/${name}`)),prepareTrees(renderer)]);
 const anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy()),maps=[gravel,concrete,grass,wall];
 for(const map of maps){map.wrapS=map.wrapT=THREE.RepeatWrapping;map.anisotropy=anisotropy;if(map!==wall)map.colorSpace=THREE.SRGBColorSpace;}
 grass.wrapS=grass.wrapT=THREE.ClampToEdgeWrapping;grass.anisotropy=Math.min(4,anisotropy);grassAtlas=grass;
 return {...land,gravel,concrete,wall,dispose(){for(const m of [land.ground,land.slope,...maps])m.dispose();}};
}

// Signed distance from every terrain texel to the nearest paved or built band
// (track, pit lane, garages, grandstands; metres), plus the lateral offset used
// for mowing stripes. Rendering and scenery placement share it.
export function buildTrackField(data,resolution=1024){
 const t=data.terrain,x0=t.x0,y0=t.y0,width=(t.nx-1)*t.step,height=(t.ny-1)*t.step;
 const nx=resolution,ny=Math.max(2,Math.round(resolution*height/width)),sx=width/nx,sy=height/ny;
 const edge=new Float32Array(nx*ny).fill(FIELD_RANGE),side=new Float32Array(nx*ny).fill(FIELD_RANGE),water=new Float32Array(nx*ny),inside=new Uint8Array(nx*ny),paint=new Float32Array(nx*ny),owner=new Uint8Array(nx*ny).fill(255),bands=[];
 const a=data.samples,n=a.length;
 // A band that is only kept clear (land: the bank under Interlagos' mural) is ground, not paving: its cells count as built
 // on for the scenery, and the shader still gets their distance to the nearest paving (paved).
 const all=sceneryBands(data),kept=all.filter(b=>b.land);let paved=edge;
 for(const band of [...all.filter(b=>!b.land),...kept]){
  if(band===kept[0])paved=edge.slice();
  const b=band.points,count=b.length,own=bands.push(band.name)-1;
  for(let i=0;i<(band.closed?count:count-1);i++){
   // Band points are [x, y, left x, left y, lo, hi]: measure from its middle line.
   const p=b[i],q=b[(i+1)%count],pc=(p[4]+p[5])/2,qc=(q[4]+q[5])/2,ph=(p[5]-p[4])/2,qh=(q[5]-q[4])/2;
   const ax=p[0]+p[2]*pc,ay=p[1]+p[3]*pc,bx=q[0]+q[2]*qc,by=q[1]+q[3]*qc,dx=bx-ax,dy=by-ay,len2=Math.max(1e-6,dx*dx+dy*dy),reach=FIELD_RANGE+Math.max(ph,qh);
   const i0=Math.max(0,Math.floor((Math.min(ax,bx)-reach-x0)/sx)),i1=Math.min(nx-1,Math.ceil((Math.max(ax,bx)+reach-x0)/sx));
   const j0=Math.max(0,Math.floor((Math.min(ay,by)-reach-y0)/sy)),j1=Math.min(ny-1,Math.ceil((Math.max(ay,by)+reach-y0)/sy));
   for(let j=j0;j<=j1;j++){
    const y=y0+(j+.5)*sy,row=j*nx;
    for(let k=i0;k<=i1;k++){
     const x=x0+(k+.5)*sx;let u=((x-ax)*dx+(y-ay)*dy)/len2;u=u<0?0:u>1?1:u;
     const ex=x-ax-u*dx,ey=y-ay-u*dy,e=Math.sqrt(ex*ex+ey*ey)-(ph+(qh-ph)*u),index=row+k;
     if(e<edge[index]){edge[index]=e;owner[index]=own;if(!band.land)side[index]=ex*(p[2]+(q[2]-p[2])*u)+ey*(p[3]+(q[3]-p[3])*u)+pc+(qc-pc)*u;}
    }
   }
  }
 }
 // Scanline fill of the closed centre line: the infield never receives houses.
 for(let j=0;j<ny;j++){
  const y=y0+(j+.5)*sy,cuts=[];
  for(let i=0;i<n;i++){const p=a[i],q=a[(i+1)%n];if((p[2]>y)!==(q[2]>y))cuts.push(p[1]+(y-p[2])/(q[2]-p[2])*(q[1]-p[1]));}
  cuts.sort((u,v)=>u-v);
  for(let c=0;c+1<cuts.length;c+=2){const k0=Math.max(0,Math.ceil((cuts[c]-x0)/sx-.5)),k1=Math.min(nx-1,Math.floor((cuts[c+1]-x0)/sx-.5));for(let k=k0;k<=k1;k++)inside[j*nx+k]=1;}
 }
 const texture=new THREE.DataTexture(new Uint16Array(nx*ny*4),nx,ny,THREE.RGBAFormat,THREE.HalfFloatType);
 texture.magFilter=texture.minFilter=THREE.LinearFilter;texture.wrapS=texture.wrapT=THREE.ClampToEdgeWrapping;texture.generateMipmaps=false;
 // Alpha: the infield flag (CPU only) plus half the painted run-off reaching the kerb (markRunoffPaint),
 // so the shader reads the paint as fract(a)*2 (the flag only changes under the road).
 // owner: the band each cell's distance is to (its name in bands): grass keeps further off a garage than off the lap.
 const field={data,owner,bands,nx,ny,x0,y0,width,height,sx,sy,edge,side,water,inside,paint,texture,
  cell(x,y){const k=Math.floor((x-x0)/sx),j=Math.floor((y-y0)/sy);return k<0||j<0||k>=nx||j>=ny?-1:j*nx+k;},
  upload(){const out=texture.image.data,h=THREE.DataUtils.toHalfFloat;for(let i=0;i<nx*ny;i++){out[i*4]=h(paved[i]);out[i*4+1]=h(side[i]);out[i*4+2]=h(water[i]);out[i*4+3]=h(inside[i]+Math.min(paint[i],1)*.49);}texture.needsUpdate=true;}
 };
 field.upload();
 return field;
}

// CPU copy of the orthophoto at ~1.15 m per pixel, with its UV projection
// fitted from the terrain mesh that carries it.
export function readOrtho(texture,geometry){
 const image=texture?.image;if(!image?.width||!geometry?.attributes.uv)return null;
 const w=Math.min(1400,image.width),h=Math.round(image.height*w/image.width);
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
 const context=canvas.getContext('2d',{willReadFrequently:true});context.drawImage(image,0,0,w,h);
 const pixels=context.getImageData(0,0,w,h).data;canvas.width=canvas.height=1;
 const pos=geometry.attributes.position,uv=geometry.attributes.uv;let a=0,b=0,c=0,d=0;
 for(let i=1;i<pos.count;i++){const x=pos.getX(i),z=pos.getZ(i);if(x<pos.getX(a))a=i;if(x>pos.getX(b))b=i;if(z<pos.getZ(c))c=i;if(z>pos.getZ(d))d=i;}
 const ku=(uv.getX(b)-uv.getX(a))/(pos.getX(b)-pos.getX(a)),bu=uv.getX(a)-ku*pos.getX(a);
 const kv=(uv.getY(d)-uv.getY(c))/(pos.getZ(d)-pos.getZ(c)),bv=uv.getY(c)-kv*pos.getZ(c);
 const lum=new Float32Array(w*h);for(let i=0;i<w*h;i++)lum[i]=(.299*pixels[i*4]+.587*pixels[i*4+1]+.114*pixels[i*4+2])/255;
 // Local luminance variation separates flat water from textured canopies.
 const sum=new Float64Array((w+1)*(h+1)),sq=new Float64Array((w+1)*(h+1));
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const v=lum[y*w+x],i=(y+1)*(w+1)+x+1;sum[i]=v+sum[i-1]+sum[i-w-1]-sum[i-w-2];sq[i]=v*v+sq[i-1]+sq[i-w-1]-sq[i-w-2];}
 const rough=new Float32Array(w*h),r=2;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const xa=Math.max(0,x-r),xb=Math.min(w,x+r+1),ya=Math.max(0,y-r),yb=Math.min(h,y+r+1),count=(xb-xa)*(yb-ya);
  const box=s=>s[yb*(w+1)+xb]-s[ya*(w+1)+xb]-s[yb*(w+1)+xa]+s[ya*(w+1)+xa],mean=box(sum)/count;
  rough[y*w+x]=Math.sqrt(Math.max(0,box(sq)/count-mean*mean));
 }
 return {w,h,pixels,lum,rough,uv:[ku,bu,kv,bv],
  index(x,y){const u=ku*x+bu,v=kv*(-y)+bv;return u<0||u>=1||v<0||v>=1?-1:Math.floor(v*h)*w+Math.floor(u*w);}};
}

export function landCover(ortho,i){
 const p=ortho.pixels,r=p[i*4]/255,g=p[i*4+1]/255,b=p[i*4+2]/255,lum=ortho.lum[i],mx=Math.max(r,g,b),mn=Math.min(r,g,b),sat=(mx-mn)/Math.max(mx,.001);
 return {lum,r,g,b,rough:ortho.rough[i],
  tree:smooth(0,.05,g-b)*smooth(-.06,-.01,g-r)*(1-smooth(.3,.42,lum)),
  roof:smooth(.07,.14,r-g)*smooth(.03,.1,g-b)*smooth(.3,.45,r),
  paved:(1-smooth(.1,.2,sat))*smooth(.35,.5,lum),
  // Painted run-off (blue-green), as the terrain shader reads it (paintM).
  paint:smooth(.05,.12,b-r)*smooth(.05,.12,g-r)*smooth(.3,.45,lum),
  water:(1-smooth(.13,.19,lum))*(1-smooth(.012,.03,ortho.rough[i]))};
}
// Where tyres off the track throw dirt (tyre-smoke.js soft): not on the photo's grey paving, nor on the
// painted run-off the terrain draws as teal asphalt (field.paint past the shader's .5 line; too saturated
// to read as paved).
export function looseGround(field,ortho){
 return (x,y)=>{const c=field?.cell(x,y)??-1;if(c>=0&&field.paint[c]>.5)return false;const i=ortho.index(x,y);return i<0||landCover(ortho,i).paved<.35;};
}

// Painted run-off (field.paint; the terrain shader and the verge grass both read it). It is paved from
// the track up to the barrier where there is one (the real barrier stands further out, so the photo's
// paint runs on behind it into the grass), 16 m out where there is none; blue-green further away is
// shade or water, not paint. Near the track the thin kerb tints the metre or two beside it in the
// photograph, which then read as grass: a cell takes the paint found up to 4.5 m further out.
const RUNOFF_OPEN=16;
function markRunoffPaint(field,ortho,data){
 const {nx,ny,sx,sy,x0,y0,edge,paint}=field,a=data.samples,n=a.length,L=data.meta.reconstructed_xy_m,step=Math.min(sx,sy)*.6;
 // How far out from the road edge each cell may be painted (0: not at all).
 const reach=new Float32Array(nx*ny);
 for(const side of [-1,1])for(let i=0;i<n;i++){
  const p=a[i],q=a[(i+1)%n],len=((i+1<n?q[0]:L)-p[0])||1;
  for(let f=0;f<1;f+=Math.min(1,step/len)){
   const s=p[0]+f*len,lerp=k=>p[k]+(q[k]-p[k])*f,limit=guardrailPresent(data,s,side)?guardrailClearance(data,s,side)+.3:RUNOFF_OPEN;
   const ux=-lerp(8)*side,uy=lerp(7)*side,half=lerp(4)/2,cx=lerp(1),cy=lerp(2);
   for(let d=-.5;d<=limit+Math.max(sx,sy)*1.5;d+=step){const c=field.cell(cx+ux*(half+d),cy+uy*(half+d));if(c>=0)reach[c]=Math.max(reach[c],limit);}
  }
 }
 let marked=0;
 for(let j=1;j<ny-1;j++)for(let k=1;k<nx-1;k++){
  const i=j*nx+k,e=edge[i];if(!reach[i]||e<-1)continue;
  // Outward: up the distance to the track.
  let gx=(edge[i+1]-edge[i-1])/(2*sx),gy=(edge[i+nx]-edge[i-nx])/(2*sy);const g=Math.hypot(gx,gy);if(g<1e-3)continue;gx/=g;gy/=g;
  const x=x0+(k+.5)*sx,y=y0+(j+.5)*sy;let best=0;
  for(const r of [0,1.5,3,4.5]){if(r&&(e>6||e+r>reach[i]))break;const o=ortho.index(x+gx*r,y+gy*r);if(o>=0)best=Math.max(best,landCover(ortho,o).paint);}
  if(best>.3)paint[i]=1;
 }
 // One pixel of the photo decides a cell: close the pinholes and drop the specks it leaves. Then the
 // barrier side becomes a ramp across the cell (its share inside the reach), so the shader's .5 line
 // runs smooth along the barrier instead of beading round the cells.
 const was=paint.slice(),cell=Math.max(sx,sy);
 for(let j=1;j<ny-1;j++)for(let k=1;k<nx-1;k++){
  const i=j*nx+k;if(!reach[i])continue;
  const around=was[i-1]+was[i+1]+was[i-nx]+was[i+nx];
  const on=was[i]?around>1:around>=3;
  paint[i]=on?clamp((reach[i]-edge[i])/cell+.5,0,1):0;marked+=paint[i]>.5;
 }
 return marked;
}

// Floating plants and glare leave dry specks inside a lake: close them, but keep
// real islands (holes larger than maxCells).
function fillHoles(cells,nx,maxCells){
 let k0=Infinity,k1=-1,j0=Infinity,j1=-1;
 for(const c of cells){const k=c%nx,j=(c-k)/nx;k0=Math.min(k0,k);k1=Math.max(k1,k);j0=Math.min(j0,j);j1=Math.max(j1,j);}
 const w=k1-k0+3,h=j1-j0+3,grid=new Uint8Array(w*h),stack=[];   // 1 water, 2 open land, 3 enclosed
 for(const c of cells){const k=c%nx,j=(c-k)/nx;grid[(j-j0+1)*w+k-k0+1]=1;}
 const flood=(start,mark,visit)=>{grid[start]=mark;stack.push(start);while(stack.length){const i=stack.pop(),x=i%w;visit?.(i);
  for(const n of [x>0?i-1:-1,x<w-1?i+1:-1,i-w,i+w])if(n>=0&&n<w*h&&grid[n]===0){grid[n]=mark;stack.push(n);}}};
 flood(0,2);   // the padded border reaches all land around the lake
 for(let i=0;i<w*h;i++){if(grid[i])continue;const hole=[];flood(i,3,q=>hole.push(q));
  if(hole.length<=maxCells)for(const q of hole){const x=q%w,y=(q-x)/w;cells.push((y-1+j0)*nx+x-1+k0);}}
 return cells;
}

// Lakes and rivers: dark, smooth, flat and large. Each body gets a level surface.
function findWater(field,ortho,data){
 const {nx,ny,x0,y0,sx,sy}=field,mask=new Uint8Array(nx*ny),bodies=[];
 for(let j=1;j<ny-1;j++)for(let k=1;k<nx-1;k++){
  const x=x0+(k+.5)*sx,y=y0+(j+.5)*sy,i=ortho.index(x,y);if(i<0||field.edge[j*nx+k]<6||ortho.lum[i]>.19||ortho.rough[i]>.03)continue;
  const slope=Math.hypot(terrainHeight(data,x+3,y)-terrainHeight(data,x-3,y),terrainHeight(data,x,y+3)-terrainHeight(data,x,y-3))/6;
  if(slope<.06&&landCover(ortho,i).water>.5)mask[j*nx+k]=1;
 }
 const seen=new Uint8Array(nx*ny),stack=[];
 for(let start=0;start<nx*ny;start++){
  if(!mask[start]||seen[start])continue;
  const cells=[];stack.push(start);seen[start]=1;
  while(stack.length){const c=stack.pop();cells.push(c);const k=c%nx,j=(c-k)/nx;
   for(const d of [c-1,c+1,c-nx,c+nx]){if(d<0||d>=nx*ny||seen[d]||!mask[d])continue;if((d===c-1&&k===0)||(d===c+1&&k===nx-1))continue;seen[d]=1;stack.push(d);}}
  if(cells.length*sx*sy<2500)continue;
  const heights=cells.map(c=>{const k=c%nx,j=(c-k)/nx;return terrainHeight(data,x0+(k+.5)*sx,y0+(j+.5)*sy);}).sort((u,v)=>u-v);
  bodies.push({level:heights[Math.floor(heights.length*.6)]+.12,cells:fillHoles(cells,nx,Math.round(600/(sx*sy)))});
 }
 for(const body of bodies)for(const c of body.cells)field.water[c]=1;
 return bodies;
}

// Whitewater around the car (lake-waves.js) breaks into lace: bubbles and streaks that
// fill in as the foam thickens.
const waveWhitewater=`
float waveHash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float waveNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(waveHash(i),waveHash(i+vec2(1,0)),f.x),mix(waveHash(i+vec2(0,1)),waveHash(i+vec2(1,1)),f.x),f.y);}
float waveWhite(vec2 p,float foam){
 float n=waveNoise(p*1.7)*.45+waveNoise(p*4.9+3.7)*.33+waveNoise(p*12.3-1.3)*.22,cover=foam*.72;
 return smoothstep(1.0-cover,1.12-cover,n)*min(1.0,foam*2.0)*.9;
}`;
// Stirred-up bed: brown and opaque.
const WAVE_MUD='vec3(.13,.1,.06)';

// Plain lake water; `patch` makes the mesh that follows the car, lifted by the waves.
function simpleWaterMaterial(shore,waves,patch){
 const material=new THREE.MeshStandardMaterial({name:patch?'Agua_lago_ondas':'Agua_lago',color:0x0d1a17,roughness:.06,metalness:0,envMapIntensity:1.2,polygonOffset:true,polygonOffsetFactor:-1,alphaTest:.5,alphaToCoverage:true});
 material.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,waves.uniforms,{landTime:shared.time,shoreMap:{value:shore.texture},shoreBounds:{value:shore.bounds}});
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vWaterWorld;'+waveVertexCommon).replace('#include <begin_vertex>','#include <begin_vertex>'+waveVertex+'\nvWaterWorld=(modelMatrix*vec4(transformed,1.0)).xyz;');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
uniform float landTime;uniform sampler2D shoreMap;uniform vec4 shoreBounds;varying vec3 vWaterWorld;${waveFragmentCommon}${waveWhitewater}
float waterWave(vec2 p){return sin(p.x)*sin(p.y*.8+p.x*.3);}`).replace('#include <color_fragment>',`#include <color_fragment>
${waveClip('vWaterWorld.xz')}
// The water ends on the smooth shoreline, not on the grid cells it was built from.
float waterShore=texture2D(shoreMap,vec2((vWaterWorld.x-shoreBounds.x)/shoreBounds.z,(-vWaterWorld.z-shoreBounds.y)/shoreBounds.w)).r;
diffuseColor.a=smoothstep(-.3,.3,waterShore);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.1,.095,.07),(1.0-smoothstep(.0,2.8,waterShore))*.5);
vec2 waveSlope=vec2(0.0);
#ifdef LAKE_WAVES
waveSlope=vWaveSlope;
diffuseColor.rgb=mix(diffuseColor.rgb,${WAVE_MUD},vWave.y*.75);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.5,.55,.52),waveWhite(vWaterWorld.xz,vWave.x)*.85);
#endif`).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
vec2 wp=vWaterWorld.xz*.35;float t=landTime*.9;
vec2 ripple=vec2(waterWave(wp+vec2(t,.3*t))-waterWave(wp*1.7-vec2(.6*t,t)),waterWave(wp.yx*1.3+t)-waterWave(wp*.7+vec2(t*.4,-t)))*.035-waveSlope;
normal=normalize(normal+(viewMatrix*vec4(ripple.x,0.0,ripple.y,0.0)).xyz);`);
 };
 if(patch)material.defines={LAKE_WAVES:''};
 material.customProgramCacheKey=()=>'lake-simple-v4'+(patch?'-waves':'');
 // (the sky it mirrors at its full colour: sky.js SKY_REFLECTION)
 return skyMirror(material);
}

function waterMesh(field,bodies,waves,shore){
 const positions=[],indices=[],{nx,x0,y0,sx,sy}=field;
 for(const body of bodies){
  const rows=new Map();
  for(const c of body.cells){const k=c%nx,j=(c-k)/nx;if(!rows.has(j))rows.set(j,[]);rows.get(j).push(k);}
  for(const [j,ks] of rows){
   ks.sort((u,v)=>u-v);let start=ks[0],last=ks[0];
   const quad=(a,b)=>{const base=positions.length/3,xa=x0+(a-1.5)*sx,xb=x0+(b+2.5)*sx,ya=y0+(j-1)*sy,yb=y0+(j+2)*sy;positions.push(xa,body.level,-ya,xb,body.level,-ya,xb,body.level,-yb,xa,body.level,-yb);indices.push(base,base+1,base+2,base,base+2,base+3);};
   for(let i=1;i<=ks.length;i++){if(i<ks.length&&ks[i]===last+1){last=ks[i];continue;}quad(start,last);if(i<ks.length){start=last=ks[i];}}
  }
 }
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setIndex(indices);geometry.computeVertexNormals();
 const mesh=new THREE.Mesh(geometry,simpleWaterMaterial(shore,waves,false));mesh.name='Lagos_e_rio';mesh.receiveShadow=true;return mesh;
}

// Signed distance to the shore in metres (positive over water), so the outline
// is a smooth curve instead of the field's staircase of cells. Every cell also
// knows its nearest lake, for the lake bed, the scenery and the car in the water.
const SHORE_RANGE=24;
function shoreField(field,bodies){
 const {nx,ny,x0,y0,sx,sy,water}=field,pad=Math.ceil(SHORE_RANGE/Math.min(sx,sy))+2;
 let k0=nx,k1=0,j0=ny,j1=0;
 for(const body of bodies)for(const c of body.cells){const k=c%nx,j=(c-k)/nx;k0=Math.min(k0,k);k1=Math.max(k1,k);j0=Math.min(j0,j);j1=Math.max(j1,j);}
 k0=Math.max(0,k0-pad);k1=Math.min(nx-1,k1+pad);j0=Math.max(0,j0-pad);j1=Math.min(ny-1,j1+pad);
 const w=k1-k0+1,h=j1-j0+1,diagonal=Math.hypot(sx,sy),half=(sx+sy)/4,owner=new Int16Array(w*h).fill(-1);
 bodies.forEach((body,b)=>{for(const c of body.cells){const k=c%nx-k0,j=(c-c%nx)/nx-j0;owner[j*w+k]=b;}});
 // Two-pass chamfer distance from every cell to the nearest cell of the other kind.
 const chamfer=(wet,nearest=null)=>{
  const d=new Float32Array(w*h);
  for(let j=0;j<h;j++)for(let k=0;k<w;k++)d[j*w+k]=(water[(j+j0)*nx+k+k0]>.5)===wet?1e6:0;
  const relax=(k,j,dk,dj,cost)=>{const kk=k+dk,jj=j+dj;if(kk<0||jj<0||kk>=w||jj>=h)return;const n=jj*w+kk,v=d[n]+cost,i=j*w+k;if(v<d[i]){d[i]=v;if(nearest)nearest[i]=nearest[n];}};
  for(let j=0;j<h;j++)for(let k=0;k<w;k++){relax(k,j,-1,0,sx);relax(k,j,0,-1,sy);relax(k,j,-1,-1,diagonal);relax(k,j,1,-1,diagonal);}
  for(let j=h-1;j>=0;j--)for(let k=w-1;k>=0;k--){relax(k,j,1,0,sx);relax(k,j,0,1,sy);relax(k,j,1,1,diagonal);relax(k,j,-1,1,diagonal);}
  return d;
 };
 const nearest=Int16Array.from(owner),toDry=chamfer(true),toWet=chamfer(false,nearest);
 const sdf=new Float32Array(w*h),out=new Uint16Array(w*h),toHalf=THREE.DataUtils.toHalfFloat;
 for(let j=0;j<h;j++)for(let k=0;k<w;k++){const i=j*w+k,wet=water[(j+j0)*nx+k+k0]>.5;sdf[i]=clamp(wet?toDry[i]-half:half-toWet[i],-SHORE_RANGE,SHORE_RANGE);out[i]=toHalf(sdf[i]);}
 // The drawn shoreline uses a blurred copy: the field follows the grid cells and its zero line
 // would show their steps. Lake contact and the lake beds keep the exact field below.
 let soft=Float32Array.from(sdf);
 for(let pass=0;pass<3;pass++){const next=new Float32Array(w*h);
  for(let j=0;j<h;j++)for(let k=0;k<w;k++){let sum=0,n=0;for(let dj=-1;dj<=1;dj++)for(let dk=-1;dk<=1;dk++){const kk=k+dk,jj=j+dj;if(kk<0||jj<0||kk>=w||jj>=h)continue;sum+=soft[jj*w+kk];n++;}next[j*w+k]=sum/n;}
  soft=next;}
 for(let i=0;i<w*h;i++)out[i]=toHalf(soft[i]);
 const texture=new THREE.DataTexture(out,w,h,THREE.RedFormat,THREE.HalfFloatType);
 texture.magFilter=texture.minFilter=THREE.LinearFilter;texture.wrapS=texture.wrapT=THREE.ClampToEdgeWrapping;texture.generateMipmaps=false;texture.needsUpdate=true;
 const bx=x0+k0*sx,by=y0+j0*sy;
 return {texture,bounds:new THREE.Vector4(bx,by,w*sx,h*sy),
  // Same bilinear lookup as the shader (texel centres); far from every lake it is -SHORE_RANGE.
  distance(x,y){
   const fx=(x-bx)/sx-.5,fy=(y-by)/sy-.5;if(fx<0||fy<0||fx>w-1||fy>h-1)return -SHORE_RANGE;
   const i=Math.min(w-2,Math.floor(fx)),j=Math.min(h-2,Math.floor(fy)),u=fx-i,v=fy-j,a=j*w+i;
   return (sdf[a]*(1-u)+sdf[a+1]*u)*(1-v)+(sdf[a+w]*(1-u)+sdf[a+w+1]*u)*v;
  },
  body(x,y){const k=Math.floor((x-bx)/sx),j=Math.floor((y-by)/sy);return k<0||j<0||k>=w||j>=h?null:bodies[nearest[j*w+k]]??null;}};
}

// The LiDAR sees the water surface, not the bed: dig a basin under every lake,
// shallow at the bank and down to LAKE_DEPTH, on any height grid shaped like
// data.terrain (the physics ground and the visible terrain mesh).
const LAKE_DEPTH=.85;
export const lakeBedDepth=shore=>Math.min(LAKE_DEPTH,.2+.1*shore);
function digLakeBeds(t,heights,shore){
 const {x,y,z,w}=shore.bounds,i0=Math.max(0,Math.floor((x-t.x0)/t.step)),i1=Math.min(t.nx-1,Math.ceil((x+z-t.x0)/t.step));
 const j0=Math.max(0,Math.floor((y-t.y0)/t.step)),j1=Math.min(t.ny-1,Math.ceil((y+w-t.y0)/t.step));let dug=0;
 for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
  const px=t.x0+i*t.step,py=t.y0+j*t.step,s=shore.distance(px,py);if(s<=-1.5)continue;
  const body=shore.body(px,py),g=j*t.nx+i;if(!body)continue;
  const bed=body.level-lakeBedDepth(s);if(heights[g]>bed){heights[g]=bed;dug++;}
 }
 return dug;
}

// --- Realistic lakes (opt-in setting) -----------------------------------------

const lakeVertex=['#include <common>','#include <common>\nvarying vec3 vLakeWorld;'+waveVertexCommon,'#include <begin_vertex>','#include <begin_vertex>'+waveVertex+'\nvLakeWorld=(modelMatrix*vec4(transformed,1.0)).xyz;'];
const lakeCommon=`#include <common>
uniform float landTime,planarWeight;uniform vec2 windDir,lakeLens;uniform vec3 lakeBed;uniform vec4 shoreBounds;uniform mat4 reflectionMatrix;uniform sampler2D shoreMap,reflectionMap;
varying vec3 vLakeWorld;${waveFragmentCommon}${waveWhitewater}
float lakeHash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float lakeNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(lakeHash(i),lakeHash(i+vec2(1,0)),f.x),mix(lakeHash(i+vec2(0,1)),lakeHash(i+vec2(1,1)),f.x),f.y);}
// Value noise with its analytic gradient (x: value, yz: d/dp).
vec3 lakeNoiseD(vec2 p){
 vec2 i=floor(p),f=fract(p),u=f*f*(3.0-2.0*f),du=6.0*f*(1.0-f);
 float a=lakeHash(i),b=lakeHash(i+vec2(1,0)),c=lakeHash(i+vec2(0,1)),d=lakeHash(i+vec2(1,1)),e=a-b-c+d;
 return vec3(a+(b-a)*u.x+(c-a)*u.y+e*u.x*u.y,du*(vec2(b-a,c-a)+e*u.yx));
}
// Wind chop: a few long swells plus rotated octaves of noise, each drifting
// downwind at the speed of water waves of its size (c=sqrt(g/k)). Returns the
// surface slope; detail smaller than a pixel fades out and becomes roughness.
vec2 lakeSlope(vec2 p,float footprint,float strength,out float lost){
 vec2 g=vec2(0.0);lost=0.0;float wind=atan(windDir.y,windDir.x),wavelength=5.3;
 for(int i=0;i<4;i++){
  float fi=float(i),angle=wind+sin(fi*2.39+.7)*.8,k=6.2831853/wavelength,steep=.018*strength;
  vec2 d=vec2(cos(angle),sin(angle));
  float fade=1.0-smoothstep(wavelength*.15,wavelength*.5,footprint);
  g+=d*steep*fade*cos(dot(d,p)*k-sqrt(9.81*k)*landTime+fi*2.1);
  lost+=steep*steep*.5*(1.0-fade);wavelength*=.63;
 }
 float size=1.7;
 for(int i=0;i<LAKE_OCTAVES;i++){
  float fi=float(i),angle=wind+(mod(fi,2.0)-.5)*.7,turn=fi*1.1+.4,speed=sqrt(9.81*size/6.2831853);
  mat2 r=mat2(cos(turn),sin(turn),-sin(turn),cos(turn));
  vec2 drift=vec2(cos(angle),sin(angle))*speed*landTime;
  vec3 n=lakeNoiseD(r*(p-drift)/size+fi*17.3);
  float steep=.075*strength,fade=1.0-smoothstep(size*.2,size*.7,footprint);
  g+=(n.yz*r)*steep*fade;
  lost+=steep*steep*.25*(1.0-fade);size*=.52;
 }
 return g;
}`;
const lakeSurface=`
vec2 lakeP=vLakeWorld.xz;${waveClip('lakeP')}
// Shoreline from the distance field, roughened so it does not follow the grid.
float lakeShore=texture2D(shoreMap,vec2((lakeP.x-shoreBounds.x)/shoreBounds.z,(-lakeP.y-shoreBounds.y)/shoreBounds.w)).r;
lakeShore+=(lakeNoise(lakeP*.19)-.5)*2.2+(lakeNoise(lakeP*.83)-.5)*.6;
if(lakeShore<-1.2)discard;
// Pixel size on the water, leaning to its long axis: at low angles the ripples
// stay as streaks across the view instead of fading to a flat sheet.
float lakeFootA=length(dFdx(lakeP)),lakeFootB=length(dFdy(lakeP));
float lakeFootprint=pow(min(lakeFootA,lakeFootB),.4)*pow(max(lakeFootA,lakeFootB),.6);
// Gusts sweep the lake: rippled streaks drawn out downwind beside glassy water.
// Water near the banks is sheltered.
vec2 lakeAlong=vec2(dot(lakeP,windDir),dot(lakeP,vec2(-windDir.y,windDir.x)))*vec2(.009,.026)-vec2(landTime*.05,0.0);
lakeAlong+=vec2(lakeNoise(lakeAlong*1.9+5.2),lakeNoise(lakeAlong*1.9-3.7))*.8;
float lakeWind=mix(.22,1.0,smoothstep(.3,.8,lakeNoise(lakeAlong)*.6+lakeNoise(lakeAlong*2.3+9.1)*.4))*mix(.35,1.0,smoothstep(0.0,14.0,lakeShore));
float lakeLost;vec2 lakeGrad=lakeSlope(lakeP,lakeFootprint,lakeWind,lakeLost);
// Around the car: the slope of the waves it pushes and the whitewater it churns.
float lakeFoam=0.0;
#ifdef LAKE_WAVES
lakeGrad+=vWaveSlope;lakeFoam=waveWhite(lakeP,vWave.x)*smoothstep(-1.0,.5,lakeShore);
#endif
vec3 lakeNormal=normalize(vec3(-lakeGrad.x,1.0,-lakeGrad.y));
// Murky urban water over the dug basin (0.2 m at the bank, 0.85 m out in the lake):
// the bed shows only in the first metres, anything sunk in it fades within a few spans.
vec3 lakeView=normalize(cameraPosition-vLakeWorld);
float lakeCosT=sqrt(1.0-(1.0-lakeView.y*lakeView.y)/1.777),lakeDepth=clamp(.2+.1*lakeShore,.02,.85);
float lakeCover=smoothstep(-1.2,1.6,lakeShore),lakeOpacity=lakeCover*(1.0-exp(-lakeDepth*3.0/max(lakeCosT,.15)));
diffuseColor.rgb=mix(lakeBed,diffuse,smoothstep(.2,.9,lakeOpacity));
#ifdef LAKE_WAVES
// Mud the tyres stir off the bed clouds the water behind the car.
diffuseColor.rgb=mix(diffuseColor.rgb,${WAVE_MUD},vWave.y*.75);lakeOpacity=max(lakeOpacity,vWave.y*.85*lakeCover);
#endif
// Churned water behind the car: white, rough and opaque.
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.5,.55,.52),lakeFoam*.85);lakeOpacity=max(lakeOpacity,lakeFoam*.9*lakeCover);
`;
const lakeReflection=`#include <lights_fragment_maps>
#if defined( RE_IndirectSpecular )
{
 // Planar mirror of the scene. Ripples bend the reflected ray; the image shifts by that
 // angle on screen, which smears reflections downward at low angles as on a real lake.
 // The sky probe fills in where the mirror has no data.
 vec4 lakeClip=reflectionMatrix*vec4(vLakeWorld,1.0);
 vec3 lakeEye=normalize(vViewPosition),lakeFlat=normalize((viewMatrix*vec4(0.0,1.0,0.0,0.0)).xyz);
 vec3 lakeRay=reflect(-lakeEye,normal),lakeMirrorRay=reflect(-lakeEye,lakeFlat);
 vec2 lakeUv=lakeClip.xy/lakeClip.w+vec2(lakeRay.x-lakeMirrorRay.x,lakeMirrorRay.y-lakeRay.y)*lakeLens*.5;
 vec2 lakeEdge=smoothstep(vec2(0.0),vec2(.04),lakeUv)*smoothstep(vec2(0.0),vec2(.04),1.0-lakeUv);
 float lakeMix=planarWeight*lakeEdge.x*lakeEdge.y*step(0.0,lakeClip.w);
 #ifdef LAKE_WAVES
 // Steep faces of the car's waves would pick random spots off the mirror: they take the sky probe.
 lakeMix*=1.0-smoothstep(.12,.35,length(vWaveSlope));
 #endif
 if(lakeMix>0.0)radiance=mix(radiance,texture2D(reflectionMap,lakeUv).rgb,lakeMix);
}
#endif`;
// Premultiplied output: the water colour fades over the bank, the reflection stays.
const lakeOutput=`gl_FragColor=vec4(totalDiffuse*lakeOpacity+(totalSpecular+totalEmissiveRadiance)*lakeCover,lakeOpacity);`;
const lakeFog=THREE.ShaderChunk.fog_fragment.replace('gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );','gl_FragColor.rgb=gl_FragColor.rgb*(1.0-fogFactor)+fogColor*fogFactor*gl_FragColor.a;');

function lakeMaterial(uniforms,mobile,patch=false){
 const material=new THREE.MeshPhysicalMaterial({name:patch?'Agua_lago_realista_ondas':'Agua_lago_realista',color:new THREE.Color(.018,.034,.026),roughness:.03,metalness:0,ior:1.333,transparent:true,depthWrite:true,
  blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneMinusSrcAlphaFactor,blendSrcAlpha:THREE.OneFactor,blendDstAlpha:THREE.OneMinusSrcAlphaFactor});
 const planarWeight={value:0};
 material.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,uniforms,{planarWeight});
  shader.vertexShader=shader.vertexShader.replace(lakeVertex[0],lakeVertex[1]).replace(lakeVertex[2],lakeVertex[3]);
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',lakeCommon).replace('#include <color_fragment>',lakeSurface)
   .replace('#include <roughnessmap_fragment>','float roughnessFactor=sqrt(sqrt(pow(roughness,4.0)+2.0*lakeLost))+lakeFoam*.45;')
   .replace('#include <normal_fragment_maps>','normal=normalize((viewMatrix*vec4(lakeNormal,0.0)).xyz);')
   .replace('#include <lights_fragment_maps>',lakeReflection).replace('#include <opaque_fragment>',lakeOutput).replace('#include <fog_fragment>',lakeFog);
 };
 material.defines={LAKE_OCTAVES:mobile?4:6,...(patch?{LAKE_WAVES:''}:{})};
 material.customProgramCacheKey=()=>'lake-realistic-v3'+(mobile?'-mobile':'')+(patch?'-waves':'');
 material.userData.planarWeight=planarWeight;
 // (the sky it mirrors past the planar picture at its full colour: sky.js SKY_REFLECTION)
 return skyMirror(material);
}

// One flat surface per body over its bounding box; the shore field cuts the outline.
// A single planar reflection per frame, at the level of the nearest visible body.
// Around the car a denser patch, lifted by the waves, takes over from the flat surface.
function realisticLakes(field,bodies,shore,waves,{mobile=false}={}){
 const root=new THREE.Group();root.name='Lagos_realistas';
 const target=new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,depthBuffer:true});
 target.texture.name='Reflexo_lagos';
 const reflectionMatrix=new THREE.Matrix4(),lens=new THREE.Vector2(1,1),uniforms={...waves.uniforms,landTime:shared.time,windDir:{value:new THREE.Vector2(.82,.57)},lakeLens:{value:lens},lakeBed:{value:new THREE.Color(.05,.045,.028)},
  shoreBounds:{value:shore.bounds},shoreMap:{value:shore.texture},reflectionMap:{value:target.texture},reflectionMatrix:{value:reflectionMatrix}};
 const {nx,x0,y0,sx,sy}=field,margin=4,lakes=[];
 for(const body of bodies){
  let k0=nx,k1=0,j0=Infinity,j1=0;
  for(const c of body.cells){const k=c%nx,j=(c-k)/nx;k0=Math.min(k0,k);k1=Math.max(k1,k);j0=Math.min(j0,j);j1=Math.max(j1,j);}
  const xa=x0+k0*sx-margin,xb=x0+(k1+1)*sx+margin,ya=y0+j0*sy-margin,yb=y0+(j1+1)*sy+margin;
  const geometry=new THREE.PlaneGeometry(xb-xa,yb-ya).rotateX(-Math.PI/2).translate((xa+xb)/2,body.level,-(ya+yb)/2);
  const material=lakeMaterial(uniforms,mobile),mesh=new THREE.Mesh(geometry,material);
  mesh.name='Lago_realista';mesh.receiveShadow=true;mesh.renderOrder=1;root.add(mesh);
  geometry.computeBoundingBox();lakes.push({mesh,level:body.level,box:geometry.boundingBox,weight:material.userData.planarWeight});
 }
 const patchMaterial=lakeMaterial(uniforms,mobile,true),patch=new THREE.Mesh(waves.patchGeometry(),patchMaterial),patchWeight=patchMaterial.userData.planarWeight;
 patch.name='Lago_realista_ondas';patch.receiveShadow=true;patch.renderOrder=1;patch.visible=false;patch.userData.live=true;root.add(patch);
 const virtual=new THREE.PerspectiveCamera(),frustum=new THREE.Frustum(),matrix=new THREE.Matrix4(),size=new THREE.Vector2();
 const eye=new THREE.Vector3(),look=new THREE.Vector3(),normal=new THREE.Vector3(0,1,0),plane=new THREE.Plane(),clip=new THREE.Vector4(),q=new THREE.Vector4(),point=new THREE.Vector3();
 const scale=mobile?.35:.5,state={frame:0,rendered:-1,reflections:0,level:null};
 function reflect(renderer,scene,camera){
  // Rear-view mirror and other off-screen passes use the sky probe only; the film look's
  // main view (cinematic.js marks it isMainView) counts as the screen.
  const current=renderer.getRenderTarget();
  if(current&&!current.isMainView){for(const lake of lakes)lake.weight.value=0;patchWeight.value=0;state.rendered=-1;return;}
  if(state.rendered===state.frame)return;state.rendered=state.frame;state.level=null;
  for(const lake of lakes)lake.weight.value=0;patchWeight.value=0;
  matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);frustum.setFromProjectionMatrix(matrix);
  eye.setFromMatrixPosition(camera.matrixWorld);
  let best=null,bestDistance=1600;
  for(const lake of lakes){if(eye.y<=lake.level+.05||!frustum.intersectsBox(lake.box))continue;const d=lake.box.distanceToPoint(eye);if(d<bestDistance){best=lake;bestDistance=d;}}
  if(!best)return;
  const level=best.level;state.level=level;
  // Mirror the camera through the water plane (same maths as three's Reflector).
  look.set(0,0,-1).applyQuaternion(camera.getWorldQuaternion(virtual.quaternion)).add(eye);
  virtual.position.set(eye.x,2*level-eye.y,eye.z);
  virtual.up.set(0,1,0).applyQuaternion(camera.getWorldQuaternion(virtual.quaternion));virtual.up.y*=-1;
  virtual.lookAt(look.x,2*level-look.y,look.z);virtual.near=camera.near;virtual.far=camera.far;virtual.layers.mask=camera.layers.mask;
  virtual.updateMatrixWorld();virtual.projectionMatrix.copy(camera.projectionMatrix);virtual.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
  lens.set(camera.projectionMatrix.elements[0],camera.projectionMatrix.elements[5]);
  reflectionMatrix.set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1).multiply(virtual.projectionMatrix).multiply(virtual.matrixWorldInverse);
  // Oblique near plane at the water surface keeps the lake bed out of the mirror.
  plane.setFromNormalAndCoplanarPoint(normal,point.set(0,level,0)).applyMatrix4(virtual.matrixWorldInverse);
  clip.set(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant);
  const p=virtual.projectionMatrix.elements;
  q.set((Math.sign(clip.x)+p[8])/p[0],(Math.sign(clip.y)+p[9])/p[5],-1,(1+p[10])/p[14]);
  clip.multiplyScalar(2/clip.dot(q));p[2]=clip.x;p[6]=clip.y;p[10]=clip.z+1;p[14]=clip.w;
  if(current)size.set(current.width,current.height);else renderer.getDrawingBufferSize(size);
  const w=Math.max(64,Math.round(size.x*scale)),h=Math.max(64,Math.round(size.y*scale));
  if(target.width!==w||target.height!==h)target.setSize(w,h);
  const shadows=renderer.shadowMap.autoUpdate;renderer.shadowMap.autoUpdate=false;root.visible=false;
  renderer.setRenderTarget(target);renderer.state.buffers.depth.setMask(true);if(!renderer.autoClear)renderer.clear();
  renderer.render(scene,virtual);
  renderer.setRenderTarget(current);renderer.shadowMap.autoUpdate=shadows;root.visible=true;
  state.reflections++;
  for(const lake of lakes)lake.weight.value=1-smooth(.3,1.2,Math.abs(lake.level-level));
  patchWeight.value=1-smooth(.3,1.2,Math.abs(waves.level-level));
 }
 for(const lake of lakes)lake.mesh.onBeforeRender=reflect;
 patch.onBeforeRender=reflect;
 return {root,target,patch,
  update(){state.frame++;},
  info:()=>({bodies:lakes.length,reflections:state.reflections,level:state.level,size:[target.width,target.height]}),
  dispose(){target.dispose();patch.geometry.dispose();patchMaterial.dispose();for(const lake of lakes){lake.mesh.geometry.dispose();lake.mesh.material.dispose();}}};
}

// Shoreline of the current circuit's lakes, for the terrain's wet banks (set by createLandscape).
const terrainShore={shoreMap:{value:null},shoreBounds:{value:new THREE.Vector4(0,0,1,1)},shoreOn:{value:0}};
// cover: land-cover texture (R woods, G paved/built, B bare soil) of circuits built from
// open data; it replaces reading those classes from the colours of an aerial photograph.
// steep: the ground has steep slopes (a plateau's talus and gorges, Chapada dos Sonhos): there the photograph, draped
// from above, smears into streaks; it is read from a coarser mip (LAND_STEEP). The other circuits build without it.
// city (Floripa, city-map.js): the map of a real city's ground (streets, sidewalks, squares, cycleways, lawns, car parks)
// drawn over the land with crisp edges at any distance (LAND_CITY).
export function terrainMaterial(textures,field,{ortho=null,cover=null,mobile=false,steep=false,city=null}={}){
 // Pushed back in depth: far away, roads and kerbs a few centimetres above it still win.
 const material=new THREE.MeshStandardMaterial({name:'Terreno_paisagem_v2',map:ortho,roughness:.95,metalness:0,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:2});
 const profile=groundProfile(field.data),tone=groundToneUniforms(profile,photoMean(ortho)),asphalt=asphaltTone(field.data);
 material.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,terrainShore,tone,{coverMap:{value:cover},groundMap:{value:textures.ground},groundSlope:{value:textures.slope},groundNoiseMap:{value:groundNoiseTexture()},concreteMap:{value:textures.concrete},
   trackField:{value:field.texture},fieldBounds:{value:new THREE.Vector4(field.x0,field.y0,field.width,field.height)},edgeAsphalt:{value:new THREE.Vector3(...asphalt.color)},edgeDust:{value:new THREE.Vector3(...asphalt.dust)},
   cityAsphalt:{value:city?.asphalt??null},cityMap:{value:city?.texture??null},cityStack:{value:city?.stack??new THREE.Vector2(.5,.5)},cityBounds:{value:city?.bounds??new THREE.Vector4(0,0,1,1)},cityRange:{value:city?.range??4}});
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vLandWorld;').replace('#include <begin_vertex>','#include <begin_vertex>\nvLandWorld=(modelMatrix*vec4(transformed,1.0)).xyz;');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
uniform sampler2DArray groundMap;uniform sampler2D concreteMap,trackField,shoreMap,coverMap;uniform vec4 fieldBounds,shoreBounds;uniform vec3 edgeAsphalt,edgeDust;uniform float shoreOn;varying vec3 vLandWorld;
#ifndef LAND_SIMPLE
uniform sampler2DArray groundSlope;
#endif
#ifdef LAND_CITY
// One texture for the city (the ground's shader is near the device's limit of texture units, more so at night): both maps
// in it, one above the other (city-map.js stack), and the race's own asphalt (track-surface.js, packed).
uniform sampler2D cityMap,cityAsphalt;uniform vec2 cityStack;uniform vec4 cityBounds;uniform float cityRange;
// Coverage of the inside of a signed distance (metres), its edge smoothed over a pixel.
float cityInside(float d){float aa=max(fwidth(d)*.7,.012);return 1.0-smoothstep(-aa,aa,d);}
// Distance to the edge of the nearest cell of a hexagonal grid of blocks size metres across (0 at the joint).
float cityHex(vec2 p,float size){p/=size;const vec2 r=vec2(1.0,1.7320508);vec2 h=r*.5;vec2 a=mod(p,r)-h,b=mod(p-h,r)-h;vec2 g=dot(a,a)<dot(b,b)?a:b;g=abs(g);return (.5-max(dot(g,normalize(r)),g.x))*size;}
#endif
${GROUND_NOISE_GLSL}${TILE_VARIANT_GLSL}${GROUND_TONE_GLSL}
float landHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float landNoise(vec2 p){return groundNoise(p);}
// One reading of a layer of the ground (0 earth, 1 dry grass, 2 green grass), turned: its colour over the layer's mean,
// and its height (about .5).
vec4 landTap(vec2 uv,vec2 dx,vec2 dy,vec4 turn,float layer){mat2 r=mat2(turn.x,turn.y,-turn.y,turn.x);vec4 t=textureGrad(groundMap,vec3(r*uv+turn.zw,layer),r*dx,r*dy);return vec4(t.rgb*${(1/GROUND_MEAN).toFixed(4)},t.a);}
`).replace('#include <map_fragment>',`
vec2 w=vLandWorld.xz;
vec4 field=texture2D(trackField,vec2((w.x-fieldBounds.x)/fieldBounds.z,(-w.y-fieldBounds.y)/fieldBounds.w));
float edgeDist=field.r,lateral=field.g,waterBed=field.b,viewDist=length(vLandWorld-cameraPosition);
// Patches of 50, 9, 1.2 m and a hand's breadth, four unrelated fields each.
vec4 broad=${LAND_BROAD},mid=${LAND_MID},near=${LAND_NEAR};
#ifdef LAND_SIMPLE
vec4 fine4=near.gbar;
#else
vec4 fine4=${LAND_FINE};
#endif
// What is worked out only where it shows (an if) reads its textures with explicit gradients (textureGrad, textureLod):
// a lookup that takes its own inside a branch makes Direct3D's compiler run both sides.
// Inside the city's map (LAND_CITY) the ground is the city's.
#ifdef LAND_CITY
vec2 cw=vec2(w.x,-w.y),cuv=(cw-cityBounds.xy)/cityBounds.zw;
float inCity=step(0.0,cuv.x)*step(cuv.x,1.0)*step(0.0,cuv.y)*step(cuv.y,1.0);
vec2 cuvA=vec2(cuv.x,cityStack.y+clamp(cuv.y,0.0,1.0)*cityStack.x),cuvB=vec2(cuv.x,clamp(cuv.y,0.0,1.0)*cityStack.x);
vec3 da=(texture2D(cityMap,cuvA).rgb*2.0-1.0)*cityRange,db=(texture2D(cityMap,cuvB).rgb*2.0-1.0)*cityRange;
float roadM=cityInside(da.r),walkM=cityInside(da.g),plazaM=cityInside(da.b),cycleM=cityInside(db.r),greenM=cityInside(db.g),parkM=cityInside(db.b);
#else
const float inCity=0.0;
#endif
// The ground's own slope, smooth across the grid's facets.
vec3 landN=inverseTransformDirection(normalize(vNormal),viewMatrix);float landSteep=smoothstep(.15,.32,1.0-abs(landN.y));
#ifdef USE_MAP
 #ifdef LAND_SIMPLE
 vec3 ortho=texture2D(map,vMapUv,1.6).rgb,cs=sqrt(max(ortho,vec3(0.0)));
 #else
 vec3 ortho=texture2D(map,vMapUv,1.0).rgb,cs=pow(max(texture2D(map,vMapUv,2.2).rgb,vec3(0.0)),vec3(1.0/2.2));
 #endif
 #ifdef LAND_STEEP
 // Draped from above over a cliff's foot the photograph smears into streaks: a coarser mip of it.
 ortho=mix(ortho,texture2D(map,vMapUv,4.5).rgb,landSteep);
 #endif
 float lum=dot(cs,vec3(.299,.587,.114)),mx=max(cs.r,max(cs.g,cs.b)),sat=(mx-min(cs.r,min(cs.g,cs.b)))/max(mx,.001);
 float treeM=smoothstep(0.0,.05,cs.g-cs.b)*smoothstep(-.06,-.01,cs.g-cs.r)*(1.0-smoothstep(.3,.42,lum));
 float roofM=smoothstep(.07,.14,cs.r-cs.g)*smoothstep(.03,.1,cs.g-cs.b)*smoothstep(.3,.45,cs.r);
 float pavedM=(1.0-smoothstep(.1,.2,sat))*smoothstep(.35,.5,lum);
 // Painted run-off: the photo's blue-green as markRunoffPaint kept it, between the track and the barrier
 // (behind it and far out it is shade or grass). Its cells are 1.6 m, so near the camera the paint
 // ends at a crisp, gently wavy edge; read from the photo it faded into the grass like a smudge.
 float paintM=fract(field.a)*2.0,paintAa=max(fwidth(paintM),.015);
 if(paintM>.001){
  float paintEdge=paintM+(landNoise(w*.9+4.2)-.5)*.1+(landNoise(w*3.7+1.1)-.5)*.04;
  paintM=mix(paintM,smoothstep(.5-paintAa,.5+paintAa,paintEdge),1.0-smoothstep(120.0,260.0,viewDist));
 }
#else
 // Cerrado without photography: broad dry and green patches.
 float lum=.45,treeM=0.0,roofM=0.0,pavedM=0.0,paintM=0.0;
 vec3 ortho=landChain(.9+.8*broad.b)*(.85+.3*broad.a),cs=sqrt(ortho);
#endif
float bareM=0.0;
#ifdef USE_COVER
 vec4 landCover=texture2D(coverMap,vMapUv);
 treeM=landCover.r;roofM=0.0;pavedM=landCover.g;paintM=0.0;bareM=landCover.b;
 #ifndef LAND_STREET
 // Its cells are 10 m wide and count the track itself as built-up: beside the asphalt that is verge, not paving.
 pavedM*=smoothstep(5.0,16.0,edgeDist);
 #endif
#endif
treeM*=1.0-waterBed;
float photoL=dot(ortho,vec3(.2126,.7152,.0722)),groomed=landGroomed(edgeDist);
// No one paves a bank: grey there is the photograph's own shade. (Its edge wide and ragged, or the grid's facets show in it.)
float beside=1.0-smoothstep(6.0,14.0,edgeDist),ragged=landRagged(near,fine4,mid),level=1.0-smoothstep(.02,.12,1.0-abs(landN.y)+(mid.a-.5)*.07+(near.b-.5)*.03);
// Paving read from the photograph (a metre a pixel): beside the track the run-offs, their edge broken, the grass creeping
// over it, and so are the yards, car parks and old roads out on the land, flat and surely grey; whatever else is greyish
// out there is trodden earth and dry grass (t below): as crisp as the paving, those were pale slabs cut out of the hills.
float paveSeen=pavedM;pavedM*=level;roofM*=level;beside=max(beside,smoothstep(.75,.95,pavedM)*(1.0-smoothstep(.003,.014,1.0-abs(landN.y))));
pavedM=mix(smoothstep(.6,1.1,pavedM+(ragged-.5)*.7)*.4,mix(pavedM,smoothstep(.42,.78,pavedM+(ragged-.5)*.7),1.0-smoothstep(60.0,200.0,viewDist)),beside);
// How lush the ground is here and the wear beside the road (GROUND_TONE_GLSL), then steep banks, bare in runs down the
// slope; the woods' shade; the bare earth seen from orbit.
float t=landLush(w,edgeDist,cs,broad,mid)-paveSeen*mix(1.55,.9,beside);
float runs=0.0;if(landSteep>0.0)runs=landNoise(vec2((w.x+w.y)*.55+broad.a*6.0,vLandWorld.y*.16));
t+=(near.b-.5)*.5-landWear(edgeDist,ragged,mid,near)-landSteep*(.3+1.25*smoothstep(.42,.72,runs*.7+near.a*.3));
t=mix(t,.45+.5*near.g,treeM*.8);t=mix(t,broad.b*.7,bareM*(1.0-groomed*.8));
#ifdef LAND_CITY
// A city's lawns are kept; its empty lots grow weeds over packed earth.
float weeds=smoothstep(.55,.8,landNoise(cw*.09+1.3)*.7+landNoise(cw*.5)*.3);
t=mix(t,mix(.25+weeds*1.3,1.72+(near.b-.5)*.4+(mid.r-.5)*.4,greenM),inCity);
#endif
t=clamp(t,.01,1.99);
// The two layers round it, each read at two turns that cross-fade over a noise (one on the light builds, its cells a
// few metres wide, their edges wavy), so the ${GROUND_TILE} m tile never lines up. On a steep face they are laid from
// the side, as a wall would be, instead of stretched down it.
float layerA=floor(t),layerB=layerA+1.0,layerF=t-layerA;
vec2 side=abs(landN.x)>abs(landN.z)?vLandWorld.zy:vLandWorld.xy;bool steepM=landSteep>.15+.7*near.g;
vec2 topUv=w/${GROUND_TILE.toFixed(2)},sideUv=side/${GROUND_TILE.toFixed(2)},topX=dFdx(topUv),topY=dFdy(topUv),sideX=dFdx(sideUv),sideY=dFdy(sideUv);
vec2 uv=steepM?sideUv:topUv,uvX=steepM?sideX:topX,uvY=steepM?sideY:topY;
#ifdef LAND_SIMPLE
// The light builds filter a stretched footprint with two samples at most (its short side widened), not eight.
float spanX=length(uvX),spanY=length(uvY);uvX*=max(1.0,spanY*.5/max(spanX,1e-7));uvY*=max(1.0,spanX*.5/max(spanY,1e-7));
#endif
float turnK=fract(mid.b*2.7+near.r*.35)*8.0,turnI=floor(turnK),turnF=fract(turnK);
// The photographs' own detail is gone some way off (their last few mip levels): there they are not read at all.
vec2 texelX=uvX*1024.0,texelY=uvY*1024.0;float landLod=log2(max(sqrt(length(texelX)*length(texelY)),1e-3));
vec4 tapA=vec4(1.0,1.0,1.0,.5),tapB=tapA,turnOne=tileVariant(turnI);
#ifndef LAND_SIMPLE
vec4 turnTwo=tileVariant(mod(turnI+1.0,8.0));
#endif
if(landLod<6.5){
#ifdef LAND_SIMPLE
tapA=landTap(uv,uvX,uvY,turnOne,layerA);tapB=landTap(uv,uvX,uvY,turnOne,layerB);
#else
float turnB=smoothstep(.25,.75,turnF),turnW=1.0-turnB,turnN=1.0/sqrt(turnB*turnB+turnW*turnW);
tapA=((landTap(uv,uvX,uvY,turnOne,layerA)-1.0)*turnW+(landTap(uv,uvX,uvY,turnTwo,layerA)-1.0)*turnB)*turnN+1.0;
tapB=((landTap(uv,uvX,uvY,turnOne,layerB)-1.0)*turnW+(landTap(uv,uvX,uvY,turnTwo,layerB)-1.0)*turnB)*turnN+1.0;
#endif
}
// Where they meet the taller stands over the lower: blades over the earth, stones through the grass.
float layerM=smoothstep(.08,.92,layerF*1.3-.15+(tapB.a-tapA.a)*.7);
vec3 toneA=layerA<.5?landSoil:landDry,toneB=layerA<.5?landDry:landGreen;
vec3 land=mix(toneA*max(tapA.rgb,vec3(0.0)),toneB*max(tapB.rgb,vec3(0.0)),layerM);
// Past some fifteen metres the photographs go flat: the same ground read seven times larger takes over, as clumps, and
// fades in turn before it could shimmer. From a smaller mip than its size asks for, the smaller the nearer: whole, its
// blades would be straws a metre long. (One level read, no gradients: cheaper than the sharp read it was.)
float clumpM=smoothstep(1.0,3.0,landLod)*(1.0-.7*smoothstep(5.5,8.0,landLod));
if(clumpM>.004){
 vec4 turn=tileVariant(2.0);vec2 at=mat2(turn.x,turn.y,-turn.y,turn.x)*(uv*.137+.4)+turn.zw;
 float clump=dot(textureLod(groundMap,vec3(at,floor(t+.5)),max(landLod-2.87,4.3-2.2*smoothstep(3.0,5.0,landLod))).rgb,vec3(${(1/GROUND_MEAN/3).toFixed(4)}));
 land*=max(1.0+(clump-1.0)*1.2*clumpM,.3);
}
land*=1.0+(near.a-.5)*.22+(fine4.b-.5)*.12*(1.0-clumpM);
// The place's light and dark (GROUND_TONE_GLSL landTone without its colour), the mower's stripes, faint, along the track,
// the woods' shade.
vec3 patches=vec3((.86+.28*broad.g)*(.92+.16*mid.g)*mix(1.0,clamp(photoL/landTune.w,.5,1.6),landTune.z*(1.0-.6*groomed)));
float mowLine=lateral+(broad.b-.5)*5.0;
land*=patches*(1.0+sin(mowLine*1.0472)*.045*groomed*(.4+.9*mid.a)*(1.0-inCity)*smoothstep(1.1,1.6,t));
land*=1.0-treeM*.5;
#ifdef LAND_CITY
float needConcrete=1.0;
#else
float needConcrete=max(pavedM,max(paintM,roofM));
#endif
// The concrete photograph lends its grain only (its own colour is a warm gravel).
float grain=1.0;
if(needConcrete>.001){vec2 cuv1=w/3.9,cx=dFdx(w)/3.9,cy=dFdy(w)/3.9;grain=dot(textureGrad(concreteMap,cuv1,cx,cy).rgb,vec3(1.33,4.473,.4516));
 #ifndef LAND_SIMPLE
 mat2 cr=mat2(.8,-.6,.6,.8);grain=mix(grain,dot(textureGrad(concreteMap,cr*w/7.1+.5,cr*cx*.55,cr*cy*.55).rgb,vec3(1.33,4.473,.4516)),.4);
 #endif
}
vec3 ground=vec3(0.0);float runoffRubber=0.0,crumbM=0.0;
if(inCity<.5){
ground=land;
// Paved ground: beside the track the run-offs' old asphalt, beyond it whatever the photograph shows, greyed.
vec3 runoffAsphalt=edgeAsphalt*mix(1.0,grain,.55)*(.86+.3*mid.g)*(.92+.16*near.b);
// (No pale floor is whiter than old concrete in the sun: read as it is, an over-exposed roof or yard glared like snow.)
vec3 paved=mix(mix(vec3(photoL),ortho,.45)*(1.3/(1.0+3.4*photoL))*mix(1.0,grain,.6),runoffAsphalt,groomed);
ground=mix(ground,paved,pavedM*(1.0-paintM));
// Painted run-off (the aerial photo's blue-green): paint long faded to a dull grey-olive, worn back to
// the asphalt in patches, with dark tyre streaks along the track where the cars went wide.
// Only where there is paint: most of the ground has none.
if(paintM>.001){
 vec3 runoff=mix(vec3(.078,.083,.066),vec3(.066,.066,.064),smoothstep(.45,.75,landNoise(w*.31+1.7)*.65+landNoise(w*1.7)*.35));
 // The aggregate shows through the paint (the concrete lookup's grain, about a third of its contrast).
 runoff*=mix(.9,1.08,landNoise(w*.06+4.4))*mix(.94,1.05,landNoise(w*.9+2.2))*mix(1.0,clamp(grain,.5,1.6),.35);
 runoffRubber=smoothstep(.58,.86,landNoise(vec2(lateral*2.3,0.0)+w*.035))*(1.0-smoothstep(1.5,11.0,edgeDist));
 runoff*=1.0-runoffRubber*.42;
 ground=mix(ground,runoff,paintM);
}
ground=mix(ground,vec3(.1,.088,.075)*grain,roofM*(1.0-groomed));
// The asphalt's ragged edge: its crumbs, dust and flung grit reach a few centimetres to half a metre into the verge, so
// the road does not end on a ruled line.
crumbM=(1.0-smoothstep(-.03,.06,edgeDist-(.03+.75*ragged*ragged*ragged)-(tapA.a-.5)*.12))*(1.0-paintM);
ground=mix(ground,mix(edgeAsphalt*.8,edgeDust,.25+.6*near.a)*max(tapA.g*.7+.3,.2),crumbM*.85);
// The photograph reads correctly from afar and hides what repetition is left, its colour drawn toward the land's (an
// orbit's colours run orange or teal by the scene).
ground=mix(ground,mix(ortho*vec3(.92,.95,.88)*min(1.0,1.3/(1.0+3.4*photoL)),landTone(t,60.0,photoL,broad,mid),.55),smoothstep(220.0,1100.0,viewDist)*.75);
}
float cityCover=0.0,cityRough=.9;
#ifdef LAND_CITY
{
 float cn=landNoise(cw*.07),cn2=landNoise(cw*.55+3.1),fine=1.0-smoothstep(18.0,60.0,viewDist);
 grain=mix(1.0,grain,.65);
 // The curb: 15 cm of concrete along the road's edge, the gutter's dark line at its foot. Thinner than a pixel far away
 // it fades into the sidewalk instead of shimmering.
 float curbAa=max(fwidth(da.r),.01),curbSeen=clamp(.15/(curbAa*2.5),0.0,1.0);
 float curbM=(1.0-smoothstep(.15-curbAa,.15+curbAa,da.r))*smoothstep(-curbAa,curbAa,da.r)*curbSeen*(1.0-roadM);
 float gutterM=smoothstep(-.18,-.02,da.r)*roadM*curbSeen,curbW=curbM*max(walkM,max(plazaM,max(greenM,.6)));
 float jointAa=max(fwidth(cw.x),fwidth(cw.y));vec2 cdx=dFdx(cw),cdy=dFdy(cw);
 // How much of each surface shows, from the top one down (the mixes below lay them in the other order): a surface under
 // another one whole, or out of the map, is not worked out (most of the ground is one surface, the edges two).
 float under=inCity,vRoad=roadM*under;under*=1.0-roadM;float vCycle=cycleM*under;under*=1.0-cycleM;float vCurb=curbW*under;under*=1.0-curbW;
 float vWalk=walkM*under;under*=1.0-walkM;float vPlaza=plazaM*under;under*=1.0-plazaM;float vPark=parkM*under;under*=1.0-parkM;under*=1.0-greenM;float vLot=under;
 // The city's asphalt: the race's own packed aggregate (track-surface.js, a 2 m tile), twice at other scales and turns
 // so the tile never lines up, toned a little darker: the side streets look like the street the lap is. (Their patches,
 // cracks and manholes lie along each street: city-streets.js.)
 vec3 asphaltC=vec3(0.0);
 if(vRoad>0.0||vPark>0.0){
  mat2 aTurn=mat2(.8,-.6,.6,.8);vec2 aRot=aTurn*cw;
  float stone=mix(textureGrad(cityAsphalt,cw/2.3,cdx/2.3,cdy/2.3).r,textureGrad(cityAsphalt,aRot/7.1+.37,aTurn*cdx/7.1,aTurn*cdy/7.1).r,.35+.3*mid.a);
  asphaltC=edgeAsphalt*.92*(.25+.75*4.0*stone*stone)*mix(.82,1.12,cn)*mix(.94,1.05,cn2)*mix(.93,1.05,near.g);
  // Dust and grit gather where the wheels do not run: along the gutters.
  asphaltC=mix(asphaltC,vec3(.085,.078,.068)*grain,smoothstep(-.9,-.1,da.r)*.45*smoothstep(.35,.7,near.r));
 }
 vec3 curbC=vec3(.4,.395,.38)*grain*mix(.85,1.06,cn2);
 // Sidewalks: each stretch (40 m cells, roughly a block's frontage) its own paving: concrete slabs, the hexagonal
 // blocks of the island's streets or small Portuguese stones, each a little its own grey. The joints fade out before
 // they can shimmer.
 vec3 walkC=vec3(0.0);
 if(vWalk>0.0){
  float style=landHash(floor(cw/41.0+.37));
  walkC=mix(vec3(.3,.295,.285),vec3(.27,.26,.245),landHash(floor(cw/41.0+.37)+2.7))*grain*mix(.88,1.06,cn);
  if(fine>0.0){
   float joints=0.0;
   if(style<.45){vec2 slab=abs(fract(cw+.5)-.5);joints=(1.0-smoothstep(0.0,max(jointAa*1.2,.012),.5-max(slab.x,slab.y)))*.35;}
   else if(style<.8)joints=(1.0-smoothstep(0.0,max(jointAa*1.2,.008),cityHex(cw,.3)))*.4;
   walkC*=1.0-joints*fine;
   if(style>=.8){float stones=landNoise(cw*14.0)*.6+landNoise(cw*31.0)*.4;walkC=mix(walkC,mix(vec3(.2,.195,.185),vec3(.34,.33,.31),stones),fine*.7);}
  }
  // Grime along the curb and the building line, where the sweepers do not reach.
  walkC*=mix(.8,1.0,smoothstep(0.0,.9,-da.g))*mix(.86,1.0,smoothstep(0.0,.6,da.r));
 }
 // Squares and the seafront promenade: interlocking concrete pavers (40 x 20 cm, running bond), grey with the odd
 // terracotta band and patches of a different batch; the joints fade out with distance.
 vec3 plazaC=vec3(0.0);
 if(vPlaza>0.0){
  vec2 pv=cw/vec2(.4,.2);pv.x+=step(1.0,mod(floor(pv.y),2.0))*.5;vec2 pvf=abs(fract(pv)-.5);
  float paverJoint=1.0-smoothstep(0.0,max(jointAa*1.2,.006),min((.5-pvf.x)*.4,(.5-pvf.y)*.2));
  float band=step(.5,fract(cw.y/9.0+landNoise(cw*.02)*.6))*step(.62,landHash(floor(cw/23.0)+1.7));
  plazaC=mix(vec3(.29,.285,.27),vec3(.25,.13,.09),band*.8)*mix(1.0,mix(.9,1.06,landHash(floor(pv)+floor(cw/7.0))),fine)*mix(.92,1.04,cn);
  plazaC*=1.0-paverJoint*.3*fine;
 }
 // Cycleways: red asphalt with a white line along each edge.
 float cycleEdge=smoothstep(-.3,-.24,db.r)*(1.0-smoothstep(-.16,-.1,db.r))*fine;
 vec3 cycleC=mix(vec3(.2,.042,.032)*grain*mix(.85,1.1,cn),vec3(.42,.42,.4),cycleEdge);
 // Lawns of squares, medians and the seafront parks: the land's own grass (t above).
 vec3 lawnC=land;
 // Car parks: asphalt a shade lighter, oil darker where the cars stand.
 vec3 parkC=vPark>0.0?asphaltC*1.18*mix(1.0,.78,smoothstep(.55,.85,landNoise(cw*.35))):vec3(0.0);
 // What is left (yards and lots between the buildings, the ground under the odd shed): packed earth and old concrete,
 // weeds in patches. Woods keep their own ground.
 vec3 lotC=vec3(0.0);
 if(vLot>0.0){
  lotC=mix(mix(vec3(.12,.115,.105),vec3(.17,.165,.155),landNoise(cw*.03+4.0))*grain,land,.35+.5*weeds);
  lotC=mix(lotC,land*.75,treeM*.8);
  lotC=mix(lotC,ortho*vec3(.9,.94,.86),smoothstep(260.0,1100.0,viewDist)*.5);
 }
 ground=mix(ground,lotC,inCity);
 vec3 city=ground;
 city=mix(city,lawnC,greenM);
 city=mix(city,parkC,parkM);
 city=mix(city,plazaC,plazaM);
 city=mix(city,walkC,walkM);
 city=mix(city,curbC,curbW);
 city=mix(city,cycleC,cycleM);
 city=mix(city,asphaltC*mix(1.0,.55,gutterM),roadM);
 cityCover=max(max(roadM,walkM),max(max(plazaM,cycleM),parkM))*inCity;
 cityRough=mix(mix(.92,.86,clamp(walkM+plazaM,0.0,1.0)),.9,roadM);
 ground=mix(ground,city,inCity);
}
#endif
// Lake bed and a damp, darker bank along the smooth shoreline (the cell flags would show steps).
#ifdef LAND_CITY
float shoreD=-24.0;
#else
float shoreD=shoreOn>.5?texture2D(shoreMap,vec2((w.x-shoreBounds.x)/shoreBounds.z,(-w.y-shoreBounds.y)/shoreBounds.w)).r:-24.0;
#endif
float lakeBedM=shoreOn>.5?smoothstep(-.4,.5,shoreD):waterBed,bankM=smoothstep(-3.2,-.3,shoreD)*(1.0-lakeBedM)*shoreOn;
ground=mix(ground,ground*vec3(.58,.55,.46),bankM*.75);
ground=mix(ground,vec3(.035,.045,.03),lakeBedM);
diffuseColor.rgb=ground;
`).replace('#include <roughnessmap_fragment>',`float roughnessFactor=mix(mix(.97,.9,smoothstep(1.2,1.9,t)),.82,max(pavedM,paintM))-paintM*runoffRubber*.1;
roughnessFactor=mix(roughnessFactor,cityRough,cityCover);
roughnessFactor=mix(roughnessFactor,.63,bankM*.7);`)
  .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
#ifndef LAND_SIMPLE
// The slopes of the layer and the turn that show most here, along the plane it is laid on; they flatten with distance.
{
 vec4 turn=turnF>.5?turnTwo:turnOne;mat2 r=mat2(turn.x,turn.y,-turn.y,turn.x);
 vec2 slope=(textureGrad(groundSlope,vec3(r*uv+turn.zw,layerM>.5?layerB:layerA),r*uvX,r*uvY).rg*2.0-1.0)*r;
 slope*=(1.0-smoothstep(12.0,70.0,viewDist))*(1.0-max(pavedM,paintM)*.7)*(1.0-lakeBedM)*(1.0-cityCover)*(1.0-.4*crumbM)*.75;
 vec3 alongU=steepM?(abs(landN.x)>abs(landN.z)?viewMatrix[2].xyz:viewMatrix[0].xyz):viewMatrix[0].xyz,alongV=steepM?viewMatrix[1].xyz:viewMatrix[2].xyz;
 normal=normalize(normal+alongU*slope.x+alongV*slope.y);
}
#endif`);
  carShadowPatch(shader);
  // What stands over a bank (a wall along its top) throws a shadow the grid's folds cut into slabs, a row of buttresses
  // again: the steeper the ground, the less of the sun's map it takes. Its light is the smoothed normals' (smoothBankNormals).
  shader.fragmentShader=shader.fragmentShader.replace(/carShadowMix\((getShadow\( directionalShadowMap[^;]*?vDirectionalShadowCoord\[ i \] \)),carShadowCS\)/,
   (all,sun)=>`carShadowMix(mix(${sun},1.0,.92*smoothstep(.1,.21,1.0-abs(landN.y))),carShadowCS)`);
 };
 material.defines={...(mobile?{LAND_SIMPLE:''}:{}),...(steep?{LAND_STEEP:''}:{}),...(cover&&ortho?{USE_COVER:''}:{}),...(city?{LAND_CITY:''}:{}),...(field.data?.meta?.street?{LAND_STREET:''}:{})};
 material.customProgramCacheKey=()=>'terrain-landscape-v9-'+(ortho?'ortho':'cerrado')+(cover&&ortho?'-cover':'')+(steep?'-steep':'')+(mobile?'-mobile':'')+(city?'-city':'');
 // Kept on the material, so clearing the circuit (main.js) disposes the city map with it.
 if(city)material.cityMap=city.texture;
 // What the verges' grass reads its colours with (verge-vegetation.js).
 field.look={tone,photo:ortho};
 return material;
}

// --- Instanced scenery -------------------------------------------------------
// A shadow program of its own is built the first time the shadow pass draws one of its meshes. One mesh per
// such material goes unculled until then (3 s after it is first drawn at most: shadows may be off), so that
// happens on the first frames with shadows, not the first time the car nears a house mid-race.
const warmedShadows=new WeakSet();
function warmShadow(mesh){
 if(warmedShadows.has(mesh.customDepthMaterial))return;warmedShadows.add(mesh.customDepthMaterial);
 let first=0;const done=()=>{mesh.frustumCulled=true;mesh.onAfterShadow=THREE.Object3D.prototype.onAfterShadow;mesh.onBeforeRender=THREE.Object3D.prototype.onBeforeRender;};
 mesh.frustumCulled=false;mesh.onAfterShadow=done;mesh.onBeforeRender=()=>{const now=performance.now();if(!first)first=now;else if(now-first>3000)done();};
}
// Linear-space foliage albedo: real canopies reflect little light.
const TREE_GREENS=[[.085,.15,.04],[.065,.125,.035],[.11,.17,.05],[.06,.1,.045],[.13,.16,.06],[.075,.14,.06]];
// How far a crown reaches from its trunk at worst, in tree widths: the model's (tree-models.js CROWN_LIMIT) with the
// tree's own stretch, its lean and the wind (tree-field.js TREE_SWAY). Placement narrows a crown near a road, garage or
// stand, by up to 30%, so it keeps its clearance; tighter than that the tree is left out.
export const CROWN_REACH={round:.85,tall:.45};
function fitCrown(tree,edge,clear,kind='round'){const room=(edge-clear)/CROWN_REACH[kind];if(room<tree.width*.7)return false;tree.width=Math.min(tree.width,room);return true;}
// A city's street trees (user, 10-16: "árvores no meio da rua" by the Parque da Luz): a trunk on the sidewalk at the kerb
// under a 10-12 m crown hung low over half the street. A crown reaches at worst STREET_OVERHANG m over a street's roadway
// (the parking lane); a tree that would reach further is a smaller one (narrower, and shorter by the square root, never
// under 4.2 m), left out when that is under STREET_MIN_WIDTH or its trunk stands within STREET_CLEAR m of the kerb.
// road: the trunk's distance to the nearest roadway (m; Infinity when none is known).
const STREET_OVERHANG=2.2,STREET_MIN_WIDTH=2.4,STREET_CLEAR=.4;
function fitStreet(tree,road,kind='round'){
 if(!(road<Infinity))return true;if(road<STREET_CLEAR)return false;
 const room=(road+STREET_OVERHANG)/CROWN_REACH[kind];if(tree.width<=room)return true;if(room<STREET_MIN_WIDTH)return false;
 tree.height=Math.max(4.2,tree.height*Math.sqrt(room/tree.width));tree.width=room;return true;
}
// The distance from (x,y) to a city map's nearest roadway (city-map.js): its own distance field within `range` m, past
// that the field at points round it (rings to 14 m: the nearest point's distance plus the field there, at most a few
// metres long). Infinity with no roadway that near.
function cityRoad(city,x,y){
 const r0=city.distance('road',x,y),edge=city.range-.05;if(r0<edge)return r0;
 let best=Infinity;
 for(const r of [5,8,11,14]){if(r-edge>=best)break;for(let k=0;k<16;k++){const a=k*Math.PI/8,q=city.distance('road',x+r*Math.cos(a),y+r*Math.sin(a));if(q<edge)best=Math.min(best,r+q);}}
 return best;
}
const muted=(c,s,k)=>{const l=.2126*c[0]+.7152*c[1]+.0722*c[2];return c.map(v=>(l+(v-l)*s)*k);};
function treeGreen(a,b,dry=0){const c=TREE_GREENS[Math.floor(a*TREE_GREENS.length)],k=.85+b*.3;return [c[0]*k+dry*.05,c[1]*k+dry*.01,c[2]*k];}
// A flowering ipê (yellow or dusty pink, part of the São Paulo landscape), a little greyer than the paint would be.
const ipeColor=pink=>pink?muted([.52,.16,.3],.42,.9):muted([.62,.44,.04],.82,.92);
function treeColor(rand,dry=0){
 // The draws stay as they were (the trees' places follow from the same stream); a pick that once made an ipê is only
 // marked: plantIpes decides where the ipês flower.
 const pick=rand();
 if(pick<.022)return Object.assign(ipeColor(pick>=.012),{ipe:true});
 return treeGreen(rand(),rand(),dry);
}
// Ipês flower in small groves, where a slow noise peaks (about 2-3 trees in a hundred), a little shorter than the wood
// round them. A tall column or a shrub never wears the blossom: the lone mauve obelisk drew every eye.
function plantIpes(trees,others){
 for(const t of trees){
  if(valueNoise(t.x/60+11.3,t.y/60-4.1)>.78&&hash2(t.x*.37,t.y*.53)<.55){t.color=ipeColor(valueNoise(t.x/170-2.2,t.y/170+6.6)>.55);t.height*=.8;t.ipe=true;}
  else if(t.color.ipe)t.color=treeGreen(hash2(t.x*.13,t.y*.29),hash2(t.y*.71,t.x*.11));
 }
 for(const t of others)if(t.color.ipe)t.color=treeGreen(hash2(t.x*.13,t.y*.29),hash2(t.y*.71,t.x*.11));
}

// Circuits from open data pass cover (data.scenery.cover: a class per terrain cell) and
// buildings (data.scenery.buildings: real footprints as oriented rectangles) instead of
// an orthophoto; cityAngle points the distant skyline at the city (radians, track frame).
// density: trees and houses per area against the standard build (the Gráficos tab's scenery level);
// lod: how near a tree block shows its full crowns.
// lean: the cheapest scenery (Básico): plain near lumps and no shrubs.
// ground, farGround: the drawn ground's height at a point, on the terrain's grid and past it (far-terrain.js).
// city: a real city's map (city-map.js): grass tufts only on its lawns and lots, never on its streets and sidewalks.
// Houses set down on the aerial photograph's roofs one by one, on a lattice tighter than some of them are long: each keeps
// clear of those already standing, a little smaller if it must be, or is not built (they stood through one another).
function separate(items){
 const G=16,grid=new Map(),kept=[],near=t=>{const out=[];for(let i=-1;i<2;i++)for(let j=-1;j<2;j++)out.push(...grid.get((Math.floor(t.x/G)+i)*8192+Math.floor(t.y/G)+j)??[]);return out;};
 const apart=(a,b,k)=>{
  const dx=b.x-a.x,dy=b.y-a.y;for(const [p,q] of [[a,b],[b,a]])for(const t of [p.turn,p.turn+Math.PI/2]){
   const c=Math.cos(t),s=Math.sin(t),half=(o,m)=>{const u=Math.cos(o.turn)*c+Math.sin(o.turn)*s,v=-Math.sin(o.turn)*c+Math.cos(o.turn)*s;return m*(Math.abs(u)*o.w+Math.abs(v)*o.d)/2;};
   if(Math.abs(dx*c+dy*s)>half(a,a===b?1:k)+half(b,1)+.25)return true;}
  return false;};
 for(const t of items){const others=near(t);let k=0;for(const m of [1,.86,.72])if(others.every(o=>apart(t,o,m))){k=m;break;}if(!k)continue;t.w*=k;t.d*=k;kept.push(t);const key=Math.floor(t.x/G)*8192+Math.floor(t.y/G);if(grid.has(key))grid.get(key).push(t);else grid.set(key,[t]);}
 items.length=0;items.push(...kept);
}
export function createLandscape({data,field,ortho=null,cover=null,buildings=null,cityAngle=Math.PI/2,mobile=false,style='urban',density=1,lod=mobile?80:130,ground=null,farGround=null,lean=false,city=null}){
 const root=new THREE.Group();root.name='Paisagem';const spread=1/Math.sqrt(density);
 const rand=random(data.samples.length*7919+17),stats={trees:0,houses:0,water:0};
 const trees=[],tall=[],built=[];
 const {x0,y0,width,height}=field;
 let bodies=[],simpleWater=null,simplePatch=null,lakes=null,shore=null,waves=null,woodAt=null;terrainShore.shoreOn.value=0;terrainShore.shoreMap.value=null;
 // Lakes for the car: the surface over a point (null on land), the nearest lake from the
 // bank, and the waves the car pushes (lake-waves.js), shown by a patch that follows it.
 const water={
  at(x,y){if(!shore)return null;const s=shore.distance(x,y);if(s<-1.5)return null;const body=shore.body(x,y);return body?{level:body.level,shore:s,depth:lakeBedDepth(s)}:null;},
  near(x,y){if(!shore)return null;const body=shore.body(x,y);return body?{level:body.level,shore:shore.distance(x,y)}:null;},
  waves:null
 };
 // Trunks and walls stay out of the water: clear of the shore, and above the level beside a lake.
 const dry=(x,y,clearance)=>{
  if(!shore)return true;const s=shore.distance(x,y);if(s>-clearance)return false;if(s<-8)return true;
  const body=shore.body(x,y);return !body||terrainHeight(data,x,y)>body.level+.35;
 };
 if(ortho){
  bodies=findWater(field,ortho,data);stats.runoffPaintCells=markRunoffPaint(field,ortho,data);field.upload();stats.water=bodies.length;
  if(bodies.length){
   shore=shoreField(field,bodies);stats.lakeBed=digLakeBeds(data.terrain,data.terrain.z,shore);
   terrainShore.shoreMap.value=shore.texture;terrainShore.shoreBounds.value.copy(shore.bounds);terrainShore.shoreOn.value=1;
   waves=water.waves=new LakeWaves(water,{mobile});
   simpleWater=waterMesh(field,bodies,waves,shore);root.add(simpleWater);
   simplePatch=new THREE.Mesh(waves.patchGeometry(),simpleWaterMaterial(shore,waves,true));simplePatch.name='Lago_ondas';simplePatch.receiveShadow=true;simplePatch.visible=false;simplePatch.userData.live=true;root.add(simplePatch);
  }
  const spacing=(mobile?8.5:6)*spread;woodAt=(x,y)=>{const i=ortho.index(x,y);return i<0?0:landCover(ortho,i).tree;};
  for(let y=y0+spacing/2;y<y0+height;y+=spacing)for(let x=x0+spacing/2;x<x0+width;x+=spacing){
   const px=x+(rand()-.5)*spacing*.9,py=y+(rand()-.5)*spacing*.9,i=ortho.index(px,py),cell=field.cell(px,py);
   if(i<0||cell<0||field.water[cell]||!dry(px,py,2.5))continue;const edge=field.edge[cell],cover=landCover(ortho,i);
   if(edge>9&&cover.tree>.45&&rand()<Math.pow(cover.tree,1.4)*.9){
    const h=(edge<25?6:7.5)+rand()*6.5,list=rand()<.22?tall:trees;
    const tree={x:px,y:py,z:terrainHeight(data,px,py)-.3,height:list===tall?h*1.45:h,width:(list===tall?.75:.9)*h*(.8+rand()*.35),turn:rand()*Math.PI*2,color:treeColor(rand)};
    // The crown (about half the width across, more once shaped: fitCrown) stays 2 m clear of roads, garages and stands.
    if(edge>tree.width/2+2&&fitCrown(tree,edge,2,list===tall?'tall':'round'))list.push(tree);
   }
  }
  // Houses follow the local street grid: the orientation of the photo's edges.
  const houseSpacing=(mobile?11:8.2)*spread,ow=ortho.w;
  for(let y=y0+houseSpacing/2;y<y0+height;y+=houseSpacing)for(let x=x0+houseSpacing/2;x<x0+width;x+=houseSpacing){
   const px=x+(rand()-.5)*2.5,py=y+(rand()-.5)*2.5,i=ortho.index(px,py),cell=field.cell(px,py);
   if(i<0||cell<0||field.inside[cell]||field.water[cell]||field.edge[cell]<42||!dry(px,py,6))continue;
   const cover=landCover(ortho,i);if(cover.roof<.5||rand()>.92)continue;
   let xx=0,yy=0,xy=0;const cx=i%ow,cy=(i-cx)/ow;
   for(let v=-4;v<=4;v++)for(let u=-4;u<=4;u++){const a=(Math.min(ortho.h-2,Math.max(1,cy+v)))*ow+Math.min(ow-2,Math.max(1,cx+u)),gx=ortho.lum[a+1]-ortho.lum[a-1],gy=ortho.lum[a+ow]-ortho.lum[a-ow];xx+=gx*gx;yy+=gy*gy;xy+=gx*gy;}
   const turn=.5*Math.atan2(2*xy,xx-yy),tallBuilding=rand()<.04,floors=tallBuilding?3+Math.floor(rand()*5):rand()<.62?1:2;
   const w=6+rand()*3.5,d=8+rand()*5,h=floors*3+.4+rand()*.6;
   // (The draws the houses' colours took are still taken: every tree and house after them keeps its place.)
   if(!tallBuilding)for(let k=0;k<4;k++)rand();
   built.push({x:px,y:py,w,d,h,turn:-turn,kind:tallBuilding?'predio':'casa'});
  }
 }else if(cover){
  // Woods and scrub where the land-cover grid (ESA WorldCover, OSM woods) says so.
  const classAt=(x,y)=>{const i=Math.floor((x-cover.x0)/cover.step+.5),j=Math.floor((y-cover.y0)/cover.step+.5);return i<0||j<0||i>=cover.nx||j>=cover.ny?'0':cover.classes[j*cover.nx+i];};
  const spacing=(mobile?9:6.5)*spread;woodAt=(x,y)=>classAt(x,y)==='1'?1:0;
  for(let y=y0+spacing/2;y<y0+height;y+=spacing)for(let x=x0+spacing/2;x<x0+width;x+=spacing){
   const px=x+(rand()-.5)*spacing*.9,py=y+(rand()-.5)*spacing*.9,cell=field.cell(px,py),kind=classAt(px,py);
   if(cell<0||(kind!=='1'&&kind!=='2'))continue;const edge=field.edge[cell];
   // (A city's woods stay off its streets, sidewalks and squares' paving.)
   if(city){const surface=city.surface(px,py);if(surface!=='green'&&surface!=='lot')continue;}
   if(edge<=9||rand()>(kind==='1'?.72:.22))continue;
   const h=kind==='1'?(edge<25?7:8.5)+rand()*7:3+rand()*3.5,list=kind==='1'&&rand()<.2?tall:trees;
   const tree={x:px,y:py,z:terrainHeight(data,px,py)-.3,height:list===tall?h*1.4:h,width:(list===tall?.75:.95)*h*(.8+rand()*.35),turn:rand()*Math.PI*2,color:treeColor(rand,kind==='2'?.7:0)};
   const shape=list===tall?'tall':'round';
   if(edge>tree.width/2+2&&fitCrown(tree,edge,2,shape)&&fitStreet(tree,city?cityRoad(city,px,py):Infinity,shape))list.push(tree);
  }
  // Trees mapped one by one (data.scenery.trees: the DF's isolated trees still standing in 2025, a city's street trees);
  // a third column, when there, is the trunk's distance to the nearest roadway (the Minhocão's, from its generator).
  for(const [px,py,road] of data.scenery?.trees?.items??[]){
   const cell=field.cell(px,py);if(cell<0)continue;const edge=field.edge[cell];if(edge<=6)continue;
   const h=6+rand()*6,list=rand()<.2?tall:trees;
   const tree={x:px,y:py,z:terrainHeight(data,px,py)-.3,height:list===tall?h*1.35:h,width:(list===tall?.8:1)*h*(.8+rand()*.35),turn:rand()*Math.PI*2,color:treeColor(rand)};
   const shape=list===tall?'tall':'round';
   if(edge>tree.width/2+1.5&&fitCrown(tree,edge,1.5,shape)&&fitStreet(tree,road??(city?cityRoad(city,px,py):Infinity),shape))list.push(tree);
  }
  // Real buildings: OSM and Microsoft footprints, each its own oriented rectangle; from a local
  // cadastre (the DF's) also apartment blocks ('predio') and round ones ('redondo', a drum).
  const cols=Object.fromEntries((buildings?.columns??[]).map((k,i)=>[k,i]));
  for(const b of buildings?.items??[]){
   const x=b[cols.x],y=b[cols.y],w=b[cols.w],d=b[cols.d],turn=b[cols.heading],h=b[cols.h],kind=b[cols.kind];
   // (the draws their colours took: what comes after keeps its place)
   for(let k=kind==='redondo'||kind==='galpao'?3:kind==='predio'?6:4;k>0;k--)rand();
   built.push({x,y,w,d,h,turn,kind});
  }
 }else if(style==='cerrado'){
  // Sparse, low cerrado trees away from the oval and the service area.
  const spacing=(mobile?16:11)*spread;
  for(let y=y0+spacing/2;y<y0+height;y+=spacing)for(let x=x0+spacing/2;x<x0+width;x+=spacing){
   const px=x+(rand()-.5)*spacing,py=y+(rand()-.5)*spacing,cell=field.cell(px,py);if(cell<0||field.edge[cell]<55||field.inside[cell]&&field.edge[cell]<70)continue;
   if(rand()>.18+.5*smooth(.55,.8,Math.sin(px*.013)*Math.cos(py*.011)*.5+.5))continue;
   const h=3.2+rand()*4.2;trees.push({x:px,y:py,z:terrainHeight(data,px,py)-.2,height:h,width:h*(1+rand()*.4),turn:rand()*Math.PI*2,color:treeColor(rand,.8)});
  }
 }
 // Forest edges: a woody understorey of shrubs and young crowns low on the open side of the edge
 // trees, so their trunks do not stand in a bare row under one crown line. Shrubs are scenery
 // only (no trunk to hit), from their own random so the trees keep their places; fewer on the light builds.
 const shrubs=[];
 if(woodAt&&!lean){
  const r=random(trees.length*31+5),probe=9;
  for(const t of trees){
   // An edge tree has wood behind it and open ground on one side (a lone tree in a field has none).
   let open=null,low=.3,openings=0;
   for(let k=0;k<6;k++){const a=k*Math.PI/3,w=woodAt(t.x+Math.cos(a)*probe,t.y+Math.sin(a)*probe);if(w<.3)openings++;if(w<low){low=w;open=a;}}
   if(open===null||openings>3||r()>(mobile?.22:.42))continue;
   for(let n=r()<.2?2:1;n>0;n--){
    const a=open+(r()-.5)*1.3,d=1.5+r()*4.5,px=t.x+Math.cos(a)*d,py=t.y+Math.sin(a)*d,cell=field.cell(px,py);
    const h=1.5+r()*2.4,item={x:px,y:py,z:terrainHeight(data,px,py)-h*(.18+r()*.2),height:h,width:h*(1.3+r()*.8),turn:r()*Math.PI*2,color:treeColor(r,.15*r()),kind:'round',shrub:true};
    if(cell<0||field.water[cell]||field.edge[cell]<=9||field.edge[cell]<=item.width/2+2||!dry(px,py,1.5)||!fitCrown(item,field.edge[cell],2))continue;
    shrubs.push(item);
   }
  }
 }
 stats.shrubs=shrubs.length;plantIpes(trees,[...tall,...shrubs]);stats.ipes=trees.filter(t=>t.ipe).length;
 // The trees themselves (tree-field.js): built round the camera, pictures of themselves beyond and in the shadows and
 // mirrors, however many there are.
 const forest=createTreeField({quality:treeQuality({lean,mobile,lod}),noise:valueNoise,palms:city?.3:.07,warm:warmShadow});root.add(forest.root);
 for(const t of trees)t.kind='round';for(const t of tall)t.kind='tall';forest.add([...trees,...tall,...shrubs]);stats.forest=forest.stats;
 // The buildings (town-buildings.js), on the ground as it is drawn; the horizon's join them.
 const town=new Town({level:lean?'basico':mobile?'leve':lod>=200?'denso':'completo',lap:data.samples,murals:!!data.scenery?.minhocao}),standsOn=ground??((x,y)=>terrainHeight(data,x,y));
 if(ortho)separate(built);town.add(built,{ground:standsOn});
 // A circuit far out in the countryside (data.meta.horizon 'rural': Chapecó, 20 km from town) sees
 // farmland and the odd farmhouse to the horizon, not the city's rooftops and towers.
 const rural=data.meta?.horizon==='rural';
 const horizon=createHorizon(data,field,rand,{mobile,urban:style!=='cerrado'&&!rural,rural,cityAngle,forest,trees:lean?500:mobile?1500:Math.round(4200*Math.min(1.5,density)),reach:lean?1100:mobile?1500:1900,town,ground:standsOn,farGround});root.add(horizon.root);
 town.build(warmShadow);root.add(town.root);stats.town=town.stats;
 // Only short grass belongs on maintained verges; aerial paved/built areas, painted run-offs and
 // the lakes stay bare. Use the fitted visible ground supplied by the circuit. A tuft spreads its
 // blades about a metre, so painted run-off a metre and a half away keeps it off too.
 const vegetated=(x,y)=>{
  if(city){const kind=city.surface(x,y);if(kind!=='green'&&kind!=='lot')return false;}
  if(ortho){
   // Paint as the terrain draws it (field.paint), round the tuft's metre-wide spread too.
   for(const [dx,dy] of [[0,0],[1.6,0],[-1.6,0],[0,1.6],[0,-1.6]]){const cell=field.cell(x+dx,y+dy);if(cell>=0&&field.paint[cell]>.1)return false;}
   const i=ortho.index(x,y);if(i<0)return false;const c=landCover(ortho,i);
   return c.paved<.35&&c.roof<.3&&c.water<.4;
  }
  if(cover){const i=Math.floor((x-cover.x0)/cover.step+.5),j=Math.floor((y-cover.y0)/cover.step+.5);return i>=0&&j>=0&&i<cover.nx&&j<cover.ny&&!['4','5','6'].includes(cover.classes[j*cover.nx+i]);}
  return true;
 };
 // The verges' own grass, 3D round the camera (verge-vegetation.js), in the colours the ground drew itself with (field.look).
 // (On a cover map of 10 m cells the track counts itself, and its verge, as built-up: grass grows there, as the ground
 // draws it, terrainMaterial LAND_STREET.)
 const besideTrack=(x,y)=>{if(!cover||city||data.meta?.street)return false;const cell=field.cell(x,y);if(cell<0||field.edge[cell]>10)return false;const i=Math.floor((x-cover.x0)/cover.step+.5),j=Math.floor((y-cover.y0)/cover.step+.5);return ['4','5'].includes(cover.classes[j*cover.nx+i]);};
 const grown=(x,y)=>vegetated(x,y)||besideTrack(x,y)?city&&city.surface(x,y)==='green'?2:1:0,look=field.look,box=data.terrain,spanX=(box.nx-1)*box.step,spanY=(box.ny-1)*box.step;
 const verge=mobile||!look||!grassAtlas?null:createVergeVegetation({data,field,ground:ground??((x,y)=>terrainHeight(data,x,y)),vegetated:grown,dry,level:lod>=200?'denso':'completo',tone:look.tone,
  photo:look.photo,photoUv:ortho?.uv??[1/spanX,-box.x0/spanX,-1/spanY,-box.y0/spanY],atlas:grassAtlas,time:shared.time});
 if(verge)root.add(verge.root);stats.grassTufts=verge?.count??0;
 Object.assign(stats,{trees:trees.length+tall.length,houses:built.length+horizon.buildings,chunks:0});root.traverse(o=>{if(o.isInstancedMesh)stats.chunks++;});
 let realistic=false;
 return {root,stats,town,dispose(){forest.dispose();town.dispose();verge?.dispose();lakes?.dispose();shore?.texture.dispose();waves?.dispose();simplePatch?.geometry.dispose();simplePatch?.material.dispose();},update(dt,camera,cars=null){
  shared.time.value+=dt;forest.update(shared.time.value);lakes?.update();
  if(waves){waves.sync();const patch=realistic?lakes?.patch:simplePatch;if(simplePatch)simplePatch.visible=false;if(lakes)lakes.patch.visible=false;if(patch&&waves.active){patch.visible=true;waves.placePatch(patch);}}
  if(!camera)return;
  verge?.update(camera,cars);
 },
 // The camera is where this frame draws from: the trees near it are the built ones (main.js, before the first pass).
 look(camera){forest.look(camera);town.update(camera);},
 // Cars passing the verge grass push it (speed-particles.js wakeCars); none on the light builds.
 setCars(cars){verge?.setCars(cars);},
 // Trees give way to later trackside structures (marshal posts, TV towers): points {x,y,r} in track metres.
 clearAround(points){
  verge?.clearAround(points);
  let removed=0;const zero=new THREE.Matrix4().makeScale(0,0,0);
  for(const item of [...trees,...tall,...shrubs]){
   if(item.removed||!item.instance||!points.some(q=>Math.hypot(item.x-q.x,item.y-q.y)<q.r+item.width*.45))continue;
   item.removed=true;item.instance.mesh.setMatrixAt(item.instance.index,zero);removed++;
  }
  stats.cleared=(stats.cleared??0)+removed;return removed;
 },
 // Standing trees, for their trunks (tree-contact.js): position, size, kind, colour and instance.
 trunks:()=>[...trees,...tall].filter(t=>!t.removed&&t.instance),
 // Trees a circuit's own scenery brings (an extra's trees: pampulha-parques.js, the Parque Ecológico's woods), planted as
 // the land cover's are: the same kinds, the same colours (ipês in their groves).
 // items: {x, y, z (trunk foot), height, width, turn, tall}. Before the trunks are read (main.js: TreeField). One with a
 // species (tree-models.js) is that tree and nothing else: whoever plants it answers for its trunk and its clearings.
 plant(items){
  const chosen=items.filter(i=>i.species);items=items.filter(i=>!i.species);
  if(chosen.length){const dice=random(chosen.length*7919+3);for(const t of chosen){t.kind=SPECIES[t.species].kind;t.turn??=dice()*Math.PI*2;t.color=treeColor(dice,t.dry??.12*dice());}forest.add(chosen);stats.chosenTrees=(stats.chosenTrees??0)+chosen.length;}
  if(!items.length)return 0;
  const rand=random(items.length*104729+7),round=[],high=[];
  for(const item of items){const tree={x:item.x,y:item.y,z:item.z,height:item.height,width:item.width,turn:item.turn??rand()*Math.PI*2,color:treeColor(rand,item.dry??0)};(item.tall?high:round).push(tree);}
  plantIpes(round,high);trees.push(...round);tall.push(...high);
  for(const t of round)t.kind='round';for(const t of high)t.kind='tall';const touched=forest.add([...round,...high]);
  stats.trees+=items.length;stats.planted=(stats.planted??0)+items.length;stats.ipes=trees.filter(t=>t.ipe).length;stats.chunks=0;root.traverse(o=>{if(o.isInstancedMesh)stats.chunks++;});
  return touched;
 },
 // The physics ground was dug when the lakes were found; the visible terrain grid gets the same basin.
 digLakeBeds:heights=>shore?digLakeBeds(data.terrain,heights,shore):0,
 water,
 // Opt-in lakes with planar reflections; built the first time they are switched on.
 setRealisticWater(on){
  realistic=!!on;if(!bodies.length)return;
  if(realistic&&!lakes){lakes=realisticLakes(field,bodies,shore,waves,{mobile});root.add(lakes.root);}
  simpleWater.visible=!realistic;if(lakes)lakes.root.visible=realistic;
 },
 // The wave patch is hidden until the car nears a lake: show it while the programs compile at loading.
 revealWaves(on){if(!waves)return;const patch=realistic?lakes?.patch:simplePatch;if(patch)patch.visible=on||waves.active;},
 // The mirror pass renders into a linear target: compile those program variants during loading too.
 async compileWater(renderer,scene,camera){
  if(!realistic||!lakes)return;const previous=renderer.getRenderTarget();renderer.setRenderTarget(lakes.target);
  let pending;try{pending=renderer.compileAsync(scene,camera);}finally{renderer.setRenderTarget(previous);}await pending;
 },
 waterInfo:()=>({realistic,bodies:bodies.length,simpleVisible:!!simpleWater?.visible,waves:waves?.info()??null,...(realistic&&lakes?lakes.info():{reflections:0,level:null,size:null}),
  lakes:bodies.map(b=>{let x=0,y=0;for(const c of b.cells){const k=c%field.nx;x+=k;y+=(c-k)/field.nx;}return {level:b.level,area:Math.round(b.cells.length*field.sx*field.sy),center:[field.x0+(x/b.cells.length+.5)*field.sx,field.y0+(y/b.cells.length+.5)*field.sy]};})})};
}

// Brasília's TV tower (Lúcio Costa, 1967) on the horizon (data.scenery.landmarks): a concrete tripod,
// the steel shaft of triangular section tapering up, the observation deck at 75 m and the antenna mast
// with its warning light. h: total height (224 m). Its origin is the ground at the tower's centre.
function tvTower(h){
 const g=new THREE.Group(),steel=new THREE.MeshStandardMaterial({name:'Torre_TV_aco',color:0x8f969b,metalness:.45,roughness:.5});
 const concrete=new THREE.MeshStandardMaterial({name:'Torre_TV_concreto',color:0xd6d3ca,roughness:.9}),glass=new THREE.MeshStandardMaterial({name:'Torre_TV_mirante',color:0x2c3a44,metalness:.3,roughness:.25});
 const up=new THREE.Vector3(0,1,0),beam=(p,q,w,material)=>{const d=new THREE.Vector3().subVectors(q,p),m=new THREE.Mesh(new THREE.BoxGeometry(w,d.length(),w),material);m.position.copy(p).addScaledVector(d,.5);m.quaternion.setFromUnitVectors(up,d.normalize());g.add(m);return m;};
 const shaftFoot=26,shaftTop=h*.8;
 for(let k=0;k<3;k++){const a=k*2*Math.PI/3+Math.PI/6;beam(new THREE.Vector3(Math.cos(a)*17,-2,Math.sin(a)*17),new THREE.Vector3(Math.cos(a)*4.6,shaftFoot+1,Math.sin(a)*4.6),2.4,concrete);}
 const shaft=new THREE.Mesh(new THREE.CylinderGeometry(1.6,5.2,shaftTop-shaftFoot,3,1),steel);shaft.position.y=(shaftTop+shaftFoot)/2;g.add(shaft);
 // Bracing rings every 12 m read as the lattice from afar.
 for(let y=shaftFoot+6;y<shaftTop;y+=12){const r=5.2+(1.6-5.2)*(y-shaftFoot)/(shaftTop-shaftFoot),ring=new THREE.Mesh(new THREE.CylinderGeometry(r+.35,r+.35,.6,3),steel);ring.position.y=y;g.add(ring);}
 const deck=new THREE.Mesh(new THREE.CylinderGeometry(9.5,8.5,5,18),glass);deck.position.y=75;g.add(deck);
 const roof=new THREE.Mesh(new THREE.CylinderGeometry(10.2,10.2,.8,18),concrete);roof.position.y=77.9;g.add(roof);
 const mast=new THREE.Mesh(new THREE.CylinderGeometry(.35,.9,h-shaftTop,8),new THREE.MeshStandardMaterial({name:'Torre_TV_mastro',color:0xe8e6e0,roughness:.6}));mast.position.y=(h+shaftTop)/2;g.add(mast);
 const light=new THREE.Mesh(new THREE.SphereGeometry(1.1,10,8),new THREE.MeshStandardMaterial({name:'Torre_TV_luz',color:0xff2a1a,emissive:0xff2a1a,emissiveIntensity:2}));light.position.y=h+.6;g.add(light);
 g.traverse(o=>{if(o.isMesh)o.castShadow=false;});
 return g;
}

// A real city's own relief past the grid, from the ground height each building of its skyline was measured at: the height
// about (x, y) and how sure it is (0: no building near), so the made-up hills give way to it (São Paulo's stood on them up
// to 90 m off their own street).
function cityRelief(items,cols){
 const G=120,bins=new Map();for(const b of items){const k=Math.floor(b[cols.x]/G)*8192+Math.floor(b[cols.y]/G),q=bins.get(k);if(q){q[0]+=b[cols.z];q[1]++;}else bins.set(k,[b[cols.z],1]);}
 return (x,y)=>{const u=x/G-.5,v=y/G-.5,i=Math.round(u),j=Math.round(v);let sum=0,w=0;for(let a=-3;a<=3;a++)for(let b=-3;b<=3;b++){const q=bins.get((i+a)*8192+j+b);if(!q)continue;const k=Math.exp(-((i+a-u)**2+(j+b-v)**2)/2.4)*Math.min(4,q[1]);sum+=q[0]/q[1]*k;w+=k;}return w>.02?{z:sum/w,sure:smooth(.02,1.2,w)}:null;};
}
// Ground continues past the surveyed terrain, rising into hazy hills and a
// distant skyline so the world never ends at the edge of the LiDAR grid.
// trees: how many stand out there, as far as reach metres past the terrain's edge.
export function createHorizon(data,field,rand,{mobile,urban,rural=false,cityAngle=Math.PI/2,forest=null,trees=0,reach=1900,town=null,ground:onGrid=null,farGround=null}){
 const t=data.terrain,root=new THREE.Group();root.name='Horizonte';
 // Over a plateau's rim the real valley is the horizon (far-terrain.js): no rings of made-up hills.
 if(data.meta?.horizon==='chapada')return {root,buildings:0};
 // A coastal city with its real relief out to the horizon (Floripa, far-terrain.js): no made-up ground either, only
 // the city's own buildings beyond the grid (data.scenery.skyline, each with its ground height z).
 const realFar=!!data.scenery?.far;
 const border=[],x1=t.x0+(t.nx-1)*t.step,y1=t.y0+(t.ny-1)*t.step,cx=(t.x0+x1)/2,cy=(t.y0+y1)/2;
 for(let i=0;i<t.nx-1;i++)border.push([t.x0+i*t.step,t.y0,0,-1]);
 for(let j=0;j<t.ny-1;j++)border.push([x1,t.y0+j*t.step,1,0]);
 for(let i=t.nx-1;i>0;i--)border.push([t.x0+i*t.step,y1,0,1]);
 for(let j=t.ny-1;j>0;j--)border.push([t.x0,t.y0+j*t.step,-1,0]);
 const skyline=data.scenery?.skyline,cols=skyline?Object.fromEntries(skyline.columns.map((k,i)=>[k,i])):null,relief=!realFar&&cols?.z!==undefined?cityRelief(skyline.items,cols):null;
 const rings=relief?[0,25,90,180,320,480,680,920,1300,2600,5200]:[0,25,90,260,620,1300,2600,5200],positions=[],colors=[],indices=[],base=t.z.reduce((s,z)=>s+z,0)/t.z.length;
 const hill=(x,y)=>{let s=0,a=1,f=.0011;for(let o=0;o<4;o++){s+=a*(Math.sin(x*f+o*1.7)*Math.cos(y*f*1.13+o*.9));a*=.5;f*=2.1;}return s;};
 border.forEach(([bx,by,nx,ny])=>{
  // Radial direction blends the edge normal into the centre direction to round the corners.
  const rx=bx-cx,ry=by-cy,rl=Math.hypot(rx,ry),dx=nx*.4+rx/rl*.6,dy=ny*.4+ry/rl*.6,dl=Math.hypot(dx,dy),edgeZ=terrainHeight(data,bx,by);
  for(const [k,dist] of rings.entries()){
   const x=bx+dx/dl*dist,y=by+dy/dl*dist,f=smooth(0,1400,dist),hills=edgeZ*(1-f)+(base+22+hill(x,y)*38+dist*.012)*f,known=relief&&k?relief(x,y):null,z=k===0?edgeZ-.05:known?hills+(edgeZ+(known.z-edgeZ)*smooth(0,220,dist)-hills)*known.sure:hills;
   positions.push(x,z,-y);
   // (Out of town the land is fields: pastures greener and drier, a few hundred metres across, in patches close by.)
   const dry=urban?0:smooth(.38,.66,valueNoise(x/310+3.3,y/310-7.7)*.65+valueNoise(x/70-1.1,y/70+5.2)*.35)-.35,g=(.75+.25*Math.sin(x*.01)*Math.cos(y*.013))*(urban?1:.86+.28*valueNoise(x/38+9.1,y/38-2.6));
   const c=urban?[.21*g,.2*g,.17*g]:rural?[(.17+.06*dry)*g,(.21-.01*dry)*g,(.11-.01*dry)*g]:[(.2+.05*dry)*g,(.2-.01*dry)*g,.1*g];colors.push(...c);
  }
 });
 const R=rings.length,N=border.length;
 for(let i=0;i<N;i++){const j=(i+1)%N;for(let k=0;k<R-1;k++){const a=i*R+k,b=j*R+k;indices.push(a,a+1,b,b,a+1,b+1);}}
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.setIndex(indices);geometry.computeVertexNormals();
 const ground=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({name:'Horizonte_solo',vertexColors:true,roughness:1}));ground.name='Horizonte_solo';ground.receiveShadow=false;if(!realFar)root.add(ground);
 let buildings=0;
 // Places on the ring mesh itself, the ground that is drawn: e, how far round the border (its points, and fractions of the
 // way between two), and dist, metres out. Between two rings far apart the hills' formula is metres off its flat triangles.
 const band=dist=>{let k=0;while(k<R-2&&dist>rings[k+1])k++;return [k,(dist-rings[k])/(rings[k+1]-rings[k])];};
 const spot=(e,dist)=>{const [k,u]=band(dist),i=Math.floor(e),s=e-i,a=i*R+k,b=(i+1)%N*R+k,[o,p,q,v,w]=s+u<=1?[a,a+1,b,u,s]:[b+1,b,a+1,1-u,1-s];return [0,1,2].map(c=>positions[o*3+c]+(positions[p*3+c]-positions[o*3+c])*v+(positions[q*3+c]-positions[o*3+c])*w);};
 // The drawn ground's height at (x, y): the grid's, the far relief's, or the ring mesh's own triangles, found from the
 // border point whose ray outwards passes nearest (near: where the last one was; a building's corners are a step apart).
 const inGrid=(x,y)=>x>=t.x0&&x<=x1&&y>=t.y0&&y<=y1,ray=i=>{const a=i*R*3,b=a+(R-1)*3,dx=positions[b]-positions[a],dy=positions[a+2]-positions[b+2],l=Math.hypot(dx,dy);return [positions[a],-positions[a+2],dx/l,dy/l];},rays=border.map((_,i)=>ray(i));
 const aside=(i,x,y)=>{const [a,b,dx,dy]=rays[i];return dx*(y-b)-dy*(x-a);},ahead=(i,x,y)=>{const [a,b,dx,dy]=rays[i];return (x-a)*dx+(y-b)*dy;};
 const between=(i,x,y)=>{const j=(i+1)%N;return ahead(i,x,y)>-t.step&&aside(i,x,y)*aside(j,x,y)<=0&&ahead(j,x,y)>-t.step;};
 let last=0;const onRings=(x,y)=>{
  let at=-1;for(let k=0;k<14&&at<0;k++)for(const i of [(last+k)%N,(last-k+N)%N])if(between(i,x,y)){at=i;break;}
  if(at<0){let best=Infinity;for(let i=0;i<N;i++)if(between(i,x,y)){const d=ahead(i,x,y);if(d<best){best=d;at=i;}}}
  if(at<0)return null;last=at;const j=(at+1)%N,P=v=>[positions[v*3],-positions[v*3+2],positions[v*3+1]];let out=null,least=.02;
  for(let k=0;k<R-1;k++)for(const [u,v,w] of [[at*R+k,at*R+k+1,j*R+k],[j*R+k,at*R+k+1,j*R+k+1]]){const A=P(u),B=P(v),C=P(w),q=(B[0]-A[0])*(C[1]-A[1])-(C[0]-A[0])*(B[1]-A[1]);if(Math.abs(q)<1e-9)continue;
   const b=((x-A[0])*(C[1]-A[1])-(C[0]-A[0])*(y-A[1]))/q,c=((B[0]-A[0])*(y-A[1])-(x-A[0])*(B[1]-A[1]))/q,outside=Math.max(0,-b,-c,b+c-1);if(outside<least){least=outside;out=A[2]+(B[2]-A[2])*b+(C[2]-A[2])*c;if(!outside)return out;}}
  return out;
 };
 // A city past the grid asks for half a million heights: the rings' triangles laid once over a 6 m grid as far as the town
 // reaches, up to 3 km (null where a corner of its cell has none: next to the border, and beyond it, the triangles themselves).
 const RASTER=6,town4=[1300,1300,1300,1300];if(skyline)for(const b of skyline.items){const x=b[cols.x],y=b[cols.y];[t.x0-x,t.y0-y,x-x1,y-y1].forEach((d,k)=>{if(d+80>town4[k])town4[k]=Math.min(3000,d+80);});}
 const far0=Math.floor((t.x0-town4[0])/RASTER),far1=Math.floor((t.y0-town4[1])/RASTER),farX=Math.ceil((x1+town4[2])/RASTER)-far0+1,farY=Math.ceil((y1+town4[3])/RASTER)-far1+1;let raster=null;
 const lay=()=>{
  raster=new Float32Array(farX*farY).fill(NaN);
  for(let q=0;q<indices.length;q+=3){
   const [a,b,c]=[0,1,2].map(k=>indices[q+k]*3),ax=positions[a]/RASTER-far0,ay=-positions[a+2]/RASTER-far1,az=positions[a+1],bx=positions[b]/RASTER-far0-ax,by=-positions[b+2]/RASTER-far1-ay,cx=positions[c]/RASTER-far0-ax,cy=-positions[c+2]/RASTER-far1-ay,w=bx*cy-cx*by;if(Math.abs(w)<1e-9)continue;
   const i0=Math.max(0,Math.ceil(ax+Math.min(0,bx,cx))),i1=Math.min(farX-1,Math.floor(ax+Math.max(0,bx,cx))),j0=Math.max(0,Math.ceil(ay+Math.min(0,by,cy))),j1=Math.min(farY-1,Math.floor(ay+Math.max(0,by,cy))),dz=positions[b+1]-az,ez=positions[c+1]-az;
   for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){const px=i-ax,py=j-ay,u=(px*cy-cx*py)/w,v=(bx*py-px*by)/w;if(u>=-1e-6&&v>=-1e-6&&u+v<=1+1e-6)raster[j*farX+i]=az+dz*u+ez*v;}
  }
 };
 const beyond=(x,y)=>{
  if(!raster)lay();const u=x/RASTER-far0,v=y/RASTER-far1,i=Math.floor(u),j=Math.floor(v);
  if(i>=0&&j>=0&&i<farX-1&&j<farY-1){const o=j*farX+i,a=u-i,b=v-j,z=(raster[o]*(1-a)+raster[o+1]*a)*(1-b)+(raster[o+farX]*(1-a)+raster[o+farX+1]*a)*b;if(z===z)return z;}
  // (Past the last ring only the hills' own height is left: Goiânia's towers over 5 km off, their heads over the haze.)
  const out=Math.max(t.x0-x,t.y0-y,x-x1,y-y1);return (out<rings.at(-1)?onRings(x,y):null)??base+22+hill(x,y)*38+Math.hypot(Math.max(0,t.x0-x,x-x1),Math.max(0,t.y0-y,y-y1))*.012;
 };
 const drawn=(x,y)=>inGrid(x,y)?(onGrid?onGrid(x,y):terrainHeight(data,x,y)):realFar?farGround?.(x,y)??null:beyond(x,y);
 const own=!town;town??=new Town({level:mobile?'leve':'completo'});
 if(skyline){
  // A real city around the circuit (Brasília: the DF cadastre's tall or large buildings out to 3.5 km,
  // superquadras, the Setor Noroeste, the Eixo Monumental; Goiânia: the city's registered towers and the
  // houses of the neighbourhoods around the circuit) instead of generic rooftops and towers.
  // A phone keeps half of the houses. (The draws their colours took are still taken: the trees after them keep their places.)
  const items=[];
  for(const b of skyline.items){
   const kind=b[cols.kind];if(kind==='casa'){if(mobile&&rand()<.5)continue;rand();rand();}else rand();
   items.push({x:b[cols.x],y:b[cols.y],w:b[cols.w],d:b[cols.d],h:b[cols.h],turn:b[cols.heading],kind,z:cols.z===undefined?null:b[cols.z]});
  }
  town.add(items,{ground:drawn,far:true});buildings=items.length;
  for(const mark of data.scenery.landmarks??[])if(mark.kind==='torre_tv'){const tower=tvTower(mark.h);tower.position.set(mark.x,(drawn(mark.x,mark.y)??base)-.5,-mark.y);tower.name=mark.name;root.add(tower);buildings++;}
 }else if(urban&&!realFar){
  // Neighbourhood rooftops and, farther out, taller towers toward the city centre (north at Interlagos).
  const items=[],count=mobile?1400:3600;
  for(let i=0;i<count;i++){
   const b=border[Math.floor(rand()*N)],rx=b[0]-cx,ry=b[1]-cy,rl=Math.hypot(rx,ry),dx=b[2]*.4+rx/rl*.6,dy=b[3]*.4+ry/rl*.6,dl=Math.hypot(dx,dy);
   const dist=12+Math.pow(rand(),1.6)*1200,x=b[0]+dx/dl*dist+(rand()-.5)*60,y=b[1]+dy/dl*dist+(rand()-.5)*60;
   const floors=rand()<.08?3+Math.floor(rand()*6):1+Math.floor(rand()*2);
   items.push({x,y,w:6+rand()*4,d:8+rand()*6,h:floors*3+1,turn:Math.round(rand()*4)*Math.PI/2+(rand()-.5)*.3,kind:floors>2?'predio':'casa'});if(floors<3){rand();rand();}
  }
  for(let i=0;i<(mobile?90:220);i++){
   const angle=cityAngle+(rand()-.5)*2.4,dist=1700+rand()*2300,x=cx+Math.cos(angle)*dist,y=cy+Math.sin(angle)*dist+Math.max(0,dist-1500)*.2*Math.sin(cityAngle);
   // Long slab blocks, slender towers and the ordinary ones between.
   const shape=rand(),slab=shape<.25,slim=shape>.82;
   items.push({x,y,w:slab?30+rand()*26:14+rand()*18,d:slab?12+rand()*5:14+rand()*18,h:slab?24+rand()*30:slim?70+rand()*80:28+Math.pow(rand(),2)*95,turn:rand()*Math.PI,kind:'predio'});rand();rand();rand();
  }
  separate(items);town.add(items,{ground:drawn,far:true});buildings=items.length;
 }else if(rural){
  // Farmhouses and sheds scattered over the fields, one or two hundred metres apart.
  const items=[],count=mobile?60:160;
  for(let i=0;i<count;i++){
   // (Their feet on the drawn ground: by the hills' formula some stood in it up to the roof, a pale disc on the grass.)
   const [x,,back]=spot(Math.floor(rand()*N)+rand()*.999,40+Math.pow(rand(),1.3)*1500+rand()*60),shed=rand()<.3;
   items.push({x,y:-back,w:shed?12+rand()*14:7+rand()*4,d:shed?20+rand()*30:8+rand()*5,h:shed?5+rand()*2:3.6+rand()*1.2,turn:rand()*Math.PI,kind:shed?'galpao':'sitio'});if(!shed){rand();rand();}
  }
  town.add(items,{ground:drawn,far:true});
  buildings=items.length;
 }
 // Trees out there too (cards all of them: tree-field.js), in woods, thickets and tree lines whose round crowns overlap and
 // come down to the ground: one by one, spread evenly, a flat crown on a trunk thinner than a pixel was a saucer in the air.
 // None as far as the land is nearly the fog's colour (reach). From their own random, so everything else keeps its place.
 if(forest&&trees&&!realFar){
  const r=random(N*613+trees),items=[],size=Math.pow(4200/trees,.15);
  const arc=rings.map((_,k)=>{const out=[0];for(let i=0;i<N;i++){const a=(i*R+k)*3,b=((i+1)%N*R+k)*3;out.push(out[i]+Math.hypot(positions[b]-positions[a],positions[b+2]-positions[a+2]));}return out;});
  // The e that lies `metres` further round than e, that far out (the fans at the corners are wide: by length, not by point).
  const round=(e,metres,dist)=>{
   const [k,u]=band(dist),len=i=>arc[k][i]*(1-u)+arc[k+1][i]*u,i=Math.floor(e),whole=len(N),m=(((len(i)+(len(i+1)-len(i))*(e-i)+metres)%whole)+whole)%whole;
   let lo=0,hi=N;while(hi-lo>1){const c=(lo+hi)>>1;if(len(c)<=m)lo=c;else hi=c;}
   return lo+Math.min(.999,(m-len(lo))/Math.max(1e-6,len(lo+1)-len(lo)));
  };
  while(items.length<trees){
   const dist=30+Math.pow(r(),1.2)*(reach-30),e=round(0,r()*1e5,dist),grown=Math.min(17,(urban?7+r()*4:rural?8+r()*6:4.5+r()*3.5)*(1+dist/3600)*size),pick=r(),tone=r(),dry=urban?.1:rural?.15:.6,skew=(r()-.5)*.5;
   // A few by themselves (gardens, pastures: only where they are seen as trees), a line of them (a stream, a fence) or a wood.
   const few=dist<700&&pick<(urban?.6:.3),line=!few&&pick>(urban?.9:.72),n=few?1+Math.floor(r()*(urban?6:4)):line?10+Math.floor(r()*24):9+Math.floor(r()*r()*60),step=grown*(few?1.1:.62),deep=step*Math.sqrt(n/Math.PI/(2+r()*2.5)),long=n*step*step/(Math.PI*deep);
   for(let i=0;i<n&&items.length<trees;i++){
    // (A wood is filled evenly from its middle out, as a sunflower's head is.)
    const out=Math.sqrt((i+.5)/n),turn=i*2.39996,x=line?(i-n/2)*step*.9:out*Math.cos(turn)*long,y=(line?0:out*Math.sin(turn)*deep)+x*skew*(few?0:1)+(r()-.5)*step*.7,far=Math.min(reach,Math.max(9,dist+y)),p=spot(round(e,x+(r()-.5)*step*.7,far),far);
    // Bushes along its edge and between the trunks, broad crowns, now and then a eucalypt over them; lower toward its ends.
    const kind=r(),bush=!few&&kind<.18+.4*out*out,tall=!bush&&kind>(few?.86:.9),h=grown*(.82+r()*.4)*(few?1:1.1-.35*out*out)*(bush?.72:tall?1.4:1);
    items.push({x:p[0],y:-p[2],z:p[1]-.4-h*(bush?.12:.2)*smooth(120,500,dist),height:h,width:h*(bush?1.5:tall?.5:.95)*(.9+r()*.25),turn:r()*Math.PI*2,color:treeGreen(r()<.65?tone:r(),r(),dry*r()),kind:tall?'tall':'round',species:bush?'arbusto':tall?'eucalipto':'folhosa'});
   }
  }
  forest.add(items,{horizon:true});
 }
 if(own)root.add(town.build().root);raster=null;
 return {root,buildings,drawn,onRings,town};
}

export const hash2=(i,j)=>{const h=Math.sin(i*127.1+j*311.7)*43758.5453;return h-Math.floor(h);};
export function valueNoise(x,y){const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j,su=u*u*(3-2*u),sv=v*v*(3-2*v);return (hash2(i,j)*(1-su)+hash2(i+1,j)*su)*(1-sv)+(hash2(i,j+1)*(1-su)+hash2(i+1,j+1)*su)*sv;}
// Static circuit buildings from the GLB and the Curvelo scene get world-mapped
// concrete, ribbed garage doors and reflective glass instead of flat colours; the painted
// lines (GLB Pintura_branca, the open circuits' Pintura_borda) get wear.
export function structureMaterial(material,textures,cache=new Map()){
 if(!material||Array.isArray(material))return material;
 const kind={Concreto:'concrete',Metal:'metal',Vidros_boxes:'glass',Boxes_azul:'roof',Pintura_branca:'paint',Pintura_borda:'paint'}[material.name];
 if(!kind)return material;
 const key=material.uuid;if(cache.has(key))return cache.get(key);
 const upgraded=material.clone();upgraded.name=material.name+'_v2';
 // (the glass mirrors the sky at its full colour: sky.js SKY_REFLECTION, at the scene's strength as it always had)
 if(kind==='glass'){upgraded.color.setRGB(.02,.035,.045);upgraded.roughness=.06;upgraded.metalness=.4;skyMirror(upgraded);}
 else{
  upgraded.roughness=kind==='metal'?.42:kind==='roof'?.55:kind==='paint'?.62:.92;upgraded.metalness=kind==='metal'?.55:0;
  if(kind==='concrete')upgraded.color.setRGB(.4,.396,.38);
  upgraded.onBeforeCompile=shader=>{
   shader.uniforms.wallMap={value:textures.wall??null};if(kind==='paint')shader.uniforms.groundNoiseMap={value:groundNoiseTexture()};
   shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vStructWorld,vStructNormal;').replace('#include <begin_vertex>','#include <begin_vertex>\nvStructWorld=(modelMatrix*vec4(transformed,1.0)).xyz;vStructNormal=normalize(mat3(modelMatrix)*objectNormal);');
   shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
uniform sampler2D wallMap;varying vec3 vStructWorld,vStructNormal;
${kind==='paint'?GROUND_NOISE_GLSL:''}float structHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float structNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(structHash(i),structHash(i+vec2(1,0)),f.x),mix(structHash(i+vec2(0,1)),structHash(i+vec2(1,1)),f.x),f.y);}`).replace('#include <map_fragment>',`#include <map_fragment>
#if STRUCTURE_KIND==4
 // Painted lines, by world position (the GLB lines carry no UVs): duller and brighter by metres, pitted everywhere the
 // stones' tops wore through, gone in patches, crossed by the tyres' black. The fields' mip levels take the fine ones
 // to their mean as a pixel grows over them (a line far ahead at a grazing look): MSAA does not filter shading.
 vec2 paintW=vStructWorld.xz;float paintPx=length(fwidth(paintW));
 vec4 paintBroad=groundNoise4(paintW*.13+2.7),paintMid=groundNoise4(paintW*1.35+3.1),paintSpeck=groundNoise4(paintW*9.0),paintGrain=groundNoise4(paintW*52.0);
 float paintLine=mix(.69,.48,paintBroad.r*paintBroad.r),paintField=paintMid.r*.38+paintSpeck.r*.3+paintGrain.r*.32;
 float paintThrough=smoothstep(paintLine-.03-paintPx*.6,paintLine+.05+paintPx*.6,paintField);
 float paintRubber=smoothstep(.55,.85,paintMid.b*.55+paintBroad.b*.25+paintSpeck.b*.2)*.6;
 diffuseColor.rgb*=(.68+.2*paintBroad.g)*(.92+.12*paintMid.g)*(.94+.1*paintGrain.g);
 diffuseColor.rgb=mix(mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.0,.93,.8),paintSpeck.a*paintMid.a*.8)*(1.0-paintRubber),vec3(.085,.084,.082)*(.7+.6*paintGrain.b),paintThrough*.88);
#else
vec3 blendN=pow(abs(normalize(vStructNormal)),vec3(4.0));blendN/=blendN.x+blendN.y+blendN.z;
// The cast concrete's grey detail (gerar_concreto_parede.py: twice the texel, 1 on average), a 1.8 m scan drawn at 2.4 m and
// again turned and larger, so its pores and form marks never line up into a tile.
#define WALL_AT(p) (texture2D(wallMap,(p)/2.4).r*1.2+texture2D(wallMap,mat2(.8,.6,-.6,.8)*(p)/6.1+.37).r*.8)
vec3 wall=vec3(WALL_AT(vStructWorld.zy)*blendN.x+WALL_AT(vStructWorld.xz)*blendN.y+WALL_AT(vStructWorld.xy)*blendN.z);
#endif
#if STRUCTURE_KIND==1
 float weather=.5+structNoise(vStructWorld.xz/9.0+vec2(vStructWorld.y*.13,0.0))*.6+structNoise(vStructWorld.xz/2.3+vStructWorld.y*.4)*.4;
 // Walls are cast in 3 m panels: each its own tone, sawn joints, rain streaks running down, broad stains.
 vec3 sn=normalize(vStructNormal);
 float panelAlong=abs(sn.x)>abs(sn.z)?vStructWorld.z:vStructWorld.x,upright=1.0-smoothstep(.5,.8,abs(sn.y));
 float panelId=floor(panelAlong/3.0),panelTone=.93+.14*structHash(vec2(panelId,floor(vStructWorld.y/3.0)+.5));
 float panelJoint=1.0-smoothstep(.008,.02+fwidth(panelAlong),(.5-abs(fract(panelAlong/3.0)-.5))*3.0);
 float rainStreak=structNoise(vec2(panelAlong*1.7,vStructWorld.y*.12))*.6+structNoise(vec2(panelAlong*5.0,vStructWorld.y*.3))*.4;
 float stain=structNoise(vec2(panelAlong*.08,vStructWorld.y*.16));
 diffuseColor.rgb*=wall*mix(.8,1.1,clamp(weather-.5,0.0,1.0))*(1.0-.12*blendN.y);
 diffuseColor.rgb*=mix(1.0,panelTone*(1.0-panelJoint*.35)*mix(.88,1.04,rainStreak)*mix(.9,1.05,stain),upright);
#elif STRUCTURE_KIND==2
 // Roller doors: horizontal ribs.
 float rib=smoothstep(.35,.5,abs(fract(vStructWorld.y*5.0)-.5));
 diffuseColor.rgb*=mix(.72,1.05,rib)*mix(vec3(1.0),wall,.35);
#elif STRUCTURE_KIND==3
 diffuseColor.rgb*=mix(vec3(1.0),wall,.45);
#endif`).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
#if STRUCTURE_KIND==4
 roughnessFactor=clamp(roughnessFactor+paintThrough*.25-paintRubber*.1,.3,1.0);
#endif`);
   // The lines lie in the cars' crisp shadow like the asphalt round them (car-shadow.js).
   if(kind==='paint')carShadowPatch(shader);
  };
  upgraded.defines={STRUCTURE_KIND:kind==='concrete'?1:kind==='metal'?2:kind==='paint'?4:3};
  upgraded.customProgramCacheKey=()=>'structure-'+kind+'-v5';
 }
 cache.set(key,upgraded);return upgraded;
}
