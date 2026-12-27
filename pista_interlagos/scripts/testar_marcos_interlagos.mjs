// Os marcos de Interlagos, a parte do mural (teste/pit-lane.js, teste/interlagos-mural.js): o muro tem 225 m por
// 8,17 m, fica entre o asfalto do box e a barreira da area de escape, a pintura segue o contrato do arquivo (quatro
// fileiras, margens), o chao desenhado nunca sobe na pintura alem do que o levantamento mede nas duas pontas, nem deixa
// buraco sob ela; carro nenhum atravessa a barreira ou o muro, e quem anda a pe chega ao pe do mural e nao passa dele;
// nada do cenario fica na frente.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {TestCar,guardrailSections} from '../teste/physics.js';
import {fitGround,groundHeight,sceneryBands,bandClearance} from '../teste/track-clearance.js';
import {billboardSpots} from '../teste/track-surface.js';
import {pitGeometry,muralPlan,muralGround,muralWalls,muralBands,MURAL,BARRIER} from '../teste/pit-lane.js';
import {WALL_LINE} from '../teste/interlagos-marks-data.js';
import * as THREE from '../teste/node_modules/three/build/three.module.js';
import {buildTrackField} from '../teste/landscape.js';

const ctx=new Proxy({},{get:(target,key)=>key in target?target[key]:()=>({width:0})});
const {createMural,muralUv}=await import('../teste/interlagos-mural.js');
const load=id=>JSON.parse(fs.readFileSync(new URL(`../dados/${id}.json`,import.meta.url)));
const data=load('pista'),plan=muralPlan(data),S=plan.stations,probe=new TestCar(data),sample=(x,y)=>probe.sample(x,y,probe.nearest(x,y,true).i);
const fit=fitGround(data),ground=(x,y)=>groundHeight(data.terrain,fit.heights,x,y),near=(a,b,e,name)=>assert(Math.abs(a-b)<=e,`${name}: ${a} for ${b}`);
const {south,length,height}=MURAL,painted=S.filter(s=>s.m>=south-1e-6&&s.m<=south+length+1e-6);

// ---------- The wall: its length and height, a smooth line and a level coping.
let run=0;for(let i=1;i<painted.length;i++)run+=Math.hypot(painted[i].x-painted[i-1].x,painted[i].y-painted[i-1].y);
near(run,225,.6,'painted length');near(height,8.17,1e-9,'painted height');
for(let i=1;i<S.length;i++){const a=S[i-1],b=S[i],d=b.m-a.m;assert(a.tx*b.tx+a.ty*b.ty>Math.cos(.16),`the face bends gently at ${b.m.toFixed(0)} m`);assert(Math.abs(b.top-a.top)<.035*d+.01,`the coping runs smooth at ${b.m.toFixed(0)} m`);}
// On the survey's line, a hand over the ground behind it.
for(const [x,y,top] of WALL_LINE){let best=1e9,at=null;for(const s of S){const d=Math.hypot(s.x-x,s.y-y);if(d<best){best=d;at=s;}}assert(best<1.3,'the wall keeps the survey\'s line');near(at.top-top,MURAL.lip,.08,'coping over the ground');}

// ---------- Between the pit lane and the run-off, clear of both.
let toLane=Infinity,toBarrier=Infinity;
for(const s of S){
 for(let d=0;d<=MURAL.thick;d+=.15){const q=sample(s.x-s.ex*d,s.y-s.ey*d);assert(!q.pit&&Math.abs(q.d)>q.width/2,'the wall is off the asphalt');}
 assert(s.back>.6&&s.back<13,`the pit lane's outer wall behind it: ${s.back}`);toLane=Math.min(toLane,s.terrace??Infinity);
 for(const p of plan.barrier){const d=(p.x+p.bx*BARRIER.thick-s.x)*s.ex+(p.y+p.by*BARRIER.thick-s.y)*s.ey;if(Math.abs((p.x-s.x)*s.tx+(p.y-s.y)*s.ty)<1)toBarrier=Math.min(toBarrier,d);}
}
assert(toBarrier>.6,`the barrier stands in front of the wall: ${toBarrier}`);
for(const p of plan.barrier){const q=sample(p.x,p.y);assert(Math.abs(q.d)-q.width/2>9.5,`the barrier is off the lap at ${q.s.toFixed(0)} m`);}
// It takes over behind the end of the lap's guardrail: no way round it from the asphalt.
{const rail=guardrailSections(data,1).find(([a,b])=>a<2050&&b>2050),end=plan.barrier.at(-1),q=sample(end.x,end.y);assert(q.s<rail[1]-1&&q.s>rail[1]-40,`the barrier ends behind the rail: ${q.s} / ${rail[1]}`);}

// ---------- The ground: never over the picture but at the two ends, as measured; close under it, no gap.
let over=0,ditch=0;
for(let m=.2;m<plan.total-.2;m+=.4){
 const s=plan.face(m),g=ground(s.x+s.ex*.03,s.y+s.ey*.03),free=s.m>=south&&s.m<=south+length;
 if(free){over=Math.max(over,g-s.foot);if(s.m>32&&s.m<200)assert(g<=s.base+.02,`no earth over the picture at ${m.toFixed(1)} m: ${(g-s.base).toFixed(2)}`);}
 ditch=Math.max(ditch,s.foot-g);assert(g<s.top-.4,`the wall stands out of the ground at ${m.toFixed(1)} m`);
}
assert(over<.02,`ground over the picture beyond the measured rise: ${over.toFixed(3)}`);assert(ditch<.9,`the ground comes up to the wall's plinth: ${ditch.toFixed(2)}`);
// (The survey's own rise there, and nothing at all of it along the middle.)
for(const s of painted){let i=0;while(i<WALL_LINE.length-2&&WALL_LINE[i+1][1]<s.y)i++;const [a,b]=[WALL_LINE[i],WALL_LINE[i+1]],u=(s.y-a[1])/(b[1]-a[1]),foot=a[3]+(b[3]-a[3])*u;assert(s.foot<=Math.max(s.base,foot)+.06,`foot at ${s.m.toFixed(0)} m no higher than measured`);}
// Under both pavings the ground stays below them, and the one behind the wall runs from the coping to the pit lane.
const G=muralGround(data,sample);
for(const [name,rows] of [['run-off',G.runoff],['terrace',G.terrace]])for(let i=0;i+1<rows.length;i++)for(let k=0;k+1<rows[i].length;k++)for(const [u,v] of [[.5,.5],[.2,.7],[.8,.3]]){
 const q=[0,1,2].map(j=>(rows[i][k][j]*(1-v)+rows[i][k+1][j]*v)*(1-u)+(rows[i+1][k][j]*(1-v)+rows[i+1][k+1][j]*v)*u);assert(ground(q[0],q[1])<q[2]+.01,`${name} over the ground at ${q.map(v=>v.toFixed(1))}`);
}
for(let i=0;i<S.length;i++){const s=S[i],row=G.terrace[i];near(row[0][2],s.top-MURAL.lip,.02,'paving at the coping');const e=row[3],q=sample(e[0],e[1]);assert(q.pit||Math.abs(q.d)<=q.width/2+.05,'the paving reaches the pit lane');assert(e[2]<q.z&&e[2]>q.z-.08,'and slips under its edge');}
// The run-off's paving lies where the car drives.
for(const row of G.runoff.slice(3,-3))for(const p of row.slice(1,-1)){const q=sample(p[0],p[1]);assert(Math.abs(p[2]-q.z)<.13,`run-off at the wheels' height: ${(q.z-p[2]).toFixed(3)}`);}

// ---------- The picture's file: rows, margins and direction, by the contract; the mesh's own coordinates by the same.
near(muralUv(0,1)[0]*4096,16,1e-6,'left margin');near((1-muralUv(0,1)[1])*2048,8,1e-6,'top margin');near((1-muralUv(0,0)[1])*2048,504,1e-6,'foot of the first row');
near(muralUv(1,0)[0]*4096,4080,1e-6,'right margin');near((1-muralUv(1,0)[1])*2048,2040,1e-6,'foot of the last row');near(muralUv(.25,.5,0)[0]*4096,4080,1e-6,'end of a row');near(muralUv(.25,.5,1)[0]*4096,16,1e-6,'start of the next');
const M=createMural(data,{ground}),face=M.root.getObjectByName('Mural_pintura').geometry,P=face.attributes.position,U=face.attributes.uv,A=face.attributes.muralAt,I=face.index.array;let area=0;const rows=new Set();
for(let i=0;i<I.length;i+=3){
 const v=[I[i],I[i+1],I[i+2]],row=v.map(k=>Math.floor((1-U.getY(k))*4-1e-6));assert(row[0]===row[1]&&row[1]===row[2],'a triangle stays in its row');rows.add(row[0]);
 for(const k of v){const f=Math.max(0,Math.min(1,A.getX(k)/length)),w=muralUv(f,A.getY(k)/height,row[0]);near(U.getX(k),w[0],1e-5,'u');near(U.getY(k),w[1],1e-5,'v');assert(U.getX(k)*4096>=16-.01&&U.getX(k)*4096<=4080.01);}
 const [a,b,c]=v,e=[1,2].map(j=>[P.getX(v[j])-P.getX(a),P.getY(v[j])-P.getY(a),P.getZ(v[j])-P.getZ(a)]),n=[e[0][1]*e[1][2]-e[0][2]*e[1][1],e[0][2]*e[1][0]-e[0][0]*e[1][2],e[0][0]*e[1][1]-e[0][1]*e[1][0]];
 if(Math.abs(n[1])<1e-4){assert(n[0]>0,'the picture faces the run-off');const f=[a,b,c].map(k=>A.getX(k));if(Math.min(...f)>=-1e-4&&Math.max(...f)<=length+1e-3)area+=Math.hypot(...n)/2;}
}
assert.equal(rows.size,4);near(area,run*height,3,'painted area');
// The strip's south end is on the left seen from the run-off.
{const k=[...Array(P.count).keys()].filter(k=>A.getX(k)>=0&&A.getX(k)<=length),a=k.reduce((p,q)=>A.getX(q)<A.getX(p)?q:p),b=k.reduce((p,q)=>A.getX(q)>A.getX(p)?q:p);assert(-P.getZ(a)<60&&-P.getZ(b)>255,'south end first');}
// Few draws, few triangles, nothing to do each frame.
assert(M.stats.drawCalls<=6&&M.stats.triangles<16000,JSON.stringify(M.stats));assert(!M.update);
for(const o of M.root.children){const g=o.geometry;assert(g.attributes.position.array.every(Number.isFinite),o.name);}
M.setNight(1);assert(M.root.getObjectByName('Mural_refletores').visible);M.setNight(0);assert(!M.root.getObjectByName('Mural_refletores').visible);M.setRain(1);M.setRain(0);

// ---------- Nothing in front of it: no board, and the scenery's bands cover the run-off and the bank.
const bands=sceneryBands(data);
for(const b of billboardSpots(data))assert(!(b.side===1&&b.p[0]>2030&&b.p[0]<2310||b.side===-1&&b.p[0]>2050&&b.p[0]<2240),`no billboard before the mural at ${b.p[0].toFixed(0)} m`);
for(const s of painted)for(const d of [.5,3,6])assert(bandClearance(bands,s.x+s.ex*d,s.y+s.ey*d).distance<0,'kept clear at the foot of the mural');
assert.equal(muralBands(data).length,2);
// The bank is ground to the terrain's shader (no crumbs of asphalt, no bare edge round it), built on to the scenery.
{const field=buildTrackField(data,2048),R=field.texture.image.data,off=(x,y)=>THREE.DataUtils.fromHalfFloat(R[field.cell(x,y)*4]);
 for(const s of painted.filter(s=>s.m<8||s.m>215)){const [x,y]=[s.x+s.ex*2,s.y+s.ey*2];assert(field.edge[field.cell(x,y)]<0,'the scenery keeps off the bank');assert(off(x,y)>0,`the bank is not paving at ${s.m.toFixed(0)} m: ${off(x,y).toFixed(2)}`);}
 const p=plan.runoff.find(r=>r.s>2200);assert(off(p.x+p.lx*8,p.y+p.ly*8)<0,'the run-off is');}

// ---------- Cars: against the barrier at 200 km/h from every stretch of the run-off, none gets behind it; from the pit
// lane, none falls over the wall.
const geo=pitGeometry(data),names=new Set(geo.walls.map(w=>w.name));assert(names.has('Barreira_mural')&&names.has('Muro_mural'));
const behind=(x,y)=>{let best=1e9,out=0;for(const p of plan.barrier){const d=Math.hypot(p.x-x,p.y-y);if(d<best){best=d;out=(x-p.x)*p.bx+(y-p.y)*p.by;}}return out;};
let hits=0,deepest=-Infinity;
for(let s=2130;s<2305;s+=17)for(const angle of [.25,.8,1.4]){
 const i=data.samples.findIndex(p=>p[0]>=s),p=data.samples[i],car=new TestCar(data);car.relocate(p[1]+p[9]*(p[4]/2+2),p[2]+p[10]*(p[4]/2+2));car.heading=Math.atan2(p[8],p[7])+angle;car.settle();car.vx=Math.cos(car.heading)*55;car.vy=Math.sin(car.heading)*55;let hit=0;
 for(let k=0;k<480;k++){car.step({throttle:0,brake:0,left:0,right:0,reverse:0,handbrake:0},1/120);hit=Math.max(hit,car.wallImpactSpeed??0);deepest=Math.max(deepest,behind(car.x,car.y));if(Math.hypot(car.vx,car.vy)<2)break;}
 if(hit>3)hits++;
}
assert(hits>28,`the cars meet the barrier: ${hits}`);assert(deepest<0,`no car past the barrier's face: ${deepest.toFixed(2)}`);
// ---------- On foot: over the barrier in a jump, up to the foot of the picture and no further; from the paving behind it,
// not over it either. The ground under him is the one drawn.
{
 const T=await import('../teste/node_modules/three/build/three.module.js');globalThis.document??={createElement:()=>({width:0,height:0,getContext:()=>ctx})};
 const {FreeWalk}=await import('../teste/free-walk.js'),car=new TestCar(data);
 for(const m of [40,90,150,200]){
  const s=plan.face(m);let gap=1e9,b=null;for(const p of plan.barrier){const d=Math.hypot(p.x-s.x,p.y-s.y);if(d<gap){gap=d;b=p;}}
  const walk=new FreeWalk({scene:new T.Scene(),car,driver:{root:{visible:true}},hud:false}),go=(from,to,jump)=>{
   car.relocate(from[0],from[1]);walk.hints.hero=walk.hints.eye=car.index;car.x=car.y=0;const n=Math.ceil(Math.hypot(to[0]-from[0],to[1]-from[1])/.05),V=k=>new T.Vector3(from[0]+(to[0]-from[0])*k/n,0,-(from[1]+(to[1]-from[1])*k/n));
   let at=V(0),floor=walk.ground(at,1e3,null),jumps=0;assert(floor!==null,'he stands there');at.y=floor;
   for(let k=1;k<=n;k++){const p=V(k);let f=walk.ground(p.setY(floor),floor,at);if(f===null&&jump){f=walk.ground(p.setY(floor+.54),floor+.54,at);jumps++;}if(f===null)return {at,floor,jumps,stopped:true};floor=f;at=p.setY(f);}
   return {at,floor,jumps,stopped:false};
  };
  const r=go([b.x-b.bx*2.5,b.y-b.by*2.5],[s.x-s.ex*3,s.y-s.ey*3],true),out=(r.at.x-s.x)*s.ex+(-r.at.z-s.y)*s.ey;
  assert(r.stopped&&out>.15&&out<.7,`he walks to the foot of the mural at ${m} m and stops there: ${out.toFixed(2)}`);assert(Math.abs(r.floor-ground(r.at.x,-r.at.z))<.35,`on the ground as drawn: ${(r.floor-ground(r.at.x,-r.at.z)).toFixed(2)}`);
  assert(!(go([b.x-b.bx*2.5,b.y-b.by*2.5],[s.x-s.ex*3,s.y-s.ey*3],false).at.distanceTo(new T.Vector3(b.x,b.z,-b.y))<.2),'the barrier takes a jump');
  const w=go([s.x-s.ex*1.4,s.y-s.ey*1.4],[s.x+s.ex*4,s.y+s.ey*4],true),in_=(w.at.x-s.x)*s.ex+(-w.at.z-s.y)*s.ey;assert(w.stopped&&in_<-.4,`nor over it from behind: ${in_.toFixed(2)}`);assert(w.floor>s.top-.6,'on the paving behind it');
 }
}
// The other circuits know nothing of it.
for(const id of ['pista_goiania','pista_chapeco']){const d=load(id);assert.equal(muralPlan(d),null);assert.deepEqual(muralWalls(d),[]);assert.deepEqual(muralBands(d),[]);assert.equal(muralGround(d,()=>null),null);}

console.log(JSON.stringify({length:+run.toFixed(1),over:+over.toFixed(3),ditch:+ditch.toFixed(2),barrier:+toBarrier.toFixed(2),lane:+toLane.toFixed(1),hits,deepest:+deepest.toFixed(2),triangles:M.stats.triangles}));
console.log('testar_marcos_interlagos: OK');
