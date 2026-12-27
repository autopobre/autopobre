import {WALL_LINE} from './interlagos-marks-data.js';

const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
// Fictional service lane on the inside of Curvelo's main straight, with the garage row
// behind it where it runs at its full offset: Box 99 at s = 20, the Lanchonete da Tia
// in the bay before it. Box 99 is open, so its floor carries the lane to the back wall.
export const CURVELO_PIT=Object.freeze({offset:20,halfWidth:3.3,box:20,bay:13,bays:9,index:5,depth:16,block:16.8});
export function pitLane(data,s){
 if(data.meta.id!=='curvelo')return null;
 const u=(s+150)%1250;if(u>300)return null;
 const P=CURVELO_PIT,blend=smooth(u/80)*(1-smooth((u-220)/80)),offset=P.offset*blend,garage=Math.abs(u-150-P.box)<=P.bay/2-.45;
 return {offset,halfWidth:P.halfWidth,reach:offset+P.halfWidth+(garage?P.depth:0),u,entry:u<80,exit:u>220};
}
// Service box painted on the working lane (the half of the lane next to the garages).
export function inPitBox(surface){const P=CURVELO_PIT;return !!surface.pit&&Math.abs(surface.s-P.box)<2.2&&Math.abs(surface.d-P.offset-P.halfWidth/2)<1;}
// Curvelo's service lane written like the surveyed Interlagos pit block (columns and
// stations along the lane centre, d from it), so its garages and Box 99 are built the
// same way; its walls close the garage fronts, Box 99 and the ends of the row to cars.
export function curveloPitFrame(data){
 const P=CURVELO_PIT,a=data.samples,L=data.meta.reconstructed_xy_m,F=P.halfWidth,s99=P.box,B=P.bay/2,cafe=s99-P.bay,g0=s99-B-P.index*P.bay,g1=g0+P.bays*P.bay;
 const track=s=>{s=((s%L)+L)%L;let lo=0,hi=a.length-1;while(lo<hi){const m=(lo+hi+1)>>1;if(a[m][0]<=s)lo=m;else hi=m-1;}const p=a[lo],q=a[(lo+1)%a.length],u=(s-p[0])/((lo===a.length-1?L:q[0])-p[0]);return p.map((v,k)=>v+(q[k]-v)*u);};
 const point=(s,d)=>{const p=track(s),n=Math.hypot(p[7],p[8]),tx=p[7]/n,ty=p[8]/n;return [p[1]-ty*(P.offset+d),p[2]+tx*(P.offset+d),3.03,tx,ty];};
 const samples=[];for(let s=-72;s<=72;s+=2){const [x,y,z,tx,ty]=point(s,0);samples.push([s,x,y,z,-F,F,0,0,tx,ty,-ty,tx,-F,F,0]);}
 const line=(s0,s1,d,thickness)=>{const n=Math.max(1,Math.ceil(Math.abs(s1-s0)/2)),pts=[];for(let i=0;i<=n;i++){const [x,y,z]=point(s0+(s1-s0)*i/n,d);pts.push([x,y,z,thickness]);}return pts;};
 const at=(s,d,t)=>[...point(s,d).slice(0,3),t],back=F+.35+P.block;
 const walls=[
  {name:'Muro_externo_boxes',points:line(g0,s99-B,F+.35,.4),height:1,fence:0},{name:'Muro_externo_boxes',points:line(s99+B,g1,F+.35,.4),height:1,fence:0},
  {name:'Box99_paredes',points:[at(s99+B,F+.2,.3),at(s99+B,F+P.depth+.3,.3),at(cafe-B,F+P.depth+.3,.3),at(cafe-B,F+.2,.3),at(s99-B,F+.2,.3)],height:5.2,fence:0},
  {name:'Box99_divisoria',points:[at(s99-B,F+.6,.12),at(s99-B,F+4.3,.12)],height:1.1,fence:0},{name:'Box99_divisoria',points:[at(s99-B,F+5.7,.12),at(s99-B,F+P.depth,.12)],height:1.1,fence:0},
  {name:'Box_extremidades',points:[at(g0,F+.15,.4),at(g0,back,.4)],height:8.2,fence:0},{name:'Box_extremidades',points:[at(g1,F+.15,.4),at(g1,back,.4)],height:8.2,fence:0},
 ];
 return {columns:['s','x','y','z','lo','hi','bank','grade','tx','ty','lx','ly','lane_lo','lane_hi','fast_hi'],samples,length_m:144,garages:[g0,g1],walls,
  box99:{index:P.index,s:s99,bay:P.bay,cafe_s:cafe,front:F,depth:P.depth},
  // Garage block depth (the infield guardrail runs just behind it), how far it sinks into
  // the falling infield, and the team stand on the grass between the track and the lane.
  block:P.block,sink:1.6,stand:{d:-7.6,thickness:3.2,top:.42}};
}

// Surveyed pit lane (Interlagos): its own centre line, paved band, profile and walls. Its
// stations always keep the garages on their left (d > 0). With the garages on the cars' right
// (Brasília, clockwise, boxes inside the main straight) the block runs from the lane's exit to
// its entry and says `reversed: true`: turned half round, never mirrored, so the garage row,
// Box 99 and the walls are built the same way; pitRoute (race-field.js) and the lane paint
// (interlagos-pit.js) follow the cars instead.
// Segments are bucketed in a coarse grid so every surface query stays cheap.
const CELL=20,cache=new WeakMap();
const key=(ix,iy)=>ix*65536+iy;
function bucket(grid,x0,y0,x1,y1,value){
 for(let ix=Math.floor(x0/CELL);ix<=Math.floor(x1/CELL);ix++)for(let iy=Math.floor(y0/CELL);iy<=Math.floor(y1/CELL);iy++){
  const k=key(ix,iy);if(!grid.has(k))grid.set(k,[]);grid.get(k).push(value);
 }
}
export function pitGeometry(data){
 if(cache.has(data))return cache.get(data);
 // Curvelo has no surveyed lane (see pitLane), only the walls of its garage row.
 const P=data.pit??(data.meta?.id==='curvelo'?{...curveloPitFrame(data),samples:[],limit:null}:null);if(!P)return null;
 const c=Object.fromEntries(P.columns.map((name,i)=>[name,i])),a=P.samples,grid=new Map(),L=data.meta.reconstructed_xy_m;
 for(let i=0;i+1<a.length;i++){
  const p=a[i],q=a[i+1],reach=Math.max(-p[c.lo],p[c.hi],-q[c.lo],q[c.hi])+6;
  bucket(grid,Math.min(p[c.x],q[c.x])-reach,Math.min(p[c.y],q[c.y])-reach,Math.max(p[c.x],q[c.x])+reach,Math.max(p[c.y],q[c.y])+reach,i);
 }
 // The walls' segments also as physics.js barrierHit meets them (branch-lane.js's fields): each wall's two ends free,
 // met from either side (ox, oy 0). Interlagos' mural and the barrier at its foot (muralWalls below) are met the same way.
 const walls=[],wallGrid=new Map();
 for(const wall of [...P.walls,...muralWalls(data)])for(let i=0,last=wall.points.length-2;i<=last;i++){
  const [x1,y1,z1,t1]=wall.points[i],[x2,y2,z2,t2]=wall.points[i+1],half=(t1+t2)/4,segment={x1,y1,x2,y2,half,name:wall.name,top:Math.max(z1,z2)+wall.height,low:wall.height<=1.15&&!wall.fence,free1:i===0,free2:i===last,ox:0,oy:0};
  walls.push(segment);bucket(wallGrid,Math.min(x1,x2)-4-half,Math.min(y1,y2)-4-half,Math.max(x1,x2)+4+half,Math.max(y1,y2)+4+half,segment);
 }
 const geo={c,a,grid,walls,wallGrid,length:P.length_m,limit:P.limit,lapLength:L,entryMainS:P.entry_main_s,exitMainS:P.exit_main_s};
 cache.set(data,geo);return geo;
}
// Nearest pit-lane station, or null away from it. d is positive to the lane's left.
export function locatePit(geo,x,y){
 const list=geo.grid.get(key(Math.floor(x/CELL),Math.floor(y/CELL)));if(!list)return null;
 const {a,c}=geo;let best=Infinity,hit=-1,hu=0;
 for(const i of list){
  const p=a[i],q=a[i+1],dx=q[c.x]-p[c.x],dy=q[c.y]-p[c.y],len2=dx*dx+dy*dy;
  let u=((x-p[c.x])*dx+(y-p[c.y])*dy)/len2;u=u<0?0:u>1?1:u;
  const ex=x-p[c.x]-u*dx,ey=y-p[c.y]-u*dy,d2=ex*ex+ey*ey;
  if(d2<best){best=d2;hit=i;hu=u;}
 }
 if(hit<0)return null;
 const p=a[hit],q=a[hit+1],mix=k=>p[k]+(q[k]-p[k])*hu;
 const tx=mix(c.tx),ty=mix(c.ty),n=Math.hypot(tx,ty),ux=tx/n,uy=ty/n,lx=-uy,ly=ux;
 const px=mix(c.x),py=mix(c.y),along=(x-px)*ux+(y-py)*uy,d=(x-px)*lx+(y-py)*ly,s=mix(c.s)+along;
 // Beyond the first or last station the lane has ended.
 if(s<0||s>geo.length)return null;
 // main_s grows along the stations, or shrinks on a block written against the cars (data.pit.reversed).
 let m0=p[c.main_s],m1=q[c.main_s];const L=geo.lapLength;if(m1-m0<-L/2)m1+=L;else if(m1-m0>L/2)m1-=L;
 const grade=mix(c.grade),bank=mix(c.bank);
 return {i:hit,u:hu,s,d,lo:mix(c.lo),hi:mix(c.hi),laneLo:mix(c.lane_lo),laneHi:mix(c.lane_hi),z:mix(c.z)+grade*along,bank,grade,tx:ux,ty:uy,lx,ly,mainS:((m0+(m1-m0)*hu)%L+L)%L};
}
// Box 99 service spot: painted on the working lane in front of the team garage.
// During the race the car stops here, along the lane; the garage behind stays open.
export function serviceSpot(pit){
 const b=pit?.box99;if(!b)return null;
 const c=Object.fromEntries(pit.columns.map((name,i)=>[name,i])),a=pit.samples;let k=0;while(k<a.length-2&&a[k+1][c.s]<=b.s)k++;
 const p=a[k],q=a[k+1],u=(b.s-p[c.s])/(q[c.s]-p[c.s]),mix=j=>p[j]+(q[j]-p[j])*u;
 return {s:b.s,d:(mix(c.fast_hi)+mix(c.lane_hi))/2,length:7.2,width:3.8,heading:Math.atan2(mix(c.ty),mix(c.tx))};
}
// Garage bays along a pit block and the rival teams in them: teams take the closed
// garages nearest Box 99 (Box 99 and the café beside it stay open), in roster order.
export function garageBays(pit,teams){
 const bays=Math.max(1,Math.round((pit.garages[1]-pit.garages[0])/13)),bay=(pit.garages[1]-pit.garages[0])/bays,b99=pit.box99,index=b99?.index??0;
 const open=new Set(b99?[b99.index,b99.index-1]:[]),closed=[...Array(bays).keys()].filter(i=>!open.has(i)).sort((i,j)=>Math.abs(i-index)-Math.abs(j-index)||i-j);
 return {bays,bay,open,team:new Map(closed.slice(0,teams).map((b,k)=>[b,k]))};
}
// Each team's garage for its refuelling stop (race-field.js), by roster index: its own, or where the row has fewer
// garages than teams (Cascavel, Piracicaba...) one it shares, from the garages furthest from Box 99 back. Never Box 99
// nor the Tia's café. share: how many teams use that garage.
export function teamBoxes(pit,teams){
 const {team}=garageBays(pit,teams),own=[...team.keys()];if(!own.length)return [];
 const bays=Array.from({length:teams},(_,k)=>k<own.length?own[k]:own[own.length-1-(k-own.length)%own.length]);
 return bays.map(bay=>({bay,share:bays.filter(b=>b===bay).length}));
}
// Point of a pit block at lane distance s and offset d: world x, y (lane plane), z,
// the lane heading and the paved edge on the garage side.
export function pitPoint(pit,s,d=0){
 const c=Object.fromEntries(pit.columns.map((name,i)=>[name,i])),a=pit.samples;let lo=0,hi=a.length-2;
 while(lo<hi){const m=(lo+hi+1)>>1;if(a[m][c.s]<=s)lo=m;else hi=m-1;}
 const p=a[lo],q=a[lo+1],u=Math.max(0,Math.min(1,(s-p[c.s])/(q[c.s]-p[c.s]))),mix=k=>p[k]+(q[k]-p[k])*u;
 return {x:mix(c.x)+mix(c.lx)*d,y:mix(c.z)+mix(c.bank)*d,z:-(mix(c.y)+mix(c.ly)*d),heading:Math.atan2(mix(c.ty),mix(c.tx)),hi:mix(c.hi),lo:mix(c.lane_lo)};
}
// Car centre inside the painted box (the box is longer and wider than the Opala).
export function inServiceSpot(spot,surface){return !!spot&&!!surface.pit&&surface.pitS!==null&&Math.abs(surface.pitS-spot.s)<2.2&&Math.abs(surface.pitD-spot.d)<1;}
export function pitLimit(geo,surface){
 const lim=geo?.limit;return lim&&surface.pit&&surface.pitS>=lim.from&&surface.pitS<=lim.to?lim.kmh/3.6:null;
}
// Pit walls within r of a person at (x, y): data coordinates, for walking on foot.
export function wallsNear(geo,x,y,r){
 const list=geo.wallGrid.get(key(Math.floor(x/CELL),Math.floor(y/CELL)));if(!list)return [];
 return list.filter(w=>{const dx=w.x2-w.x1,dy=w.y2-w.y1,len2=dx*dx+dy*dy||1e-9;let u=((x-w.x1)*dx+(y-w.y1)*dy)/len2;u=u<0?0:u>1?1:u;return Math.hypot(x-w.x1-u*dx,y-w.y1-u*dy)<w.half+r;});
}
// Lane station nearest to (x, y) on a pit block (surveyed or Curvelo's): s along it,
// d across it and the garage front line there. Works on the block's own samples, so
// it also serves Curvelo, whose pit geometry has no lane.
const columnCache=new WeakMap();
export function pitFrameAt(pit,x,y){
 let c=columnCache.get(pit);if(!c){c=Object.fromEntries(pit.columns.map((name,i)=>[name,i]));columnCache.set(pit,c);}
 const a=pit.samples;let best=Infinity,hit=-1,hu=0;
 for(let i=0;i+1<a.length;i++){
  const p=a[i],q=a[i+1],dx=q[c.x]-p[c.x],dy=q[c.y]-p[c.y],len2=dx*dx+dy*dy||1e-9;let u=((x-p[c.x])*dx+(y-p[c.y])*dy)/len2;u=u<0?0:u>1?1:u;
  const ex=x-p[c.x]-u*dx,ey=y-p[c.y]-u*dy,d2=ex*ex+ey*ey;if(d2<best){best=d2;hit=i;hu=u;}
 }
 if(hit<0)return null;
 const p=a[hit],q=a[hit+1],mix=k=>p[k]+(q[k]-p[k])*hu,n=Math.hypot(mix(c.tx),mix(c.ty)),tx=mix(c.tx)/n,ty=mix(c.ty)/n,ex=x-mix(c.x),ey=y-mix(c.y);
 return {s:mix(c.s)+ex*tx+ey*ty,d:-ex*ty+ey*tx,front:mix(c.hi)+.35};
}
// Deepest overlap between the car footprint and the pit walls, if any.
// body: the car's plan (physics.js OPALA_BODY, FUSCA_BODY): its box, halfLength by halfWidth, sits wallAhead
// forward of (x, y); the default is the Opala's.
const OPALA_PLAN={halfLength:2.38,halfWidth:.93,wallAhead:0};
export function wallContact(geo,x,y,heading,body=OPALA_PLAN){
 const fx=Math.cos(heading),fy=Math.sin(heading);x+=fx*body.wallAhead;y+=fy*body.wallAhead;
 const list=geo.wallGrid.get(key(Math.floor(x/CELL),Math.floor(y/CELL)));if(!list)return null;let best=null;
 for(const w of list){
  const dx=w.x2-w.x1,dy=w.y2-w.y1,len2=dx*dx+dy*dy||1e-9;let u=((x-w.x1)*dx+(y-w.y1)*dy)/len2;u=u<0?0:u>1?1:u;
  const cx=w.x1+u*dx,cy=w.y1+u*dy;let nx=x-cx,ny=y-cy;const dist=Math.hypot(nx,ny);if(dist>3.5+w.half)continue;
  if(dist<1e-6){nx=-dy;ny=dx;}const nl=Math.hypot(nx,ny);nx/=nl;ny/=nl;
  // Footprint half-extent of the car's box along the contact normal.
  const extent=body.halfLength*Math.abs(nx*fx+ny*fy)+body.halfWidth*Math.abs(-nx*fy+ny*fx),depth=extent+w.half-dist;
  if(depth>0&&(!best||depth>best.depth))best={depth,nx,ny,name:w.name};
 }
 return best;
}

// --- Interlagos' retaining wall, the one with the mural (user, 2026-12-27), as plain geometry: it holds up the pit lane
// over the Laranjinha's run-off, where the city's laser survey has it (interlagos-marks-data.js WALL_LINE), with the
// paving behind it and the barrier along the run-off. The cars and the walker (pitGeometry), the ground and the scenery
// (track-clearance.js) and the picture (interlagos-mural.js) all take it from here. Track metres: x east, y north, z up;
// m along the wall from its south end, e out of its face, toward the run-off. Every other circuit: null.

// The picture: LENGTH metres of wall from SOUTH on, HEIGHT from its foot to the top of the coping, in ROWS strips of its
// file (scripts/gerar_mural_interlagos.py). The coping stands LIP over the ground it holds and BAND of it juts out OUT.
export const MURAL=Object.freeze({south:4,length:225,height:8.17,rows:4,step:2.25,lip:.12,band:.62,out:.1,thick:.45,atlas:[4096,2048,16,8]});
// The barrier at the run-off's edge (the city's 2020 orthophoto), its track side from north to south; the last stretch
// closes the mouth of the old circuit's road, behind the end of the lap's guardrail.
const BARRIER_LINE=[[-350.2,301.2],[-359.8,295],[-367.1,290.4],[-373.5,285.4],[-381.7,276.7],[-389,266.2],[-394.4,256.2],[-398.2,247],[-399.8,237],[-400.4,228],[-400.6,218.8],[-399.9,212],[-397.2,200.6],[-394.4,188.8],[-390.3,173.3],[-385.9,161.9],[-383,150],[-379.9,139.8],[-375.8,123.5],[-371.7,107.1],[-368.5,91.6],[-365.3,78],[-361.7,67.9],[-357.1,57.9],[-351.6,48.8],[-345.5,41.8],[-338,38.2],[-329.5,38.6],[-322.5,43.2],[-317.5,49.8],[-312.6,54.8],[-307.5,56.9],[-302.5,56.4]];
export const BARRIER=Object.freeze({height:1,thick:1});
// The lap's stretch whose left side is paved out to that barrier.
const RUNOFF=[2106,2390];
const clamp=(v,a=0,b=1)=>v<a?a:v>b?b:v,ease=(a,b,v)=>smooth((v-a)/(b-a));

const plans=new WeakMap();
// Interlagos as surveyed: its own pit lane, no open-data scenery, no id (the Node checks give it one).
export const hasMural=data=>!!data.pit&&!data.scenery&&(data.meta?.id??'interlagos')==='interlagos'&&data.pit.walls.some(w=>w.name==='Muro_externo_boxes');
export function muralPlan(data){
 if(!hasMural(data))return null;
 let plan=plans.get(data);if(!plan)plans.set(data,plan=buildPlan(data));return plan;
}
function buildPlan(data){
 const W=WALL_LINE,at=[0];for(let i=1;i<W.length;i++)at.push(at[i-1]+Math.hypot(W[i][0]-W[i-1][0],W[i][1]-W[i-1][1]));
 const total=at.at(-1),raw=(m,k)=>{let i=1;while(i<W.length-1&&at[i]<m)i++;const u=(m-at[i-1])/(at[i]-at[i-1]);return W[i-1][k]+(W[i][k]-W[i-1][k])*u;};
 // The face at m: its point, along the wall (tx, ty) northward and out of it (ex, ey), the coping's top, the ground at
 // its foot: at the ends, where the bank climbs the wall, as surveyed; along the middle at the picture's own foot (the
 // survey's half metre of grass and rubble there is cleared: the painted wall shows whole).
 const face=m=>{
  m=clamp(m,0,total);const a=Math.max(0,m-3),b=Math.min(total,m+3),dx=raw(b,0)-raw(a,0),dy=raw(b,1)-raw(a,1),l=Math.hypot(dx,dy),top=raw(m,2)+MURAL.lip,base=top-MURAL.height,rise=raw(m,3)-base;
  return {m,x:raw(m,0),y:raw(m,1),tx:dx/l,ty:dy/l,ex:dy/l,ey:-dx/l,top,base,foot:base+rise*ease(.9,2.2,rise)};
 };
 const cuts=[0,2],{south,length,step}=MURAL;for(let k=0;k<=Math.round(length/step);k++)cuts.push(south+k*step);for(let m=south+length+step;m<total-.5;m+=step)cuts.push(m);cuts.push(total);
 const stations=cuts.map(face);
 // Behind it, to the pit lane's outer wall: how far that wall's line is from the face, straight back.
 const outer=data.pit.walls.filter(w=>w.name==='Muro_externo_boxes').flatMap(w=>w.points.slice(1).map((q,i)=>[w.points[i],q]));
 for(const s of stations){
  s.back=Infinity;for(const [p,q] of outer)s.back=Math.min(s.back,ray(s.x,s.y,-s.ex,-s.ey,p[0],p[1],q[0],q[1]));
 }
 return {data,total,face,stations,barrier:barrierLine(data)};
}
// The barrier's line as a smooth curve, a point every step metres: its track side, the way back from the track (bx, by),
// the ground under it.
function barrierLine(data,step=1.25){
 const P=BARRIER_LINE,fine=[],g=(i,k)=>P[clamp(i,0,P.length-1)][k];
 for(let i=0;i+1<P.length;i++)for(let j=0;j<8;j++){const u=j/8,c=k=>{const a=g(i-1,k),b=g(i,k),d=g(i+1,k),e=g(i+2,k);return .5*(2*b+(d-a)*u+(2*a-5*b+4*d-e)*u*u+(3*b-a-3*d+e)*u*u*u);};fine.push([c(0),c(1)]);}
 fine.push(P.at(-1));
 const at=[0];for(let i=1;i<fine.length;i++)at.push(at[i-1]+Math.hypot(fine[i][0]-fine[i-1][0],fine[i][1]-fine[i-1][1]));
 const n=Math.round(at.at(-1)/step),out=[];let j=1;
 for(let i=0;i<=n;i++){const m=at.at(-1)*i/n;while(j<fine.length-1&&at[j]<m)j++;const u=(m-at[j-1])/(at[j]-at[j-1]);out.push({m,x:fine[j-1][0]+(fine[j][0]-fine[j-1][0])*u,y:fine[j-1][1]+(fine[j][1]-fine[j-1][1])*u});}
 out.forEach((p,i)=>{const a=out[Math.max(0,i-1)],b=out[Math.min(n,i+1)],l=Math.hypot(b.x-a.x,b.y-a.y);p.bx=(b.y-a.y)/l;p.by=-(b.x-a.x)/l;p.raw=terrainZ(data.terrain,p.x,p.y);});
 // Its top runs level over the grid's small bumps: the ground's mean over some 15 m.
 out.forEach((p,i)=>{let sum=0,z=0;for(let k=-9;k<=9;k++){const q=out[i+k];if(!q)continue;const w=Math.exp(-k*k/40);sum+=w;z+=q.raw*w;}p.z=z/sum;});
 return out;
}
function terrainZ(t,x,y){const fx=clamp((x-t.x0)/t.step,0,t.nx-1.001),fy=clamp((y-t.y0)/t.step,0,t.ny-1.001),i=Math.floor(fx),j=Math.floor(fy),u=fx-i,v=fy-j,k=j*t.nx+i;return (t.z[k]*(1-u)+t.z[k+1]*u)*(1-v)+(t.z[k+t.nx]*(1-u)+t.z[k+t.nx+1]*u)*v;}
// Distance from (x, y) along (dx, dy) to the segment p-q; Infinity when it misses it. And to the barrier's track side.
function ray(x,y,dx,dy,px,py,qx,qy){
 const ex=qx-px,ey=qy-py,d=dx*ey-dy*ex;if(Math.abs(d)<1e-9)return Infinity;
 const w=((px-x)*ey-(py-y)*ex)/d,u=((px-x)*dy-(py-y)*dx)/d;return u>=-1e-6&&u<=1+1e-6&&w>0?w:Infinity;
}
// The barrier's ground beside (x, y), null away from it.
function nearestZ(line,x,y){let best=4,z=null;for(const p of line){const d=(p.x-x)**2+(p.y-y)**2;if(d<best){best=d;z=p.z;}}return z;}
function toBarrier(line,x,y,dx,dy){let best=Infinity;for(let i=1;i<line.length;i++)best=Math.min(best,ray(x,y,dx,dy,line[i-1].x,line[i-1].y,line[i].x,line[i].y));return best;}

// As walls of the pit lane's kind (pitGeometry): the barrier, low enough to jump on foot (his feet sink a little into its
// top), and the wall with its fence, closed at both ends against the pit lane's outer wall: nobody drives or walks behind the picture.
export function muralWalls(data){
 const plan=muralPlan(data);if(!plan)return [];
 const half=MURAL.thick/2,mid=s=>[s.x-s.ex*half,s.y-s.ey*half,s.base,MURAL.thick],end=s=>[s.x-s.ex*s.back,s.y-s.ey*s.back,s.base,MURAL.thick],S=plan.stations;
 return [{name:'Barreira_mural',points:plan.barrier.filter((p,i,all)=>i%2===0||i===all.length-1).map(p=>[p.x+p.bx*BARRIER.thick/2,p.y+p.by*BARRIER.thick/2,p.z,BARRIER.thick]),height:BARRIER.height-.2,fence:0},
  {name:'Muro_mural',points:[end(S[0]),...S.map(mid),end(S.at(-1))],height:MURAL.height,fence:4}];
}

// The bands nothing of the scenery stands in (track-clearance.js sceneryBands): the paved run-off, and from the
// barrier back over the bank and the wall to the pit lane (land: kept clear, but earth and grass, no paving).
export function muralBands(data){
 const plan=muralPlan(data);if(!plan)return [];
 return [{name:'escape_mural',margin:0,points:runoffStations(data,plan).map(r=>[r.p[1],r.p[2],r.p[9],r.p[10],r.p[4]/2,r.p[4]/2+r.reach+BARRIER.thick])},
  {name:'mural',margin:0,land:true,points:plan.stations.filter((s,i)=>i%2===0||i===plan.stations.length-1).map(s=>[s.x,s.y,s.ex,s.ey,-s.back,Math.min(26,toBarrier(plan.barrier,s.x,s.y,s.ex,s.ey))])}];
}
// The stretch of the lap it is seen from (track-surface.js landmarkView): no billboard in front of it.
const VIEWS=Object.freeze([{lap:{s:2170,side:1,edge_d:150}},{lap:{s:2145,side:-1,edge_d:80}}]);
export const muralViews=data=>hasMural(data)?VIEWS:[];

function runoffStations(data,plan){
 return plan.runoff??=data.samples.filter(p=>p[0]>=RUNOFF[0]&&p[0]<=RUNOFF[1]).map(p=>{
  const l=Math.hypot(p[9],p[10]),lx=p[9]/l,ly=p[10]/l,hw=p[4]/2,x=p[1]+lx*hw,y=p[2]+ly*hw;
  // Past the barrier's north end the paving narrows back to the lap's edge.
  let reach=toBarrier(plan.barrier,x,y,lx,ly);const last=Math.max(0,(p[0]-2340)/(RUNOFF[1]-2340));
  if(!(reach<60))reach=last>0?19*(1-smooth(last))+.6:12;
  return {s:p[0],p,x,y,lx,ly,reach};
 });
}

const grounds=new WeakMap();
// What is laid on the ground round the wall, on the heights the cars drive on (sample: physics.js TestCar.sample):
// runoff, rows of points from the lap's edge to the barrier; terrace, rows from the coping back to the pit lane, the
// ground the wall holds up. Each row: points [x, y, z].
export function muralGround(data,sample){
 const plan=muralPlan(data);if(!plan)return null;let G=grounds.get(data);if(G)return G;
 // The lap's asphalt is drawn 1.5 cm under the plane the car drives on: the paving beside it a little lower, tucked
 // under its edge, and into the ground at the two ends.
 const stations=runoffStations(data,plan),runoff=stations.map((r,i)=>{
  const far=r.reach+.3,near=[-.25,1.15,2.3,3.4].filter(d=>d<far-.6),n=9,d0=near.at(-1),offs=[...near];for(let k=1;k<=n;k++)offs.push(d0+(far-d0)*k/n);while(offs.length<13)offs.push(far);
  const end=i===0||i===stations.length-1?.08:0;
  // (Against the barrier it evens out the grid's bumps, two hands at most, that the barrier's own straight foot runs over.)
  const foot=nearestZ(plan.barrier,r.x+r.lx*r.reach,r.y+r.ly*r.reach);
  return offs.map((d,k)=>{const x=r.x+r.lx*d,y=r.y+r.ly*d,z=sample(x,y).z;return [x,y,z+(foot===null?0:clamp(foot+.055-z,-.3,.1)*ease(r.reach-4,r.reach-1,d))-(k===0?.05:.025)-end];});
 });
 const terrace=plan.stations.map(s=>{
  const p=d=>[s.x-s.ex*d,s.y-s.ey*d];let w=1;for(;w<18;w+=.1){const q=sample(...p(w));if(q.pit||Math.abs(q.d)<=q.width/2)break;}
  const q=sample(...p(w)),edge=q.z-.03,near=MURAL.thick-.05,z0=s.top-MURAL.lip,row=[near,near+(w-near)*.33,near+(w-near)*.67,w].map((d,k)=>[...p(d),z0+(edge-z0)*k/3]),tuck=p(w+.4);
  s.terrace=w;row.push([...tuck,sample(...tuck).z-.09]);return row;
 });
 // The height of what is drawn at (x, y) round the wall: the paving behind it, the ground cleared at its foot, given the
 // drawn ground's own height there; undefined away from it. (The physics' ground is a 4 m grid: it smears the wall's
 // drop into a slope no car reaches, but on foot he would walk up the picture.)
 const S=plan.stations,floor=(x,y,z)=>{
  if(x<-425||x>-365||y<38||y>296)return undefined;let best=1e9,k=-1,u=0;
  for(let i=0;i+1<S.length;i++){const a=S[i],b=S[i+1],dx=b.x-a.x,dy=b.y-a.y,v=clamp(((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy)),d=Math.hypot(x-a.x-dx*v,y-a.y-dy*v);if(d<best){best=d;k=i;u=v;}}
  const a=S[k],b=S[k+1],mix=(p,q)=>p+(q-p)*u,out=(x-mix(a.x,b.x))*mix(a.ex,b.ex)+(y-mix(a.y,b.y))*mix(a.ey,b.ey),along=(x-mix(a.x,b.x))*a.tx+(y-mix(a.y,b.y))*a.ty;
  if(Math.abs(along)>.5||best>14)return undefined;
  if(out>=0)return out<CLEARED?Math.min(z,mix(a.foot,b.foot)):undefined;
  const w=mix(a.terrace,b.terrace);if(-out>w)return undefined;
  return mix(terrace[k][0][2],terrace[k+1][0][2])+(mix(terrace[k][3][2],terrace[k+1][3][2])-mix(terrace[k][0][2],terrace[k+1][0][2]))*clamp((-out-.4)/(w-.4));
 };
 G={plan,runoff,terrace,floor};grounds.set(data,G);return G;
}
// How far out of the wall's face the ground is cleared down to its foot.
const CLEARED=5;
// Ceilings for the drawn ground (track-clearance.js groundLimits): under the two pavings, over the ground cleared at the
// wall's foot, and at every node of the grid behind the face whose triangles could show in front of it (or slope the
// light on those that do), down to the foot: one node left high there is a wedge of earth over the picture. The nodes
// come first: the fit takes the limits in turn, and a point on the face lowered before the high node behind it would
// dig a trench in front of it.
export function muralLimits(data,sample,{quad,add}){
 const G=muralGround(data,sample);if(!G)return;const {plan,runoff,terrace}=G,S=plan.stations,t=data.terrain;
 for(const s of S){
  // (By the wall's two ends only as far as the pit lane's outer wall: past them the ground behind it is in the open.)
  const reach=s.m<5||s.m>plan.total-5?s.back+.2:Math.min(6.6,s.terrace+2.4),i0=Math.ceil((s.x-8-t.x0)/t.step),i1=Math.floor((s.x+8-t.x0)/t.step),j0=Math.ceil((s.y-8-t.y0)/t.step),j1=Math.floor((s.y+8-t.y0)/t.step);
  // (The stations are 2.25 m apart: every node within reach of the wall is beside one of them.)
  for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){const x=t.x0+i*t.step,y=t.y0+j*t.step,out=(x-s.x)*s.ex+(y-s.y)*s.ey,along=(x-s.x)*s.tx+(y-s.y)*s.ty;if(out<CLEARED&&out>-reach&&Math.abs(along)<=1.3)add(x,y,s.foot-.05);}
 }
 for(let i=0;i+1<S.length;i++){const a=S[i],b=S[i+1],at=(s,d)=>[s.x+s.ex*d,s.y+s.ey*d,s.foot-.05];quad(at(a,0),at(b,0),at(b,CLEARED),at(a,CLEARED));}
 for(const [rows,by] of [[runoff,.045],[terrace,.06]])for(let i=0;i+1<rows.length;i++)for(let k=0;k+1<rows[i].length;k++){
  const q=[rows[i][k],rows[i+1][k],rows[i+1][k+1],rows[i][k+1]].map(p=>[p[0],p[1],p[2]-by]);
  if(Math.abs((q[2][0]-q[0][0])*(q[3][1]-q[1][1])-(q[2][1]-q[0][1])*(q[3][0]-q[1][0]))>1e-3)quad(...q);
 }
}
