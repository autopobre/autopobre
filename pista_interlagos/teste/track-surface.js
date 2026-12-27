import * as THREE from 'three';
import {TestCar,clamp,wrap,GUARDRAIL_CLEARANCE,guardrailClearance,guardrailSections,guardrailPresent} from './physics.js';
import {pitLane,CURVELO_PIT,muralViews} from './pit-lane.js';
import {inBranchGap} from './branch-lane.js';
import {branchLayouts,stationZ,branchRoadOffset,branchKerbSegment} from './branch-layout.js';
import {sceneryBands,bandClearance} from './track-clearance.js';
import {carShadowPatch} from './car-shadow.js';
import {groundNoiseTexture,GROUND_NOISE_GLSL,TILE_VARIANT_GLSL,TILE_VARIANTS} from './ground-noise.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {canvasTexture} from './pit-textures.js';
import {CIRCUITS,placeOf} from './circuits.js';
import {circuitSponsors,circuitSeed,seeded,paintBoard,paintWelcome} from './sponsors.js';
import {createStreetWalls,barrierLines,barrierAt} from './street-walls.js';

// Compile away the expensive near-surface detail on modest GPUs. The same road and
// collision surface are used by every preset; changing this does not reload the lap.
export const TRACK_DETAIL=Object.freeze({
 baixo:{shader:0,anisotropy:2,normal:0,reflectors:0},
 medio:{shader:1,anisotropy:4,normal:.42,reflectors:.5},
 alto:{shader:2,anisotropy:8,normal:.6,reflectors:1},
 ultra:{shader:3,anisotropy:16,normal:.68,reflectors:1}
});
const trackQuality=quality=>Object.hasOwn(TRACK_DETAIL,quality)?quality:'alto';

// Billboards stand this far (metres) from roads, garages and the grandstands' margin.
export const BOARD_CLEARANCE=6.5;
// Rain (weather.js wetness, 0 dry .. 1 soaked): one uniform for the asphalt of every circuit, its pit-lane copies and
// the kerbs. Wet stones darken and go glossy; standing water gathers in the dips and at the shoulders as near
// mirrors. main.js sets it through the surface's setWetness.
// roadRain: how hard it falls (weather.js drops) and roadTime its clock, for the rings the drops make on the puddles.
export const ROAD_WEATHER={roadWetness:{value:0},roadRain:{value:0},roadTime:{value:0}};
// Sixteen slots for boards facing the approaching drivers, alternating sides. Each board
// keeps off every road (the other straights too), out of the garages, out of the
// grandstands' view and away from the other boards: it tries the other side, then slides
// along the track up to 150 m. A slot with no clear place gets no board (slot keeps the
// artwork alternating). It stands 5 m behind the guardrail line, further where its own build
// (billboardFormat: the 14.4 m one, or any on a bend) would reach over a rail toward the cars.
const boardCache=new WeakMap();
// (Pure in the track data, asked for by many modules: worked out once per data.)
// The stretch of the lap a landmark is seen from (Pampulha's, data.scenery.landmarks with `lap`: the nearest station, the
// side, the distance from the asphalt's edge): no billboard stands there on that side, in front of a building the lap was
// laid to show (the Iate's glass front behind "Lanchonete da Tia"). The span grows with the distance; landmarks over
// 150 m off the asphalt (the Mineirão from the far side of its plaza) are seen over the boards anyway.
// Interlagos' mural too (pit-lane.js).
export function landmarkView(data,s,side,half=0){
 const L=data.meta.reconstructed_xy_m;
 for(const m of data.scenery?.landmarks??muralViews(data)){const v=m.lap;if(!v||v.edge_d>150||v.side!==side)continue;let d=Math.abs(s-v.s)%L;d=Math.min(d,L-d);if(d<60+Math.max(0,v.edge_d)*.5+half)return true;}
 return false;
}
export function billboardSpots(data){
 if(!boardCache.has(data))boardCache.set(data,findBillboardSpots(data));
 return boardCache.get(data);
}
function findBillboardSpots(data){
 const length=data.meta.reconstructed_xy_m,bands=sceneryBands(data),spots=[],shifts=[0];
 // In a real city (Floripa) a board never stands in the mouth of a side street closed for the race (data.scenery.city
 // closures, street-closures.js): the closure is the view there.
 const closures=data.scenery?.city?.closures??[];
 // Nor in the mouth of a side street opened to roam the city (meta.roam's gaps in the walls): the way out stays clear.
 const gaps=(data.meta.roam?.zones??[]).flatMap(z=>z.gaps);
 // A street circuit (Floripa) looks further: its line is on a bridge, and the city leaves few gaps behind the walls (and
 // the Minhocão's 1.3 km on its deck and in its tunnel have none).
 for(let d=12;d<=(data.meta.street?900:150);d+=12)shifts.push(d,-d);
 for(let slot=0;slot<16;slot++){
  const start=slot===0?length-30:slot===1?70:230+(slot-2)*(length-480)/14,f=billboardFormat(data,{slot});
  search:for(const shift of shifts)for(const side of [slot%2?1:-1,slot%2?-1:1]){
   const s=((start+shift)%length+length)%length,index=Math.max(0,data.samples.findIndex(q=>q[0]>=s)),p=data.samples[index];
   // Behind a street circuit's wall the sidewalk is narrow: the board stands a little further back, in the city.
   const near=p[4]/2+guardrailClearance(data,p[0],side)+(data.meta.street?6.4:5),reach=boardReach(data,index,side,f,near);if(!(reach<BOARD_REACH))continue;
   const offset=side*(near+reach),x=p[1]-p[8]*offset,y=p[2]+p[7]*offset;
   const clearance=bandClearance(bands,x,y).distance;
   if(clearance>BOARD_CLEARANCE&&spots.every(b=>Math.hypot(b.x-x,b.y-y)>25)&&closures.every(c=>Math.hypot(c.x-x,c.y-y)>f.w/2+6)&&gaps.every(g=>g.side!==side||s<g.s0-f.w/2-8||s>g.s1+f.w/2+8)&&!landmarkView(data,s,side,f.w/2)){spots.push({slot,index,p,side,x,y,clearance});break search;}
  }
 }
 return spots;
}
// A board's corners stay this far behind a guardrail that runs beside them; a place where that takes the board
// more than BOARD_REACH further out (inside a tight bend, where moving out brings the other end nearer) is no place for it.
export const BOARD_RAIL_GAP=.15,BOARD_REACH=3;
// How much further out (metres) than `off` from the centre line at sample `index` a board of build f must stand
// for its track-side corners (the backing's, the catwalk's, the lamp heads') to keep BOARD_RAIL_GAP behind a rail
// at their own place along the lap: its width runs .8 across the track, so a 14.4 m board reached a metre over it.
// Infinity when no move up to BOARD_REACH clears them.
function boardReach(data,index,side,f,off){
 const a=data.samples,p=a[index],ry=Math.atan2(-p[7]*.8+p[8]*side*.6,p[8]*.8+p[7]*side*.6)+f.turn,c=Math.cos(ry),sn=Math.sin(ry),W=f.w/2+.2;
 const corners=[[-W,.11],[W,.11],[-W,-.11],[W,-.11],[-f.w*.45,.77],[f.w*.45,.77]];
 if(f.lamps){const a0=f.w/2-f.w/(2*f.lamps)+.21;corners.push([-a0,1.2],[a0,1.2]);}
 // Again until clear: on a bend a corner moves out less than the board (another stretch's normal).
 let out=0,over=1;
 for(let pass=0;over>.005;pass++){
  if(pass===8||out>BOARD_REACH)return Infinity;
  const o=side*(off+out),x=p[1]-p[8]*o,y=p[2]+p[7]*o;over=0;
  for(const [lx,lz] of corners){
   const X=x+lx*c+lz*sn,Y=y+lx*sn-lz*c;let best=index,bd=Infinity;
   for(let k=-24;k<=24;k++){const i=(index+k+a.length)%a.length,d=(a[i][1]-X)**2+(a[i][2]-Y)**2;if(d<bd){bd=d;best=i;}}
   const q=a[best];if(!guardrailPresent(data,q[0],side))continue;
   over=Math.max(over,q[4]/2+guardrailClearance(data,q[0],side)+BOARD_RAIL_GAP-side*(-(X-q[1])*q[8]+(Y-q[2])*q[7]));
  }
  out+=over;
 }
 return out;
}

// Each board's own build, from its circuit and slot (the flags on its top corners read it too,
// trackside-flags.js): face width and height (2:1, one atlas cell), the height of its centre, its
// legs along the face, the frame's paint and a small turn off true.
const BOARD_FORMATS=Object.freeze([
 {w:12,h:6,centre:4.9,legs:[-4.5,4.5],lamps:3},
 {w:14.4,h:7.2,centre:6.4,legs:[-5.4,0,5.4],lamps:4},
 {w:9.6,h:4.8,centre:5.8,legs:[0],lamps:2},
 {w:8,h:4,centre:3.8,legs:[-2.8,2.8],lamps:0}
]);
const FRAME_PAINTS=[0x263a3a,0x9ea4a6,0xd4d7d3,0x6b4a36,0x1d2b4a,0x8d9194];
export function billboardFormat(data,spot){
 const rand=seeded(circuitSeed(data.meta?.id)+spot.slot*7919),r=rand(),f=BOARD_FORMATS[r<.42?0:r<.62?1:r<.84?2:3];
 return {...f,top:f.centre+f.h/2+.2,frame:FRAME_PAINTS[Math.floor(rand()*FRAME_PAINTS.length)],turn:(rand()-.5)*.05,wear:rand(),seed:rand()};
}
// Billboard artwork: fourteen 2:1 cells of one canvas, two across and seven down: the Old Stock and Auto-Pobre
// logos, the circuit's welcome board, the 99's real partners (OMP, RTJ, Eletric: each logo alone, exactly as on
// the car, nothing added), the supporters who paid for a race at the last minute (crops of the door photos, so
// no name can be misspelt), then six of the circuit's joke sponsors, local ones first; front and back of every
// board. The car's other sponsors stay on the car only (user, 2026-10-05).
const BOARD_CELLS=14,BOARD_ROWS=BOARD_CELLS/2,WELCOME=2;
const FIXED_BOARDS=['oldstock','autopobre','welcome','omp','rtj','eletric','apoiadores_motorista','apoiadores_passageiro'];
// Which design fills each cell and which cell each board shows, front and back (pure: the Node check
// testar_beira.mjs reads it): no design twice within three boards in a row, the welcome board in slot 2
// (just past the line), each back a design other than its front.
export function billboardArt(data,spots=billboardSpots(data)){
 const id=data.meta?.id??'interlagos',sponsors=circuitSponsors(id,data.meta?.name),pick=seeded(circuitSeed(id)+17);
 const local=sponsors.filter(s=>s.region!=='br').sort(()=>pick()-.5),national=sponsors.filter(s=>s.region==='br'&&!['autopobre','oldstock'].includes(s.id)).sort(()=>pick()-.5);
 const painted=[...local.slice(0,3),...national.slice(0,2),...local.slice(3),...national.slice(2)].slice(0,BOARD_CELLS-FIXED_BOARDS.length);
 const rand=seeded(circuitSeed(id)+101),used=new Array(BOARD_CELLS).fill(0),recent=[],fronts=[],backs=[];
 for(const spot of spots){
  const cell=spot.slot===2?WELCOME:[...Array(BOARD_CELLS).keys()].filter(k=>k!==WELCOME&&!recent.includes(k)).sort((a,b)=>used[a]-used[b]||rand()-.5)[0];
  used[cell]++;recent.push(cell);if(recent.length>3)recent.shift();fronts.push(cell);
 }
 for(const cell of fronts)backs.push((cell+1+Math.floor(rand()*(BOARD_CELLS-1)))%BOARD_CELLS);
 return {painted,names:[...FIXED_BOARDS,...painted.map(s=>s.id)],fronts,backs};
}
function boardAtlas(data,images,painted){
 const id=data.meta?.id??'interlagos';
 const label=CIRCUITS[id]?.label??String(data.meta?.name??'').toLocaleUpperCase('pt-BR');
 return canvasTexture((ctx,w,h)=>{
  const cw=w/2,ch=h/BOARD_ROWS,cell=k=>[(k%2)*cw,Math.floor(k/2)*ch];
  // 0: Old Stock on white; 1: the game's logo on its dark green.
  {const [x,y]=cell(0),img=images.oldStock;ctx.fillStyle='#f4f2ec';ctx.fillRect(x,y,cw,ch);const k=Math.min(cw*.92/img.width,ch*.92/img.height);ctx.drawImage(img,x+(cw-img.width*k)/2,y+(ch-img.height*k)/2,img.width*k,img.height*k);}
  {const [x,y]=cell(1),img=images.game;ctx.fillStyle='#142a27';ctx.fillRect(x,y,cw,ch);const k=Math.min(cw*.9/img.width,ch*.95/img.height);ctx.drawImage(img,x+(cw-img.width*k)/2,y+(ch-img.height*k)/2,img.width*k,img.height*k);}
  {const [x,y]=cell(2);paintWelcome(ctx,x,y,cw,ch,label);}
  // 3-5: the car's real partners, their logo alone on the car's black (no tagline, no joke line).
  [images.omp,images.rtj,images.eletric].forEach((img,i)=>{const [x,y]=cell(3+i);ctx.fillStyle='#0d0d0e';ctx.fillRect(x,y,cw,ch);const k=Math.min(cw*.82/img.width,ch*.66/img.height);ctx.drawImage(img,x+(cw-img.width*k)/2,y+(ch-img.height*k)/2,img.width*k,img.height*k);});
  // 6-7: thanks to the supporters: the door photos as they are, under the car's yellow band.
  [images.doorDriver,images.doorPassenger].forEach((img,i)=>{
   const [x,y]=cell(6+i),band=ch*.17;ctx.fillStyle='#0b0b0c';ctx.fillRect(x,y,cw,ch);ctx.fillStyle='#f2c418';ctx.fillRect(x,y,cw,band);
   ctx.fillStyle='#111111';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font=`900 ${Math.round(ch*.1)}px "Arial Black","Arial Bold",Arial,sans-serif`;ctx.fillText('OBRIGADO, APOIADORES DO 99!',x+cw/2,y+band*.54,cw*.92);
   const k=Math.min(cw*.96/img.width,(ch-band)*.96/img.height);ctx.drawImage(img,x+(cw-img.width*k)/2,y+band+(ch-band-img.height*k)/2,img.width*k,img.height*k);
  });
  painted.forEach((s,k)=>{const [x,y]=cell(k+FIXED_BOARDS.length);paintBoard(ctx,x,y,cw,ch,s,{seed:circuitSeed(id)+k*31});});
 },2048,512*BOARD_ROWS);
}
// Lit like the rest of the world (sun, shade, occlusion, haze), each face weathered its own way: sun
// bleaching, rain streaks from the top and grime along the bottom. (A peeled vinyl strip across one board in
// eight was dropped: in the game it read as a white band cutting the artwork, a rendering fault.)
function boardFaceMaterial(map){
 const material=new THREE.MeshStandardMaterial({name:'Outdoors_artes',map,color:0xd8d8d8,roughness:.62,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
 material.onBeforeCompile=shader=>{
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute vec4 aBoard;\nvarying vec4 vBoard;').replace('#include <begin_vertex>','#include <begin_vertex>\nvBoard=aBoard;');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
varying vec4 vBoard;
float boardHash(float x){return fract(sin(x*127.1)*43758.5453);}
float boardNoise(float x){float i=floor(x),f=fract(x);return mix(boardHash(i),boardHash(i+1.0),f*f*(3.0-2.0*f));}`).replace('#include <map_fragment>',`#include <map_fragment>
 {
  // vBoard: u, v on the face, the board's seed, its wear.
  vec2 uv=vBoard.xy;float seed=vBoard.z,wear=vBoard.w,grey=dot(diffuseColor.rgb,vec3(.3,.59,.11));
  vec2 corner=vec2(step(.5,fract(seed*7.3)),1.0);float bleach=wear*(.22+.4*smoothstep(.9,.15,length((uv-corner)*vec2(2.0,1.0))));
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(grey)*1.05+.07,bleach);
  float streak=pow(boardNoise(uv.x*64.0+seed*91.0),5.0)*smoothstep(.15,.95,uv.y)*(.15+.5*wear);
  float grime=(1.0-smoothstep(0.0,.2,uv.y))*(.12+.3*wear)*(.6+.4*boardNoise(uv.x*23.0+seed*13.0));
  diffuseColor.rgb*=1.0-.55*streak-grime;
 }`);
 };
 material.customProgramCacheKey=()=>'outdoors-artes-v2';return material;
}

export async function createTrackBranding(data){
 const loader=new THREE.TextureLoader(),[oldStock,game,omp,rtj,eletric,doorDriver,doorPassenger]=await Promise.all([
  loader.loadAsync('./assets/branding/old_stock_preparada_v1.jpg'),
  loader.loadAsync('./assets/abertura/logo_auto_pobre_racing_v2.webp'),
  loader.loadAsync('./assets/branding/patrocinio_omp_v1.webp'),
  loader.loadAsync('./assets/branding/patrocinio_rtj_v1.webp'),
  loader.loadAsync('./assets/branding/patrocinio_eletric_v1.webp'),
  loader.loadAsync('./assets/branding/apoiadores_porta_motorista_v1.jpg'),
  loader.loadAsync('./assets/branding/apoiadores_porta_passageiro_v1.jpg'),
 ]);oldStock.colorSpace=THREE.SRGBColorSpace;oldStock.anisotropy=4;
 const pictures={omp,rtj,eletric,doorDriver,doorPassenger};
 // One group of two merged meshes for every board; userData.billboards counts them (verificar_grid_oldstock.py).
 const root=new THREE.Group();root.name='Outdoors_AutoPobre_OldStock';
 const spots=billboardSpots(data),art=billboardArt(data,spots),map=boardAtlas(data,{oldStock:oldStock.image,game:game.image,...Object.fromEntries(Object.entries(pictures).map(([k,t])=>[k,t.image]))},art.painted);game.dispose();for(const t of Object.values(pictures))t.dispose();
 const probe=new TestCar(data),{fronts,backs}=art,frames=[],faces=[],m=new THREE.Matrix4(),q=new THREE.Quaternion(),Y=new THREE.Vector3(0,1,0),one=new THREE.Vector3(1,1,1),tint=new THREE.Color();
 const cellUv=k=>[(k%2)/2,1-(Math.floor(k/2)+1)/BOARD_ROWS];
 const coloured=(g,color)=>{const n=g.attributes.position.count,rgb=new Float32Array(n*3);tint.setHex(color);for(let i=0;i<n;i++)rgb.set([tint.r,tint.g,tint.b],i*3);g.setAttribute('color',new THREE.BufferAttribute(rgb,3));g.deleteAttribute('uv');return g;};
 spots.forEach((spot,n)=>{
  const {index,p,side,x,y}=spot,f=billboardFormat(data,spot);probe.index=index;const ground=probe.sample(x,y).z;
  // Face the approaching driver, rather than presenting the edge of the sign.
  const fx=-p[7]*.8+p[8]*side*.6,fz=p[8]*.8+p[7]*side*.6;m.compose(new THREE.Vector3(x,ground,-y),q.setFromAxisAngle(Y,Math.atan2(fx,fz)+f.turn),one);
  const frame=f.frame,parts=[];
  // Legs from below the ground up into the backing box's underside (one thick pole on the mid boards), the
  // backing box, and on the bigger boards a catwalk and lamps leaning over the face. The legs stop under the
  // box: thicker than the box (the single pole) or set off its middle, they came out through the faces as a
  // column across the artwork.
  const legTop=f.centre-(f.h+.4)/2+.05;
  for(const a of f.legs){const thick=f.legs.length===1?.46:.22;parts.push(coloured(new THREE.BoxGeometry(thick,legTop+.6,thick).translate(a,(legTop-.6)/2,0),frame));}
  parts.push(coloured(new THREE.BoxGeometry(f.w+.4,f.h+.4,.22).translate(0,f.centre,0),frame));
  if(f.lamps){parts.push(coloured(new THREE.BoxGeometry(f.w*.9,.06,.7).translate(0,f.centre-f.h/2-.26,.42),0x5d6266));
   for(let k=0;k<f.lamps;k++){const a=(k+.5)/f.lamps*f.w-f.w/2;parts.push(coloured(new THREE.BoxGeometry(.05,.05,1.1).rotateX(-.35).translate(a,f.top+.12,.5),0x3b3f42),coloured(new THREE.BoxGeometry(.42,.12,.26).rotateX(.5).translate(a,f.top+.32,1.02),0x2a2d30));}}
  for(const g of parts)frames.push(g.applyMatrix4(m));
  // Front and back faces, each a different design (the back seen from the other straights).
  const wear=f.wear,seed=f.seed;
  for(const [cell,z,turn,s] of [[fronts[n],.12,0,seed],[backs[n],-.12,Math.PI,fract(seed*1.7+.3)]]){
   const g=new THREE.PlaneGeometry(f.w,f.h).rotateY(turn).translate(0,f.centre,z),uv=g.attributes.uv,[u0,v0]=cellUv(cell),local=new Float32Array(uv.count*4);
   for(let i=0;i<uv.count;i++){const u=uv.getX(i),v=uv.getY(i);local.set([u,v,s,wear*(.6+.8*fract(s*9.1))],i*4);uv.setXY(i,u0+.002+u*.496,v0+.002+v*(1/BOARD_ROWS-.004));}
   g.setAttribute('aBoard',new THREE.BufferAttribute(local,4));faces.push(g.applyMatrix4(m));
  }
 });
 if(spots.length){
  const frame=new THREE.Mesh(mergeGeometries(frames,false),new THREE.MeshStandardMaterial({name:'Outdoors_estrutura',vertexColors:true,roughness:.62,metalness:.35}));frame.name='Outdoors_estrutura';frame.castShadow=frame.receiveShadow=true;
  const faceMesh=new THREE.Mesh(mergeGeometries(faces,false),boardFaceMaterial(map));faceMesh.name='Outdoors_artes';faceMesh.receiveShadow=true;
  root.add(frame,faceMesh);frames.forEach(g=>g.dispose());faces.forEach(g=>g.dispose());
 }
 const shown=fronts.map(k=>art.names[k]);root.userData.billboards=spots.length;
 return {root,oldStock,stats:{billboards:spots.length,artworks:new Set(shown).size,designs:art.names,fronts:shown,oldStock:shown.filter(k=>k==='oldstock').length,autoPobre:shown.filter(k=>k==='autopobre').length}};
}
const fract=v=>v-Math.floor(v);

// Painted kerb: 1.2 m blocks (Interlagos yellow/green; circuits from open data give their
// own colours in meta.kerb_colors), worn paint, rubber on the track side and shallow
// rumble ridges. DataTextures keep this usable in Node tests.
// Only the relief and the polish are maps (the colour one is a white texel that keeps the coordinates coming): the two
// colours, the join between them, the wear, the rubber, the seams and the chips are worked out in kerbPatch from the
// kerb's own metres (texel-wide marks read as square blocks or smudges near the camera).
const curbMaps=new Map();
const KERB_PAINT=['#e2b22e','#1a7034'].map(c=>new THREE.Color(c));
function curbTextures(){
 const key='grey';if(curbMaps.has(key))return curbMaps.get(key);
 const w=128,h=512,normal=new Uint8Array(w*h*4),rough=new Uint8Array(w*h*4);
 const hash=(x,y)=>{const v=Math.sin(x*127.1+y*311.7)*43758.5453;return v-Math.floor(v);};
 const noise=(x,y)=>{const ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy,sx=fx*fx*(3-2*fx),sy=fy*fy*(3-2*fy);
  const a=hash(ix%16,iy%64),b=hash((ix+1)%16,iy%64),c=hash(ix%16,(iy+1)%64),d=hash((ix+1)%16,(iy+1)%64);return (a+(b-a)*sx)+((c+(d-c)*sx)-(a+(b-a)*sx))*sy;};
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=(y*w+x)*4,u=x/w;
  const rubber=Math.max(0,1-u/.45)*(.25+.35*noise(x/3,y/9));
  const r=Math.round(255*(.68+.22*noise(x/7,y/7)-rubber*.34));
  rough.set([r,r,r,255],i);
  // Ridge every 0.4 m along the kerb (six per 2.4 m tile), fading toward the outer edge.
  const slope=Math.cos(y/h*Math.PI*2*6)*.55*(1-u*.4),nx=(noise(x/4,y/4)-.5)*.12,len=Math.hypot(nx,slope,1);
  normal[i]=Math.round((nx/len*.5+.5)*255);normal[i+1]=Math.round((-slope/len*.5+.5)*255);normal[i+2]=Math.round((1/len*.5+.5)*255);normal[i+3]=255;
 }
 const make=(data,srgb,w0=w,h0=h)=>{const t=new THREE.DataTexture(data,w0,h0,THREE.RGBAFormat);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=8;if(srgb)t.colorSpace=THREE.SRGBColorSpace;t.needsUpdate=true;return t;};
 const maps={map:make(new Uint8Array([255,255,255,255]),true,1,1),normalMap:make(normal,false),roughnessMap:make(rough,false)};curbMaps.set(key,maps);return maps;
}

// Every 1.2 m block of kerb is its own: the paint older or fresher and a little warmer or cooler, worn through to the
// concrete in its own patches (first where the tyres ride: the track side, the bends, kerbData.x), chipped at its ends,
// with the tyres' black streaks along it and dust on the outer side, all by the kerb's own metres: nothing repeats.
function kerbPatch(shader,paint=KERB_PAINT){
 Object.assign(shader.uniforms,ROAD_WEATHER,{kerbPaintA:{value:paint[0]},kerbPaintB:{value:paint[1]},groundNoiseMap:{value:groundNoiseTexture()}});
 shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute vec2 kerbData;\nvarying vec2 vKerbData;').replace('#include <begin_vertex>','#include <begin_vertex>\nvKerbData=kerbData;');
 shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
varying vec2 vKerbData;uniform float roadWetness;uniform vec3 kerbPaintA,kerbPaintB;
${GROUND_NOISE_GLSL}
float kerbHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}`).replace('#include <map_fragment>',`
float kerbBlock=floor(vMapUv.y*2.0),kerbAlong=fract(vMapUv.y*2.0);
vec2 kerbSeed=vec2(kerbBlock,vKerbData.y);
float kb=kerbHash(kerbSeed+.3),kb2=kerbHash(kerbSeed+5.7),kb3=kerbHash(kerbSeed+9.1);
// The two paints from the kerb's own coordinate (a block of each every 1.2 m): their join blended over a pixel, and a
// dark sawn seam about a centimetre wide at every block's end, both as sharp up close as far off.
float kerbQ=fract(vMapUv.y),kerbSide=kerbQ<.5?-min(kerbQ,.5-kerbQ):min(kerbQ-.5,1.0-kerbQ),kerbStep=max(fwidth(vMapUv.y),1e-6);
float kerbSeam=1.0-.45*(1.0-smoothstep(.0035,.0035+kerbStep*3.6,abs(kerbSide)*2.4))*(1.0-smoothstep(.004,.012,kerbStep*2.4));
// Metres across the kerb (0 at the road) and along the lap. The fields' mip levels take the fine ones to their mean
// once a pixel covers them (a kerb far ahead at a grazing look): MSAA does not filter shading, they would sparkle.
vec2 kp=vec2(vMapUv.x*1.05,vMapUv.y*2.4+vKerbData.y*37.0);float kerbPx=length(fwidth(kp));
vec4 kerbBroad=groundNoise4(kp*vec2(.9,.31)),kerbPatchy=groundNoise4(kp*vec2(4.1,2.7)+3.3),kerbSpeck=groundNoise4(kp*vec2(23.0,17.0)+7.1),kerbGrain=groundNoise4(kp*vec2(71.0,63.0));
vec3 kerbPaint=mix(kerbPaintA,kerbPaintB,smoothstep(-kerbStep,kerbStep,kerbSide))*(.72+.24*kb2)*mix(vec3(1.0),vec3(1.05,1.0,.9),kb3)*(.88+.16*kerbPatchy.g+.1*kerbGrain.g);
// Paint faded by the sun goes chalky, more on the old blocks.
kerbPaint=mix(kerbPaint,vec3(dot(kerbPaint,vec3(.2126,.7152,.0722)))*1.05+.03,.1+.22*kb*kerbBroad.g);
vec3 kerbConcrete=vec3(.215,.205,.188)*(.72+.36*kerbGrain.r+.2*kerbSpeck.g);
float kerbUse=(1.0-smoothstep(.1,.8,vMapUv.x))*(.35+.65*vKerbData.x),kerbRidge=.5+.5*cos(vMapUv.y*37.699);
float kerbField=kerbPatchy.r*.38+kerbBroad.r*.24+kerbSpeck.r*.22+kerbGrain.b*.16+kerbUse*.12+kerbRidge*.035;
float kerbLine=mix(.76,.6,kb3*kb3),kerbWear=smoothstep(kerbLine-.02-kerbPx*.5,kerbLine+.03+kerbPx*.5,kerbField);
diffuseColor.rgb*=mix(kerbPaint,kerbConcrete,kerbWear*.92)*kerbSeam;
float kerbEnd=min(kerbAlong,1.0-kerbAlong)*1.2;
// Chips knocked out of the paint near the block's ends: round flakes of 1-3 cm, each its own place in its cell.
vec2 chipGrid=kp*vec2(26.0,20.0),chipCell=floor(chipGrid),chipAt=(fract(chipGrid)-.5-(vec2(kerbHash(chipCell+kb*31.0+.7),kerbHash(chipCell+kb*31.0+3.3))-.5)*.5)/vec2(26.0,20.0);
float chipR=.006+.01*kerbHash(chipCell+kb*13.0+5.1),kerbFine=1.0-smoothstep(.015,.045,kerbPx);
float kerbChip=mix(.12,step(.8,kerbHash(chipCell+kb*31.0))*(1.0-smoothstep(chipR-kerbPx*.7,chipR+kerbPx*.7,length(chipAt))),kerbFine)*(1.0-smoothstep(.04,.14+kerbPx,kerbEnd))*step(.35,kb2);
diffuseColor.rgb=mix(diffuseColor.rgb,kerbConcrete*.8,kerbChip*.7);
// Rubber: the streaks of the tyres that rode it, thin lines along the kerb that start and stop, over a film that is
// heavier where the track bends, and all of it thicker on the ridges' tops.
float kerbStreak=smoothstep(.52,.78,groundNoise4(vec2(kp.x*13.0,kp.y*.21)+kerbSeed.y).r*.62+groundNoise4(vec2(kp.x*37.0,kp.y*.35)).g*.38)*smoothstep(.3,.6,groundNoise4(vec2(kp.y*.07,kp.x*.7+4.0)).b);
float kerbFilm=smoothstep(.35,.75,kerbBroad.b*.6+kerbPatchy.b*.4)*.45;
float kerbRubber=clamp((kerbStreak*(.4+.6*vKerbData.x)+kerbFilm*(.25+.75*vKerbData.x))*(1.0-smoothstep(.35,1.0,vMapUv.x))*(.75+.4*kerbRidge),0.0,.85);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.032,.03,.028)*(.8+.4*kerbGrain.r),kerbRubber*.85);
// Dust and grit from the verge on the outer side and in the ridges' feet.
float kerbDust=clamp(smoothstep(.45,1.0,vMapUv.x+(kerbPatchy.a-.5)*.5)*smoothstep(.25,.7,kerbBroad.a)*(.5+.5*kerbSpeck.b)+(1.0-kerbRidge)*.12*kerbSpeck.a,0.0,.8);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.17,.14,.1)*(.8+.4*kerbGrain.a),kerbDust*.6);
// Wet paint: a little darker and glassy (wet kerbs are as slippery as they look).
diffuseColor.rgb*=1.0-.3*roadWetness;
`).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
roughnessFactor=clamp(roughnessFactor-kerbRubber*.18+kerbWear*.12+kerbDust*.08,.35,1.0);
roughnessFactor=mix(roughnessFactor,.12+kerbWear*.15,roadWetness);`);
 carShadowPatch(shader);
}

export function createCurbs(data,{quality='alto'}={}){
 const root=new THREE.Group();root.name='Zebras_circuito_completo';
 const probe=new TestCar(data),profile=[[0,.02],[.48,.065],[1.05,.02]],L=data.meta.reconstructed_xy_m;
 const maps=curbTextures(),paint=(data.meta.kerb_colors??['#e2b22e','#1a7034']).map(c=>new THREE.Color(c)),material=new THREE.MeshStandardMaterial({name:'Zebra_pintada',map:maps.map,normalMap:maps.normalMap,roughnessMap:maps.roughnessMap,normalScale:new THREE.Vector2(.6,.6),roughness:.88,metalness:0,side:THREE.DoubleSide});
 material.detailNormalMap=maps.normalMap;material.detailRoughnessMap=maps.roughnessMap;
 // Each block weathered on its own; the cars' crisp shadows fall on the kerbs too (car-shadow.js).
 material.onBeforeCompile=shader=>kerbPatch(shader,paint);material.customProgramCacheKey=()=>'kerb-blocks-car-shadow-v5';
 root.userData.setQuality=value=>{
  const detail=TRACK_DETAIL[trackQuality(value)];
  const normal=detail.shader?maps.normalMap:null;
  if(material.normalMap!==normal){material.normalMap=normal;material.roughnessMap=detail.shader?maps.roughnessMap:null;material.needsUpdate=true;}
  material.normalScale.setScalar(detail.normal);
  for(const map of Object.values(maps))if(map.anisotropy!==Math.min(detail.anisotropy,8)){map.anisotropy=Math.min(detail.anisotropy,8);map.needsUpdate=true;}
 };
 root.userData.setQuality(quality);
 function vertex(p,index,side,[width,height]){
  const offset=side*(p[4]/2+width),x=p[1]-p[8]*offset,y=p[2]+p[7]*offset;
  probe.index=index;return [x,probe.sample(x,y).z+height,-y];
 }
 // How much the track bends round a sample (0 straight .. 1 a hairpin): rubber on the kerb.
 const n=data.samples.length,bendAt=i=>{const a=data.samples[(i-18+n)%n],b=data.samples[(i+18)%n];return clamp(Math.abs(wrap(Math.atan2(b[8],b[7])-Math.atan2(a[8],a[7])))*1.2,0,1);};
 for(const side of [-1,1]){
  const positions=[],uvs=[],wear=[];
  for(let i=0;i<n;i++){
   const j=(i+1)%n,p=data.samples[i],q=data.samples[j];
   const lane=pitLane(data,p[0]);if(side===1&&lane&&(lane.entry||lane.exit))continue;
   // Nor across a branch road's mouth (data.branches): its asphalt runs on past the lap's edge there.
   if(inBranchGap(data,p[0],side))continue;
   // Surveyed circuits flag the kerbs seen on the orthophoto, per side (13 right, 14 left).
   const flag=side<0?13:14;if(p.length>flag&&!(p[flag]&&q[flag]))continue;
   const a=profile.map(v=>vertex(p,i,side,v)),b=profile.map(v=>vertex(q,j,side,v)),va=p[0]/2.4,vb=(j?q[0]:L)/2.4,u=[0,.46,1],ba=bendAt(i),bb=bendAt(j),k0=side<0?0:1;
   for(let k=0;k<2;k++){
    positions.push(...a[k],...b[k],...a[k+1],...b[k],...b[k+1],...a[k+1]);
    uvs.push(u[k],va,u[k],vb,u[k+1],va,u[k],vb,u[k+1],vb,u[k+1],va);
    wear.push(ba,k0,bb,k0,ba,k0,bb,k0,bb,k0,ba,k0);
   }
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));g.setAttribute('kerbData',new THREE.Float32BufferAttribute(wear,2));g.computeVertexNormals();
  const m=new THREE.Mesh(g,material);m.receiveShadow=true;m.name=side<0?'Zebra_direita':'Zebra_esquerda';root.add(m);
 }
 // A branch road's kerbs (data.branches: kerb_right / kerb_left per station), one more strip in the same paint, where its
 // edge is clear of the lap's asphalt (the lap's own kerbs where the two run together).
 const branchKerbs=createBranchKerbs(data,profile);
 if(branchKerbs){const m=new THREE.Mesh(branchKerbs,material);m.receiveShadow=true;m.name='Zebra_ramal';root.add(m);}
 return root;
}
function createBranchKerbs(data,profile){
 const positions=[],uvs=[],wear=[];
 for(const B of branchLayouts(data)){
  const st=B.stations,n=st.length,offset=branchRoadOffset(data);
  const bendAt=i=>{const a=st[Math.max(0,i-18)],b=st[Math.min(n-1,i+18)];return clamp(Math.abs(wrap(Math.atan2(b.ty,b.tx)-Math.atan2(a.ty,a.tx)))*1.2,0,1);};
  for(const k of [-1,1]){
   // k: the kerb's side of the branch (1 left).
   const vertex=(r,[width,height])=>{const d=k*(r.w/2+width);return [r.x+r.lx*d,stationZ(r,d)+.055+height,-(r.y+r.ly*d)];};
   for(let i=0;i+1<n;i++){
    const p=st[i],q=st[i+1];if(!branchKerbSegment(B,i,k))continue;
    const a=profile.map(v=>vertex(p,v)),b=profile.map(v=>vertex(q,v)),va=(offset+p.s)/2.4,vb=(offset+q.s)/2.4,u=[0,.46,1],ba=bendAt(i),bb=bendAt(i+1),k0=k<0?0:1;
    for(let j=0;j<2;j++){
     // Wound as the lap's, mirrored on the left.
     if(k>0)positions.push(...a[j],...b[j],...a[j+1],...b[j],...b[j+1],...a[j+1]);else positions.push(...a[j],...a[j+1],...b[j],...b[j],...a[j+1],...b[j+1]);
     if(k>0)uvs.push(u[j],va,u[j],vb,u[j+1],va,u[j],vb,u[j+1],vb,u[j+1],va);else uvs.push(u[j],va,u[j+1],va,u[j],vb,u[j],vb,u[j+1],va,u[j+1],vb);
     if(k>0)wear.push(ba,k0,bb,k0,ba,k0,bb,k0,bb,k0,ba,k0);else wear.push(ba,k0,ba,k0,bb,k0,bb,k0,ba,k0,bb,k0);
    }
   }
  }
 }
 if(!positions.length)return null;
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));g.setAttribute('kerbData',new THREE.Float32BufferAttribute(wear,2));g.computeVertexNormals();
 return g;
}

// Each rendered strip is independent: no faces or posts bridge the run-off gaps.
export function createGuardrails(data,{quality='alto'}={}){
 // A street circuit (Floripa) is closed by concrete blocks and catch fences instead of steel rails.
 if(data.meta.barrier==='street')return createStreetWalls(data,{quality});
 const root=new THREE.Group(),closed=data.meta.id==='curvelo';root.name=closed?'Guardrail_circuito_completo':'Guardrails_trechos_Interlagos';
 const positions=[],uvs=[],indices=[],postPoints=[],reflectorPoints=[],L=data.meta.reconstructed_xy_m;
 const profile=[[.34,0],[.44,.10],[.56,0],[.68,.10],[.8,0],[.91,.06]];
 const metal=new THREE.MeshStandardMaterial({name:'Aco_galvanizado',color:0x7b7e7d,metalness:.45,roughness:.6,side:THREE.DoubleSide});
 // (Dull zinc is a mostly matt grey: more metallic than this, the half of the lap where the beam's face is in its own shade
 // had a black band along it, darker than its posts; much paler, the half in the sun is a white one.)
 const railMetal=metal.clone();railMetal.name='Guardrail_galvanizado';railMetal.color.set(0x9b9e9d);railMetal.metalness=.3;
 railMetal.onBeforeCompile=shader=>{
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 vRailUv;');
  shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvRailUv=uv;');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
varying vec2 vRailUv;float railWorn;
float railBell(float x){return exp(-x*x);}
float railHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float railNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(railHash(i),railHash(i+vec2(1.0,0.0)),f.x),mix(railHash(i+vec2(0.0,1.0)),railHash(i+1.0),f.x),f.y);}`);
  shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
// Four-metre pressed panels that have stood in the weather for years: the valleys of the wave in their own shade, the
// lap of one panel over the next with its eight bolts, zinc gone dull in clouds and rain streaks, rust where the laps
// hold water, tyre black and scrapes where cars have leaned on it. (The clean pale steel mirrored the sky's blue.)
float railAlong=vRailUv.x*4.0,railUp=vRailUv.y,railLap=(fract(vRailUv.x+.5)-.5)*4.0,railPx=max(fwidth(railAlong),.004);
float railValley=railBell((railUp-.386)*13.0)+railBell((railUp-.807)*13.0)+railBell(railUp*11.0);
float railSeam=(1.0-smoothstep(.004,.004+railPx,abs(railLap)))*min(1.0,.012/railPx+.25);
diffuseColor.rgb*=1.0-.2*min(1.0,railValley)-.5*railSeam;railWorn=.55;
#if ROAD_DETAIL == 0
diffuseColor.rgb*=.8;
#else
float railCloud=railNoise(vec2(railAlong*.55,railUp*2.0)),railStreak=railNoise(vec2(railAlong*9.0,railUp*1.3+4.0));
float railNear=1.0-smoothstep(.02,.09,railPx);
diffuseColor.rgb*=mix(.84,1.12,railCloud)*(1.0-.16*railNear*railStreak);
float railRust=smoothstep(.5,.85,railNoise(vec2(railAlong*5.0+3.0,railUp*4.0)))*(.75*exp(-abs(railLap)*7.0)+.22*step(.55,railCloud)*(1.0-smoothstep(.0,.3,railUp)));
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.16,.075,.035),railRust);
float railHit=smoothstep(.66,.84,railNoise(vec2(railAlong*.16,2.7)))*smoothstep(.35,.8,railNoise(vec2(railAlong*.7,railUp*11.0)))*(1.0-railValley*.8);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.035),clamp(railHit,0.0,1.0)*.6);
vec2 railBolt=vec2(abs(railLap)-.1,(fract(railUp*4.0)-.5)*.1425);
diffuseColor.rgb*=1.0-.55*(1.0-smoothstep(.011,.019,length(railBolt)))*railNear+.35*(1.0-smoothstep(.006,.011,length(railBolt+vec2(.004,-.005))))*railNear;
railWorn=clamp(.25+.5*railCloud+railRust+railHit*.5,0.0,1.0);
#endif
`).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
roughnessFactor=mix(.4,.8,railWorn);`).replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
metalnessFactor*=1.0-.65*railWorn;`).replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
// The sky's light knows no ground: what the sunlit road and verge a metre away throw back on the beam, most of the light
// its shaded side has (more of it than they would, the fill of the sky being thin here). It goes with the sun: a plain lift
// made the rail glow at night.
reflectedLight.indirectDiffuse+=directionalLights[0].color*max(dot(directionalLights[0].direction,viewMatrix[1].xyz),0.0)*vec3(.31,.315,.32)*BRDF_Lambert(material.diffuseContribution);
#endif`);
 };
 railMetal.customProgramCacheKey=()=>`galvanized-rail-v5-${railMetal.defines.ROAD_DETAIL}`;
 let segments=0,coverage=0,sections=0;
 for(const side of [-1,1])for(const {from,to,stations} of barrierLines(data)[side]){
  coverage+=to-from;sections++;const base=positions.length/3,last=stations.length-1;
  // The rail bends at every track sample (barrierLines, shared with the banners hung on it: every 4 m it was a
  // polygon in the corners, the banners a finer one of their own a hand off it or through it).
  for(let i=0;i<=last;i++){
   const {s,node,p,x,y,z:ground,ox,oy}=stations[i];
   for(const [height,ridge] of profile){positions.push(x-ox*ridge,ground+height,-(y-oy*ridge));uvs.push(s/4,(height-.34)/.57);}
   // Posts every 4 m as before (even samples and the section's ends), reaching 1.1 m into the ground, so they meet it
   // where a bank beside the road was cut back; behind the beam and just under its top edge, as they are bolted (on the
   // beam's own line they stood in front of it like fence pales).
   if(node===undefined?!(to===L&&i===last):node%2===0)postPoints.push({x:x+ox*.1,y:ground-.13,z:-(y+oy*.1),heading:Math.atan2(p[8],p[7])});
   if(i>0){segments++;for(let j=0;j<profile.length-1;j++){const k=base+(i-1)*profile.length+j,b=k+profile.length;indices.push(k,b,k+1,b,b+1,k+1);}}
  }
  // Amber catchlights repeat every 14 m on actual guardrail strips only. No posts are
  // introduced on the road/runoff: two instanced draws provide peripheral speed cues. On the rail's own line (where
  // a hairpin's fold was cut off, the offset of the centreline stands metres off the rail).
  for(let s=Math.ceil((from+2)/14)*14;s<to-2;s+=14){
   const {x,y,z,ox,oy}=barrierAt(stations,s);
   reflectorPoints.push({x:x-ox*.13,y:z+.91,z:-(y-oy*.13),heading:Math.atan2(-oy*side,-ox*side)});
  }
 }
 const posts=new THREE.InstancedMesh(new THREE.BoxGeometry(.12,2,.14),metal,postPoints.length),matrix=new THREE.Matrix4(),q=new THREE.Quaternion(),scale=new THREE.Vector3(1,1,1);
 postPoints.forEach((p,i)=>{q.setFromAxisAngle(new THREE.Vector3(0,1,0),p.heading);matrix.compose(new THREE.Vector3(p.x,p.y,p.z),q,scale);posts.setMatrixAt(i,matrix);});
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));geometry.setIndex(indices);geometry.computeVertexNormals();geometry.computeBoundingSphere();
 const rails=new THREE.Mesh(geometry,railMetal);rails.name=closed?'Guardrail_continuo':'Guardrail_por_trechos';rails.castShadow=rails.receiveShadow=true;posts.name='Postes_guardrail';posts.castShadow=posts.receiveShadow=true;posts.computeBoundingSphere();root.add(rails,posts);
 const reflectorMaterial=new THREE.MeshStandardMaterial({name:'Refletor_ambar',color:0xffba54,emissive:0xff920a,emissiveIntensity:.1,roughness:.23,metalness:.18});
 const reflectorBacking=new THREE.MeshStandardMaterial({color:0xe3e0d2,roughness:.64});
 const reflectors=new THREE.InstancedMesh(new THREE.BoxGeometry(.105,.19,.038),reflectorMaterial,reflectorPoints.length);
 const backing=new THREE.InstancedMesh(new THREE.BoxGeometry(.16,.26,.033),reflectorBacking,reflectorPoints.length);
 reflectors.name='Refletores_velocidade';backing.name='Suportes_refletores';
 // Even slots first keep medium-quality spacing uniform across the entire circuit.
 const ordered=[...reflectorPoints.filter((_,i)=>i%2===0),...reflectorPoints.filter((_,i)=>i%2)];
 ordered.forEach((p,i)=>{
  q.setFromAxisAngle(new THREE.Vector3(0,1,0),p.heading);matrix.compose(new THREE.Vector3(p.x,p.y,p.z),q,scale);backing.setMatrixAt(i,matrix);
  matrix.compose(new THREE.Vector3(p.x+Math.sin(p.heading)*.027,p.y,p.z+Math.cos(p.heading)*.027),q,scale);reflectors.setMatrixAt(i,matrix);
 });
 reflectors.computeBoundingSphere();backing.computeBoundingSphere();root.add(backing,reflectors);
 const stats={sides:2,closed,segments,sections,coverageMetres:coverage,coverageRatio:coverage/(L*2),clearance:GUARDRAIL_CLEARANCE,reflectors:0};
 function setQuality(value){
  const level=trackQuality(value),detail=TRACK_DETAIL[level];
  if(railMetal.defines?.ROAD_DETAIL!==detail.shader){railMetal.defines={...railMetal.defines,ROAD_DETAIL:detail.shader};railMetal.needsUpdate=true;}
  stats.reflectors=Math.ceil(reflectorPoints.length*detail.reflectors);stats.quality=level;
  reflectors.count=backing.count=stats.reflectors;reflectors.visible=backing.visible=stats.reflectors>0;
 }
 root.userData.setQuality=setQuality;setQuality(quality);
 return {root,rails,setQuality,stats};
}

// Braking and concrete zones along the lap: [from, to] in metres. A zone across the
// timing line is split in two, each half reaching past the seam (the closing triangles run
// to s = L + 2; pit lanes use s from 6000, far from any zone).
function brakeZones(data){return data.meta.brake_zones??(data.meta.id==='curvelo'?[[135,280],[760,960]]:[[160,345],[1380,1590],[2320,2460],[2950,3160]]);}
function concreteZones(data){return (data.meta.surface_zones??[]).filter(z=>z.kind==='concreto').map(z=>[z.from,z.to]);}
// One asphalt on every circuit made them read as the same track: each road has its own age. tone and
// tint lift the aggregate (old asphalt greys, a new one is near black), tar shifts how much of the lap
// has sealed cracks (-.3 a new road .. +.1 an old one), repair is the share of 47 m stretches patched, coarse how
// open its aggregate stands (a worn road's stones out of the bitumen) and dust the earth blown over its edges
// (linear: the red ground of Paraná and Goiás, a city street's dark gutter grime).
// Game art from each venue's history (circuits.js), not measurements; meta.asphalt overrides it.
const DUST={clay:[.2,.155,.11],red:[.21,.125,.075],pale:[.22,.19,.14],street:[.06,.056,.05]};
export const ASPHALT_PROFILES=Object.freeze({
 interlagos:{tone:1,tint:[1,1,1],tar:0,repair:.21,coarse:1,dust:DUST.clay},
 chapeco:{tone:.8,tint:[.99,.995,1.01],tar:-.3,repair:.03,coarse:.8,dust:DUST.red},
 goiania:{tone:.9,tint:[1,1,1],tar:-.14,repair:.08,coarse:.9,dust:DUST.red},
 brasilia:{tone:.88,tint:[1,1,1.01],tar:-.16,repair:.06,coarse:.85,dust:DUST.red},
 cascavel:{tone:1.1,tint:[1.03,1,.965],tar:.05,repair:.26,coarse:1.15,dust:DUST.red},
 piracicaba:{tone:1.14,tint:[1.015,1,.975],tar:.1,repair:.3,coarse:1.25,dust:DUST.red},
 curvelo:{tone:1.08,tint:[1.02,1,.97],tar:.04,repair:.24,coarse:1.1,dust:DUST.pale},
 guaratiba:{tone:.82,tint:[.99,1,1.01],tar:-.3,repair:.03,coarse:.8,dust:DUST.pale},
 velocitta:{tone:.92,tint:[1,1,1],tar:-.12,repair:.08,coarse:.9,dust:DUST.red},
 chapada:{tone:.98,tint:[1.01,1,.985],tar:-.05,repair:.12,coarse:1.05,dust:DUST.red},
 floripa:{tone:.86,tint:[1,1,1.005],tar:.07,repair:.36,coarse:.9,dust:DUST.street},
 minhocao:{tone:.94,tint:[1.005,1,.99],tar:.1,repair:.4,coarse:1,dust:DUST.street},
 pampulha:{tone:.9,tint:[1,1,1],tar:.06,repair:.32,coarse:.95,dust:DUST.street}
});
export function asphaltProfile(data){return {...ASPHALT_PROFILES.interlagos,...(ASPHALT_PROFILES[placeOf(data.meta?.id)]??{}),...(data.meta?.asphalt??{})};}
// The road's mean colour (linear albedo) and the dust on it, for the ground beside it too (landscape.js).
const ASPHALT_GREY=[.106,.1065,.1075];
export function asphaltTone(data){const a=asphaltProfile(data);return {color:a.tint.map((v,i)=>v*a.tone*ASPHALT_GREY[i]),dust:a.dust};}
const glsl=v=>Number(v).toFixed(4),glsl3=v=>`vec3(${v.map(glsl).join(',')})`;
// The packed aggregate (scripts/gerar_chao.py: brightness over its mean, slope x and y) and its tile in metres.
export const ASPHALT_FILE='asfalto_v4.jpg',ASPHALT_TEXELS=1024;
function zoneSum(zones,fn,L){
 const parts=[];for(let [a,b] of zones){a=((a%L)+L)%L;b=((b%L)+L)%L;if(a<=b)parts.push([a,b]);else{parts.push([a,L+40]);parts.push([-40,b]);}}
 return parts.map(([a,b])=>`${fn}(s,${a.toFixed(1)},${b.toFixed(1)})`).join('+')||'0.0';
}
// Curvelo's service lane is laid over the lap's asphalt where it leaves it and where it comes back (pit-lane.js pitLane,
// drawn by pitstop.js): there it is drawn as the lap is, in the lap's own metres, and no earth lies on an edge that has
// road beside it (roadBeside): the lane's two dusty edges ran across the lap as tan wedges, cut square at its ends.
const LANE_OVER_LAP=`float roadBeside=0.0,laneU=mod(s+150.0,1250.0);
if(laneU<300.0){
 float middle=${CURVELO_PIT.offset.toFixed(1)}*smoothstep(0.0,80.0,laneU)*(1.0-smoothstep(220.0,300.0,laneU));bool lane=width<7.0;
 if(lane&&abs(d+middle)<7.0){d+=middle;width=14.0;lane=false;}
 if(lane)roadBeside=1.0-smoothstep(7.0,9.0,abs(middle+sign(d)*${CURVELO_PIT.halfWidth.toFixed(1)}));
 else if(d>0.0)roadBeside=smoothstep(5.0,7.0,middle+${CURVELO_PIT.halfWidth.toFixed(1)})*(1.0-smoothstep(7.0,9.0,middle-${CURVELO_PIT.halfWidth.toFixed(1)}));
}
`;
// Metres throughout: the road detail stays attached to the measured surface.
// These wear patterns are game art, not surveyed marks of the real circuit.
export async function createTrackSurface(renderer,data,{quality='alto'}={}){
 const texture=await new THREE.TextureLoader().loadAsync(`./assets/texturas/${ASPHALT_FILE}`);
 const maxAnisotropy=renderer.capabilities.getMaxAnisotropy(),anisotropy=Math.min(TRACK_DETAIL[trackQuality(quality)].anisotropy,maxAnisotropy);
 texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.anisotropy=anisotropy;texture.minFilter=THREE.LinearMipmapLinearFilter;
 const asphalt=asphaltProfile(data),L=data.meta.reconstructed_xy_m,material=new THREE.MeshStandardMaterial({name:'Asfalto_PBR_circuito_v5',map:texture,roughness:1,metalness:0});
 const materials=new Set([material]);
 // The shader sets the asphalt's tone from the scanned aggregate.
 material.color.setRGB(1,1,1);
 const roadAnisotropy={value:anisotropy},roadBump={value:TRACK_DETAIL[trackQuality(quality)].normal},roadMotion={value:new THREE.Vector3()},roadPace={value:0};
 material.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,ROAD_WEATHER,{groundNoiseMap:{value:groundNoiseTexture()},roadAnisotropy,roadBump,roadMotion,roadPace});
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute vec4 roadData;\nvarying vec4 vRoad;');
  shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvRoad=roadData;');
  // (after the map's own declaration, which stonesAt reads)
  shader.fragmentShader=shader.fragmentShader.replace('#include <map_pars_fragment>',`#include <map_pars_fragment>
varying vec4 vRoad;uniform float roadWetness,roadRain,roadTime,roadAnisotropy,roadBump,roadPace;uniform vec3 roadMotion;
${GROUND_NOISE_GLSL}
float roadHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float roadNoise(vec2 p){return groundNoise(p);}
${TILE_VARIANT_GLSL}// One reading of the packed aggregate, turned: x its brightness over the mean less one, yz its slope along the world's
// x and z (turned back).
vec3 stonesAt(vec2 uv,vec2 dx,vec2 dy,vec4 turn){mat2 r=mat2(turn.x,turn.y,-turn.y,turn.x);vec3 t=textureGrad(map,r*uv+turn.zw,r*dx,r*dy).rgb;return vec3(4.0*t.r*t.r-1.0,(t.gb*2.0-1.0)*r);}
float brakeZone(float s,float a,float b){return smoothstep(a,a+25.0,s)*(1.0-smoothstep(b-15.0,b,s));}
float slabZone(float s,float a,float b){return smoothstep(a,a+4.0,s)*(1.0-smoothstep(b-4.0,b,s));}
float brakeAt(float s){return clamp(${zoneSum(brakeZones(data),'brakeZone',L)},0.0,1.0);}
// A line of this width (metres) at this distance from its middle: thinner than a pixel (px) it
// fades out instead of growing to a pixel's width.
float roadLine(float dist,float width,float px){return (1.0-smoothstep(width*.5,width*.5+px,dist))*clamp(width/max(px,1e-5),0.0,1.0);}
// Old tyre marks: a car's two tracks (1.56 m apart, each a tyre's 22-28 cm) left where it braked
// hard or slid, 10-27 m long, faint, with soft ends. Each 7 m of the lap may start a pair, most of
// them in the braking zones; a fragment looks at the pairs started in its stretch and the three
// before it, so a pair ends (faded out) inside those 28 m: never cut square where its stretch drops
// out of the window. On straights a pair runs straight (a slight drift); only where the road bends
// (bendK, -1..1) does it curl out toward the exit, by at most 1.5 m.
float oldMarks(float s,float d,float path,float bendK,float px){
 if(abs(d-path)>5.4)return 0.0;
 float dark=0.0,cell=floor(s/7.0);
 for(int k=0;k<4;k++){
  float c=cell-float(k);
  if(roadHash(vec2(c,13.7))>.1+.55*brakeAt(c*7.0+3.5))continue;
  float t0=roadHash(vec2(c,4.1))*7.0,t=s-c*7.0-t0,len=min(10.0+roadHash(vec2(c,8.3))*22.0,27.5-t0);
  if(t<0.0||t>len)continue;
  float center=path+(roadHash(vec2(c,2.9))-.5)*3.0+(roadHash(vec2(c,6.2))-.5)*.04*t-bendK*(.4+.6*roadHash(vec2(c,9.4)))*min(.0015*t*t,1.5);
  float across=abs(abs(d-center)-.78),w=.22+.06*roadHash(vec2(c,1.3));
  float tyre=1.0-smoothstep(w*.5-.05,w*.5+px,across);
  // Tread grooves along the mark, and rubber laid unevenly along it.
  float tread=.78+.22*roadNoise(vec2(across*36.0,t*.5+c))*(1.0-smoothstep(.01,.03,px));
  float fade=smoothstep(0.0,3.5,t)*(1.0-smoothstep(.45,1.0,t/len))*(.55+.45*roadNoise(vec2(t*.3,c*1.7)));
  dark=max(dark,tyre*tread*fade*(.14+.16*roadHash(vec2(c,5.5))));
 }
 return dark;
}
// Launch marks on the grid (race-roster.js gridSlot): from each slot's rear wheels, short dark
// pairs straight ahead where the cars spun their tyres at the start. back: metres before the line.
float launchMarks(float back,float d,float px){
 if(back<-2.0||back>86.0)return 0.0;
 float dark=0.0,row0=floor((back-13.4)/8.0);
 for(int k=0;k<2;k++){
  float row=row0+float(k);if(row<0.0||row>7.0)continue;
  for(int side=0;side<2;side++){
   float slot=row*2.0+float(side),lane=side==1?2.2:-2.2;
   float t=12.0+row*8.0+float(side)*2.0+1.4-back,len=3.0+roadHash(vec2(slot,3.7))*6.0;
   if(t<0.0||t>len)continue;
   float across=abs(abs(d-lane-(roadHash(vec2(slot,1.9))-.5)*.25)-.78);
   float tyre=1.0-smoothstep(.1,.13+px,across);
   dark=max(dark,tyre*pow(1.0-t/len,1.4)*(.18+.22*roadHash(vec2(slot,8.1)))*(.7+.3*roadNoise(vec2(across*30.0,t*2.0+slot))));
  }
 }
 return dark;
}
// Crack sealant: black tar run into the cracks of older stretches. The cracks are the edges of
// warped cells drawn long along the lap (6 m x 1.8 m), so they run mostly across and along the
// road with short branches, broken where the noise drops them (about two thirds); 0.6-2.5 cm wide.
float crackSeal(vec2 road,float px){
 vec2 warp=vec2(roadNoise(road*vec2(.5,1.4)+4.1),roadNoise(road*vec2(.7,1.0)+9.3))-.5;
 vec2 q=(road+warp*vec2(1.1,.3))/vec2(6.0,1.8),cell=floor(q),f=fract(q);
 float f1=8.0,f2=8.0;
 for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
  vec2 o=vec2(float(i),float(j)),h=vec2(roadHash(cell+o+.17),roadHash(cell+o+3.71));
  float dist=length((o+.2+.6*h-f)*vec2(6.0,1.8));
  if(dist<f1){f2=f1;f1=dist;}else if(dist<f2)f2=dist;
 }
 float edge=(f2-f1)*.5,width=mix(.006,.025,pow(roadNoise(road*vec2(.6,2.2)+1.3),1.5));
 float broken=smoothstep(.52,.62,roadNoise(road*vec2(.32,.9)+6.6));
 return roadLine(edge,width,px)*broken;
}
`);
  shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
float d=vRoad.x, s=vRoad.y, width=vRoad.z;
${data.meta.id==='curvelo'?LANE_OVER_LAP:''}vec2 road=vec2(s,d),ground=vMapUv*2.0;
float viewDist=length(vViewPosition);
// Speed cue (setMotion): with the ground running past the camera, the lookups near it widen along
// the way it runs (roadMotion.xy, in map units) and the coarse grain is drawn stretched along the lap.
float motionNear=roadMotion.z*(1.0-smoothstep(6.0,28.0,viewDist));
vec2 footX=dFdx(vMapUv),footY=dFdy(vMapUv),blurX=footX,blurY=footY;
float footDet=footX.x*footY.y-footX.y*footY.x;
if(motionNear>.001&&abs(footDet)>1e-12){
 // The screen direction the streak runs in, so the footprint grows along it and keeps its width across.
 vec2 streak=roadMotion.xy*motionNear,toScreen=vec2(streak.x*footY.y-streak.y*footY.x,footX.x*streak.y-footX.y*streak.x)/footDet;
 vec2 dir=toScreen/max(length(toScreen),1e-6);
 blurX=(footX*dir.x+footY*dir.y)*(1.0+motionNear)+streak;blurY=(footY*dir.x-footX*dir.y)*(1.0+motionNear*2.0);
}
// Patchiness at 4, 15 and 60 m in track coordinates; their spare channels warp the aggregate, pick its variants and
// make the roughness wander.
vec4 broadA=groundNoise4(road*vec2(.25,.34)+vec2(3.7,1.1)),broadB=groundNoise4(road*vec2(.067,.12)+vec2(8.2,5.3)),broadC=groundNoise4(vec2(s*.0167,d*.05)+vec2(1.3,7.9));
float trackMacro=(.95+.1*broadA.r)*(.93+.14*broadB.r)*(.92+.16*broadC.r);
// How many texels of the aggregate fall in a pixel (levels of its mip chain, as the anisotropic filter picks them):
// the stones are read at their own size as long as the screen can show them (about 12 m ahead of a car behind the
// player's), and past that a second reading at 4.7 times the size takes over, so the road keeps a fine texture on the
// screen at any distance and at speed, instead of going to a flat grey; it fades out in turn before it could shimmer.
vec2 texelX=footX*${ASPHALT_TEXELS}.0,texelY=footY*${ASPHALT_TEXELS}.0;
float major=max(length(texelX),length(texelY)),minor=min(length(texelX),length(texelY)),stoneLod=log2(max(max(major/roadAnisotropy,minor),1e-3)),coarseLod=stoneLod-2.23;
float coarseM=smoothstep(.2,2.2,stoneLod)*(1.0-.75*smoothstep(3.0,5.5,coarseLod));
// With the ground running past the camera (roadPace, the camera's speed) the millimetric stones blend into a flat grey, in
// the film's smear as in a real shutter: near it too the coarse reading takes over then, stronger, and the smear draws
// it out into the streaks the eye reads the speed by.
float paceM=roadPace*(1.0-smoothstep(18.0,45.0,viewDist));coarseM=max(coarseM,paceM*.9);
// A slow warp (a metre or so over 15-60 m, a few per cent of stretch) keeps the 2 m tile from lining up.
vec2 stoneUv=vMapUv+(vec2(broadC.g,broadB.g)-.5)*vec2(1.6,.8),coarseUv=vMapUv*.213+.31;
vec3 stones=vec3(0.0),coarse=vec3(0.0);
#if ROAD_DETAIL == 1
// The light build reads one of the variants, the border between two broken up by a finer field.
stones=stonesAt(stoneUv,blurX,blurY,tileVariant(floor(fract(broadA.b*2.7+(broadA.g-.5)*.2)*8.0)));
#elif ROAD_DETAIL > 1
// Each reading takes a random offset and turn from a noise over the road, and two of them cross-fade where it changes,
// keeping the contrast. The noise is folded (fract) so the eight variants come up about equally often; variant 8 is
// variant 0 again, so the fold leaves no seam.
float stoneK=fract(broadA.b*2.7)*8.0,stoneI=floor(stoneK),stoneF=fract(stoneK);
float stoneB=smoothstep(.2,.8,stoneF),stoneA=1.0-stoneB;
stones=(stonesAt(stoneUv,blurX,blurY,tileVariant(stoneI))*stoneA+stonesAt(stoneUv,blurX,blurY,tileVariant(mod(stoneI+1.0,8.0)))*stoneB)/sqrt(stoneA*stoneA+stoneB*stoneB);
#else
stones=stonesAt(stoneUv,blurX,blurY,${TILE_VARIANTS[0]});
#endif
if(coarseM>.004)coarse=stonesAt(coarseUv,blurX*.213,blurY*.213,${TILE_VARIANTS[3]});
// The same stones drawn twelve times longer along the lap, softer: streaks where the road runs past.
vec2 streakUv=vec2(d*.1065,s*.0089)+vec2(.37,.11),streakDx=dFdx(streakUv),streakDy=dFdy(streakUv);
if(motionNear>.001){
 vec3 drawn=stonesAt(streakUv,streakDx,streakDy,vec4(1.0,0.0,0.0,0.0));
 coarse=mix(coarse,vec3(drawn.x*1.1,0.0,0.0),motionNear*.7);coarseM=max(coarseM,motionNear*.8);
}
// The stones by the camera at full contrast. A mip level flattens them: it is given back as the footprint grows, by no
// more than a fifth (more read as salt and pepper in mid distance).
float grain=stones.x*min(1.02*exp2(max(stoneLod,0.0)*.28),1.22)*(1.0-.4*coarseM)+coarse.x*(.8+.75*paceM)*min(exp2(max(coarseLod,0.0)*.28),1.5)*coarseM;
grain*=${glsl(asphalt.coarse)};
// Broad mottling survives speed; fade subpixel detail to prevent shimmering.
float detailFade=1.0-smoothstep(.08,.45,length(fwidth(vMapUv*3.4)));
// Lanes of different age along the lap (resurfacing), and gentle patchiness.
float laneAge=roadNoise(vec2(s*.0032,d*.025+1.7));
float wear=trackMacro*mix(.92,1.06,laneAge);
float brake=brakeAt(s);
float path=vRoad.w+(roadNoise(vec2(s*.012,5.3))-.5)*.8;
float lateral=d-path;
// Rubbered racing line, darkest where the cars brake.
float lineM=exp(-pow(lateral/1.9,2.0)),rubber=lineM*(.3+.22*brake)*(.82+.36*broadB.b);
// Tyre tracks along the lap: fine darker and polished lines across the band the cars use, faded
// where they would be thinner than a pixel.
float acrossPixel=fwidth(d);
float streak=mix(.5,roadNoise(vec2(d*24.0,s*.12)),1.0-smoothstep(.25,.6,acrossPixel*24.0));
float tyreLines=0.0;
#if ROAD_DETAIL > 0
tyreLines=(roadNoise(vec2(d*11.0,s*.025))-.5)*(1.0-smoothstep(.3,.7,acrossPixel*11.0))+(roadNoise(vec2(d*27.0+3.0,s*.06))-.5)*.5*(1.0-smoothstep(.3,.7,acrossPixel*27.0));
#endif
rubber+=exp(-pow(lateral/2.9,2.0))*tyreLines*.24;
float tirePair=exp(-pow((abs(lateral)-.80)/.19,2.0));
rubber+=tirePair*(.06+.22*brake)*(.3+.7*streak);
#if ROAD_DETAIL > 1
rubber+=oldMarks(s,d,path,clamp(vRoad.w/max(width*.18,.1),-1.0,1.0),acrossPixel)*(1.0-smoothstep(.1,.3,acrossPixel));
#endif
// The grid's launch marks are dull black rubber: as dark as the line, but they keep the stones' roughness (a polished
// mark mirrored the low sun and read as pale paint behind the slots), with only a faint sheen.
float launch=0.0;
#if ROAD_DETAIL > 0
launch=launchMarks(s>${(L/2).toFixed(1)}?${L.toFixed(1)}-s:-s,d,acrossPixel)*(1.0-smoothstep(.1,.3,acrossPixel));rubber+=launch;
#endif
rubber=clamp(rubber,-.1,.8);
// Oil and fuel drips down the middle of the line, between the wheel tracks: few, faint and
// irregular, some drawn out by the speed.
float drop=0.0;
#if ROAD_DETAIL > 1
vec2 dropUv=vec2(s/1.7,lateral/.45),dropCell=floor(dropUv),dropAt=dropCell+.2+.6*vec2(roadHash(dropCell+3.1),roadHash(dropCell+7.9));
vec2 dropM=(dropUv-dropAt)*vec2(1.7/(1.0+2.5*roadHash(dropCell+9.7)),.45);
float dropRadius=(.02+.045*roadHash(dropCell+1.7))*(.7+.6*roadNoise(dropM*45.0+dropCell));
drop=step(roadHash(dropCell+5.3),.16)*(1.0-smoothstep(dropRadius*.4,dropRadius,length(dropM)))*(.4+.6*roadHash(dropCell+2.2));
drop*=exp(-pow(lateral/.55,2.0))*(1.0-smoothstep(.05,.18,fwidth(s)));
#endif
// Off the line: lighter, dusty, with rubber marbles thrown off the tyres.
float offLine=smoothstep(1.4,3.8,abs(lateral))*(1.0-smoothstep(width*.42,width*.5,abs(d)));
float marble=0.0;
#if ROAD_DETAIL > 1
vec2 marbleCell=floor(road*vec2(9.0,11.0));
marble=step(.965,roadHash(marbleCell))*offLine*detailFade*(1.0-smoothstep(.0,.35,length(fract(road*vec2(9.0,11.0))-.5)));
#endif
// Crack sealant ("tar snakes") on older stretches, about 15% of the Interlagos lap (10% of it outside
// the braking zones): dark, only a little smoother than the asphalt, so it never flashes in the sun.
float tar=0.0;
// Concrete stretches (meta.surface_zones): pale slabs 5 m long with sawn joints, rubber still dark on the line.
float concrete=clamp(${zoneSum(concreteZones(data),'slabZone',L)},0.0,1.0);
#if ROAD_DETAIL > 0
float tarZone=smoothstep(.76,.8,roadNoise(vec2(s*.011,3.3))+.12*brake+.1*concrete+${glsl(asphalt.tar)});
if(tarZone>.001)tar=crackSeal(road,max(acrossPixel,fwidth(s)))*tarZone*mix(.45,1.0,detailFade);
#endif
// Occasional thin sealed joints, with feathered edges and broken coverage.
float jointDistance=abs(fract((s+roadNoise(vec2(d*.45,3.0))*.9)/73.0)-.5)*73.0;
float joint=(1.0-smoothstep(.015,.065,jointDistance))*smoothstep(.28,.55,roadNoise(vec2(s*.1,d*.4)));
float edge=smoothstep(width*.34,width*.5,abs(d));
// Resurfaced patches: fresher, darker asphalt, each its own length (6-32 m) and width (1.6-4.2 m).
// Sawn, so the edges run straight with a slight drift; the tar over the joint is 2-7 cm wide and broken.
// Worked out only in the stretches that have one.
float section=floor(s/47.0),roadRepair=0.0,patchBorder=0.0,patchFs=max(fwidth(s),.02),patchFd=max(acrossPixel,.02);
if(roadHash(vec2(section,7.6))>=${glsl(1-asphalt.repair)}){
 float patchStart=3.0+8.0*roadHash(vec2(section,5.1)),patchEnd=patchStart+6.0+26.0*roadHash(vec2(section,6.3)),patchHalf=.8+1.3*roadHash(vec2(section,8.8));
 float along=mod(s,47.0),patchCenter=(roadHash(vec2(section,2.4))-.5)*2.0*max(width*.5-patchHalf-.3,0.0);
 float patchSide=abs(d-patchCenter)+(roadNoise(vec2(s*.21,section+3.7))-.5)*.05;
 roadRepair=smoothstep(patchStart-patchFs,patchStart+patchFs,along)*(1.0-smoothstep(patchEnd-patchFs,patchEnd+patchFs,along))*(1.0-smoothstep(patchHalf-patchFd,patchHalf+patchFd,patchSide));
 float tarBand=roadNoise(road*vec2(1.7,4.0));
 patchBorder=roadRepair*(1.0-smoothstep(.0,.02+.05*tarBand,min(min(along-patchStart,patchEnd-along),patchHalf-patchSide)))*(.45+.55*tarBand);
}
float seam=(1.0-smoothstep(.01,.045,abs(abs(d)-width*.24)))*(.4+.6*roadNoise(vec2(s*.13,d)));
// A neutral grey: the scanned stones over the road's own mean, a warm or cool cast stone by stone, the bitumen between
// them darker. Rubber fills the grain on the line.
float filled=1.0-.55*clamp(rubber*2.2,0.0,1.0);
vec3 aggregate=${glsl3(asphaltTone(data).color)}*(1.0+(broadA.a-.5)*vec3(.03,0.0,-.03));
vec3 asphaltColor=aggregate*wear*max(1.0+grain*filled,.18)*(1.0-rubber)*(1.0-joint*.3)*(1.0-roadRepair*.2)*(1.0-seam*.1)*(1.0-drop*.3);
// Paving passes and stretched aggregate give the eye a stable, metre-scale motion
// reference. Broad bands survive mipmapping; no screen-space speed lines are painted.
float pavingBand=roadNoise(vec2(d*.65,s*.006));
float roadFlow=roadNoise(vec2(d*3.8,s*.19));
asphaltColor*=mix(.93,1.06,pavingBand)*mix(.94,1.05,roadFlow);
float shoulder=smoothstep(width*.36,width*.49,abs(d));
// Each slab is its own pour: tone, a warmer or cooler cast, tar-filled joints 1-3 cm wide, and now and
// then a crack running in from a corner.
// Only on concrete stretches: most circuits have none.
vec3 concreteColor=vec3(0.0);
if(concrete>.001){
 float slabLane=floor(d/max(width*.25,.5)+.5),slabRow=floor(s/5.0);
 vec2 slabId=vec2(slabRow,slabLane);
 float slabTone=.91+.18*roadHash(slabId+.31),slabCast=roadHash(slabId+4.7);
 float alongJoint=abs(fract(s/5.0+.5)-.5)*5.0,acrossJoint=abs(abs(d)-width*.25)+step(abs(d),.1)*9.0;
 float jointW=.01+.02*roadHash(vec2(slabRow,9.1)),laneW=.01+.02*roadHash(vec2(floor(s/23.0),slabLane+2.3));
 float slabJoint=max(roadLine(alongJoint,jointW,fwidth(s)),roadLine(acrossJoint,laneW,acrossPixel));
 vec2 corner=vec2(slabRow*5.0+step(.5,roadHash(slabId+6.1))*5.0,(slabLane+(roadHash(slabId+8.3)>.5?.5:-.5))*width*.25);
 vec2 toCorner=road-corner,crackDir=normalize(vec2(roadHash(slabId+2.9)-.5,roadHash(slabId+5.9)-.5)+1e-3);
 float crackAlong=dot(toCorner,crackDir),crackLen=.4+1.1*roadHash(slabId+7.3);
 float slabCrack=roadLine(abs(dot(toCorner,vec2(-crackDir.y,crackDir.x))+(roadNoise(vec2(crackAlong*6.0,slabRow))-.5)*.05),.008,acrossPixel)*step(0.0,crackAlong)*(1.0-smoothstep(crackLen*.7,crackLen,crackAlong))*step(.78,roadHash(slabId+1.1));
 slabJoint=max(slabJoint,slabCrack);
 concreteColor=vec3(.235,.222,.2)*slabTone*mix(vec3(1.035,1.0,.95),vec3(.965,.99,1.035),slabCast)*mix(1.0,trackMacro,.5)*mix(.95,1.04,laneAge)*(1.0+grain*.3)*(1.0-rubber*.75);
 concreteColor=mix(concreteColor,vec3(.035,.033,.031),slabJoint*.75);
}
asphaltColor=mix(asphaltColor,asphaltColor*vec3(1.09,1.07,1.03),offLine*.6);
asphaltColor=mix(asphaltColor,vec3(.02,.019,.018),max(max(tar*.72,patchBorder*.6),marble*.8));
asphaltColor=mix(asphaltColor,concreteColor,concrete);
// Earth and grit off the verge: a film over the shoulder, thick in the last hand's breadths, in tongues a few metres
// long (rain washes it on, the cars' wind sweeps it back), down in the pits first, so the stones' tops stand out of it.
float inner=width*.5-abs(d),dust=0.0;
if(inner<1.05||shoulder>0.0){
vec4 dustA=groundNoiseGrad(ground*.61+vec2(2.3,6.1),footX*1.22,footY*1.22),dustB=groundNoiseGrad(ground*3.3,footX*6.6,footY*6.6);
dust=(1.0-smoothstep(0.0,.1+.8*dustA.r*dustA.r,inner+(dustB.r-.5)*.24))*(.18+.82*smoothstep(.34,.62,dustA.b*.6+dustB.a*.4));
dust=clamp(dust*(.55+.5*dustB.g-grain*.6)+shoulder*(.05+.2*dustA.g*dustA.b),0.0,.8)*(1.0-.6*clamp(rubber*2.0,0.0,1.0))${data.meta.id==='curvelo'?'*(1.0-roadBeside)':''};
asphaltColor=mix(asphaltColor,${glsl3(asphalt.dust)}*(.62+.36*dustB.b),dust);
}
diffuseColor.rgb*=asphaltColor;
// Rain: the soaked stones about half as bright; puddles where the broad noise dips, more at the shoulders and off
// the racing line (the cars' tyres clear their line), none on the concrete's joints.
float puddle=0.0;
if(roadWetness>0.0){
 float pond=roadNoise(vec2(d*.8+3.1,s*.07))*.62+roadNoise(vec2(d*2.6+7.7,s*.29))*.38;
 puddle=smoothstep(.5,.66,pond+shoulder*.12+offLine*.06-rubber*.4)*smoothstep(.35,.9,roadWetness);
 diffuseColor.rgb*=mix(1.0,.52,roadWetness)*(1.0-.3*puddle);
}
`);
  shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
// Open aggregate is matte (about .86), the stones' worn tops a little less; the rubbered line is darker and smoother
// (.62-.7), and the whole wanders by metres, so toward a low sun the road's sheen comes and goes along the lap, on the
// line most of all. Tar and oil a little smoother, dust the dullest.
float stoneTop=clamp(grain*.5+.5,0.0,1.0);
// Seen at a grazing angle only the polished tops of the stones show, so the far road is a little smoother.
float roughnessFactor=clamp(.9-.09*stoneTop+(broadA.g-.5)*.1+(broadB.a-.5)*.1-clamp((rubber-launch)*2.4,0.0,1.0)*.21-launch*.05-tar*.12-roadRepair*.05+concrete*.04+dust*.08-drop*.2-.1*smoothstep(15.0,80.0,viewDist),.45,1.0);
// Wet: a film of water over the stones (about .3), the puddles near mirrors.
roughnessFactor=mix(roughnessFactor,mix(.42-.1*stoneTop,.05,puddle),roadWetness);
`);
  shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`
#if ROAD_DETAIL > 0
// The stones' slopes, along the world's x and z. The mip levels flatten them with distance; past a few texels to the
// pixel they go on fading, instead of making sparkling bright pixels on grazing highlights.
vec2 bump=(stones.yz*(1.0-.6*smoothstep(1.5,4.5,stoneLod))+coarse.yz*.45*coarseM*(1.0-smoothstep(1.0,4.0,coarseLod)))*roadBump*(1.0-.75*max(tar,rubber*.6))*(1.0-.6*dust);
// Standing water is flat: the stones under a puddle no longer break up its reflection.
bump*=1.0-puddle*.9;
// The drops' rings on the standing water: one ring at a time per 45 cm cell, each at its own moment and place,
// spreading over a third of a second and smoothing out; faded with distance (the pixel would only sparkle).
if(roadRain>0.0&&puddle>.05){
 vec2 rp=ground*2.2,rid=floor(rp),rf=fract(rp)-.5;
 float ph=fract(roadTime*1.7+roadHash(rid+1.3)),rad=ph*.42;
 vec2 rv=rf-(vec2(roadHash(rid+3.1),roadHash(rid+5.7))-.5)*.4;float rr=length(rv);
 float ring=sin((rr-rad)*55.0)*smoothstep(.07,0.0,abs(rr-rad))*(1.0-ph)*(1.0-smoothstep(10.0,30.0,viewDist));
 bump+=rv/max(rr,1e-3)*ring*.45*puddle*roadRain;
}
normal=normalize(normal+viewMatrix[0].xyz*bump.x+viewMatrix[2].xyz*bump.y);
#endif
`);
  carShadowPatch(shader);
 };
 material.customProgramCacheKey=()=> 'opala-track-asphalt-circuit-v13-'+(data.meta.id||'interlagos')+'-'+material.defines.ROAD_DETAIL;
 const probe=new TestCar(data),length=data.meta.reconstructed_xy_m;
 const stats={texture:`assets/texturas/${ASPHALT_FILE}`,tiling:'stochastic',asphalt,resolution:ASPHALT_TEXELS,tileMetres:2,coarseTileMetres:9.4,anisotropy,vertices:0,wear:'decorative',pbr:true,motion:0};
 function setQuality(value){
  const level=trackQuality(value),detail=TRACK_DETAIL[level],aniso=Math.min(detail.anisotropy,maxAnisotropy);
  for(const target of materials)if(target.defines?.ROAD_DETAIL!==detail.shader){target.defines={...target.defines,ROAD_DETAIL:detail.shader};target.needsUpdate=true;}
  if(texture.anisotropy!==aniso){texture.anisotropy=aniso;texture.needsUpdate=true;}
  roadAnisotropy.value=aniso;roadBump.value=detail.normal;stats.quality=level;stats.anisotropy=aniso;stats.detail=detail.shader;
 }
 setQuality(quality);
 // MeshStandardMaterial.clone() resets custom defines and does not copy shader hooks.
 // Keep the pit-lane variant registered so it also follows live quality changes.
 function cloneMaterial(options={}){
  const copy=material.clone();copy.setValues(options);copy.onBeforeCompile=material.onBeforeCompile;copy.customProgramCacheKey=material.customProgramCacheKey;
  materials.add(copy);copy.addEventListener('dispose',()=>materials.delete(copy));setQuality(stats.quality);return copy;
 }
 // The paving nobody races on, the shoulders and run-offs beside a lap (curvelo-scene.js): the road's own stones, its tone
 // and the earth over it by the strip's vertices (color), no rubber, no marks. uv: metres / 2. The light builds read no
 // texture for it: stones and blotches by arithmetic, near the camera.
 function apronMaterial(){
  const apron=new THREE.MeshStandardMaterial({name:'Asfalto_escape',map:texture,roughness:.93,metalness:0,vertexColors:true});
  apron.onBeforeCompile=shader=>{
   shader.uniforms.roadWetness=ROAD_WEATHER.roadWetness;
   shader.fragmentShader=shader.fragmentShader.replace('#include <map_pars_fragment>','#include <map_pars_fragment>\nuniform float roadWetness;\nfloat apronHash(vec2 p){return fract(sin(dot(mod(p,197.0),vec2(12.9898,78.233)))*43758.5453);}\nfloat apronNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(apronHash(i),apronHash(i+vec2(1.0,0.0)),f.x),mix(apronHash(i+vec2(0.0,1.0)),apronHash(i+1.0),f.x),f.y)-.5;}').replace('#include <map_fragment>',`
#if ROAD_DETAIL > 1
float apronNear=texture2D(map,vMapUv).r,apronFar=texture2D(map,mat2(.8,.6,-.6,.8)*vMapUv*.29+.31).r;
float apronGrain=(4.0*apronNear*apronNear-1.0)*.9+(4.0*apronFar*apronFar-1.0)*.55;
#else
vec2 apronAt=mat2(.83,.56,-.56,.83)*vMapUv*2.0;float apronPx=length(fwidth(apronAt));
float apronGrain=apronNoise(apronAt*24.0)*.7*(1.0-smoothstep(.02,.055,apronPx))+apronNoise(apronAt*4.3+7.0)*.34*(1.0-smoothstep(.1,.3,apronPx));
#endif
diffuseColor.rgb*=max(1.0+apronGrain,.2)*(1.0-.48*roadWetness);`).replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor-=.5*roadWetness;');
   carShadowPatch(shader);
  };
  apron.customProgramCacheKey=()=>'opala-apron-v2-'+apron.defines.ROAD_DETAIL;
  materials.add(apron);apron.addEventListener('dispose',()=>materials.delete(apron));setQuality(stats.quality);return apron;
 }
 // A gravel trap (Curvelo's): pale crushed stone raked in furrows along the lap, its tone and blotches by the strip's
 // vertices (color) over the photograph's grain alone (the photograph is of dark, wet stone). uv: metres / 2.
 function gravelMaterial(map){
  const gravel=new THREE.MeshStandardMaterial({name:'Brita',map,roughness:1,metalness:0,vertexColors:true});
  gravel.onBeforeCompile=shader=>{
   Object.assign(shader.uniforms,{roadWetness:ROAD_WEATHER.roadWetness,groundNoiseMap:{value:groundNoiseTexture()}});
   shader.fragmentShader=shader.fragmentShader.replace('#include <map_pars_fragment>','#include <map_pars_fragment>\nuniform float roadWetness;uniform sampler2D groundNoiseMap;').replace('#include <map_fragment>',`
vec2 stoneAt=vMapUv*2.0;vec4 stoneFar=texture2D(groundNoiseMap,stoneAt/23.0),stoneMid=texture2D(groundNoiseMap,stoneAt/5.3+.37);
float stoneGrain=dot(texture2D(map,vMapUv*.62).rgb,vec3(2.19));
#if ROAD_DETAIL > 1
stoneGrain=.5*stoneGrain+.5*dot(texture2D(map,mat2(.8,.6,-.6,.8)*vMapUv*1.7+.31).rgb,vec3(2.19));
#endif
// The rake's furrows, half a metre apart, wandering, broken where a car went through; gone before they could shimmer.
float stoneRow=stoneAt.x+(stoneFar.r-.5)*1.6+(stoneMid.g-.5)*.3,stonePx=fwidth(stoneRow);
float stoneRake=sin(stoneRow*12.57)*(1.0-smoothstep(.09,.24,stonePx))*smoothstep(.3,.55,stoneFar.b*.6+stoneMid.b*.4);
diffuseColor.rgb*=max(1.0+(stoneGrain-1.0)*1.5+stoneRake*.17+(stoneMid.r-.5)*.3+(stoneFar.g-.5)*.4,.25)*(1.0-.45*roadWetness);`)
    .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor-=.25*roadWetness;');
   carShadowPatch(shader);
  };
  gravel.customProgramCacheKey=()=>'opala-brita-v1-'+gravel.defines.ROAD_DETAIL;
  materials.add(gravel);gravel.addEventListener('dispose',()=>materials.delete(gravel));setQuality(stats.quality);return gravel;
 }
 function geometry(source){
  const g=source.index?source.toNonIndexed():source;
  if(g!==source)source.dispose();
  const pos=g.attributes.position,uv=new Float32Array(pos.count*2),coords=new Float32Array(pos.count*4);
  for(let i=0;i<pos.count;i++){
   const x=pos.getX(i),z=pos.getZ(i),p=probe.sample(x,-z);probe.index=p.i;
   const a=data.samples[(p.i-18+probe.n)%probe.n],b=data.samples[(p.i+18)%probe.n];
   const bend=wrap(Math.atan2(b[8],b[7])-Math.atan2(a[8],a[7]));
   const path=clamp(bend*1.2,-1,1)*p.width*.18;
   uv.set([x/2,z/2],i*2);coords.set([p.d,p.s,p.width,path],i*4);
  }
  // Do not interpolate a whole lap of wear patterns across the closing triangle.
  for(let i=0;i<pos.count;i+=3){
   const ss=[coords[i*4+1],coords[(i+1)*4+1],coords[(i+2)*4+1]];
   if(Math.max(...ss)-Math.min(...ss)>length/2)for(let j=0;j<3;j++)if(ss[j]<length/2)coords[(i+j)*4+1]+=length;
  }
  g.setAttribute('uv',new THREE.BufferAttribute(uv,2));g.setAttribute('roadData',new THREE.BufferAttribute(coords,4));
  stats.vertices+=pos.count;return g;
 }
 // Speed cue with no extra pass (the shader's roadMotion): the ground's speed past the camera,
 // eased over 0.15 s, stretches the asphalt near it along the way it runs. It follows the camera,
 // not the car, so a pause, a still TV camera or a cut leaves the road sharp. strength: 0 (off) .. 1.
 const lastEye=new THREE.Vector3(),eyeVelocity=new THREE.Vector2(),SHUTTER=1/60;let hasEye=false;
 function setMotion(camera,dt,strength=1){
  const p=camera.position,v=roadMotion.value;
  if(!(dt>0)||!hasEye){eyeVelocity.set(0,0);v.set(0,0,0);roadPace.value=0;lastEye.copy(p);hasEye=!!camera;stats.motion=0;return;}
  const vx=(p.x-lastEye.x)/dt,vz=(p.z-lastEye.z)/dt;lastEye.copy(p);
  // Faster than any car (a reposition or a camera cut): start again from rest.
  if(Math.hypot(vx,vz)>120)eyeVelocity.set(0,0);else eyeVelocity.lerp({x:vx,y:vz},1-Math.exp(-dt/.15));
  const speed=eyeVelocity.length(),weight=strength*THREE.MathUtils.smoothstep(speed,12,45);
  roadPace.value=THREE.MathUtils.smoothstep(speed,10,34);
  // The map units are world metres / 2.
  v.set(eyeVelocity.x*SHUTTER*.5,eyeVelocity.y*SHUTTER*.5,weight);stats.motion=+weight.toFixed(3);
 }
 // Rain on the road (weather.js wetness): shared by every circuit's asphalt and the kerbs (ROAD_WEATHER).
 function setWetness(value,rain=value){ROAD_WEATHER.roadWetness.value=Math.max(0,Math.min(1,value||0));ROAD_WEATHER.roadRain.value=Math.max(0,Math.min(1,rain||0));stats.wetness=ROAD_WEATHER.roadWetness.value;}
 // The rings' clock (seconds; the game's, so a pause holds them).
 function tickRain(dt){ROAD_WEATHER.roadTime.value=(ROAD_WEATHER.roadTime.value+dt)%1000;}
 return {material,geometry,setQuality,cloneMaterial,apronMaterial,gravelMaterial,tone:asphaltTone(data),setMotion,setWetness,tickRain,stats};
}
