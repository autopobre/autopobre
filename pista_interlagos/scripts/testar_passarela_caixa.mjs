// Os marcos de Interlagos, a passarela e a caixa d'agua (teste/interlagos-footbridge.js, teste/interlagos-water-tower.js;
// pedido de 27/12/2026): a passarela deixa 8 m de ar sobre cada ponto do asfalto da volta e do box, e nada dela pisa neles;
// o tabuleiro, a torre e os reservatorios ficam onde o levantamento a laser da cidade os mediu, no tamanho medido; os pilares
// e as escadas saem do chao; as faixas se leem no lado certo; a caixa d'agua aparece por cima do morro na subida da Juncao;
// o custo cabe no combinado em cada nivel; carro e gente nao atravessam os pilares, a torre e os reservatorios.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {TestCar} from '../teste/physics.js';
import {smoothVerges} from '../teste/track-verge.js';
import {fitGround,groundHeight} from '../teste/track-clearance.js';
import {pitPoint} from '../teste/pit-lane.js';
import {TreeField} from '../teste/tree-contact.js';
import {BRIDGE,TOWER,TANKS} from '../teste/interlagos-marks-data.js';
// The banners and the paint's sheet are canvases: a do-nothing one here that keeps what is written on it.
const written=[],ctx=new Proxy({},{get:(target,key)=>key.startsWith?.('create')?()=>({addColorStop(){}}):key==='measureText'?s=>({width:String(s).length*60}):key==='fillText'?s=>written.push(String(s)):()=>({width:0}),set:()=>true});
globalThis.document??={createElement:()=>({width:0,height:0,getContext:()=>ctx})};globalThis.innerHeight??=900;
const {createFootbridge,bridgePoint,deckHeight,FRAMES,PIERS}=await import('../teste/interlagos-footbridge.js');
const {createWaterTower}=await import('../teste/interlagos-water-tower.js');
let passed=0;const ok=(name,fn)=>{const note=fn();passed++;console.log('ok',name,note??'');};

const data=JSON.parse(fs.readFileSync(new URL('../dados/pista.json',import.meta.url)));data.meta.id='interlagos';smoothVerges(data);
const fit=fitGround(data),ground=(x,y)=>groundHeight(data.terrain,fit.heights,x,y),car=new TestCar(data),road=(x,y)=>car.sample(x,y,car.nearest(x,y,true).i);
const LEVELS={baixo:{lean:true},celular:{mobile:true},alto:{}},build=(create,o)=>create(data,{...o,ground}),bridges={},towers={};
for(const [k,o] of Object.entries(LEVELS)){bridges[k]=build(createFootbridge,o);towers[k]=build(createWaterTower,o);}
// A part's meshes, and their corners back in the track's metres (x east, y north, z up).
const meshes=part=>{const out=[];part.root.traverse(o=>{if(o.isMesh||o.isPoints)out.push(o);});return out;},solid=part=>meshes(part).filter(m=>m.geometry.attributes.normal);
const corners=mesh=>{const p=mesh.geometry.attributes.position,out=[];for(let i=0;i<p.count;i++)out.push([p.getX(i),-p.getZ(i),p.getY(i)]);return out;};
// Every triangle walked in steps of 40 cm.
function walk(part,visit){for(const m of solid(part)){const c=corners(m);for(let i=0;i<c.length;i+=3){const [a,b,d]=[c[i],c[i+1],c[i+2]],n=Math.max(1,Math.ceil(Math.max(Math.hypot(b[0]-a[0],b[1]-a[1]),Math.hypot(d[0]-a[0],d[1]-a[1]),Math.hypot(d[0]-b[0],d[1]-b[1]))/.4));
 for(let j=0;j<=n;j++)for(let k=0;k<=n-j;k++)visit([0,1,2].map(q=>a[q]+(b[q]-a[q])*j/n+(d[q]-a[q])*k/n),m);}}}
const along=p=>[(p[0]-BRIDGE.x)*BRIDGE.ux+(p[1]-BRIDGE.y)*BRIDGE.uy,-(p[0]-BRIDGE.x)*BRIDGE.uy+(p[1]-BRIDGE.y)*BRIDGE.ux-BRIDGE.across],near=(a,b,e,name)=>assert(Math.abs(a-b)<=e,`${name}: ${a} for ${b}`);

// ---------- The footbridge.
ok('8 m de ar sobre o asfalto da volta e do box',()=>{
 for(const [level,part] of Object.entries(bridges)){let lap=Infinity,pit=Infinity;
  walk(part,p=>{const q=road(p[0],p[1]);if(!q.onRoad)return;const air=p[2]-q.z;if(q.pit)pit=Math.min(pit,air);else lap=Math.min(lap,air);});
  assert(lap>=8&&lap<9,`${level}: ${lap.toFixed(2)} m over the lap`);assert(pit>=7.9&&pit<11,`${level}: ${pit.toFixed(2)} m over the pit lane`);part.air=[lap,pit];}
 return `(volta ${bridges.alto.air[0].toFixed(2)} m, box ${bridges.alto.air[1].toFixed(2)} m)`;
});
ok('nada que toca o chao chega perto do asfalto',()=>{
 let gap=Infinity;walk(bridges.alto,p=>{if(p[2]>ground(p[0],p[1])+4)return;for(let k=0;k<12;k++)for(const r of [.3,.6,1,2,4]){const a=k*Math.PI/6;if(r<gap&&road(p[0]+r*Math.cos(a),p[1]+r*Math.sin(a)).onRoad)gap=r;}});
 assert(gap>=.6,`${gap} m from the asphalt`);
 // The west pier: well past the lap's edge; the middle one on the pit wall's platform; the east one across the pit exit.
 const [w,m,e]=PIERS.map(({a})=>{const p=bridgePoint(a,0,0);return {...road(p[0],p[1]),a};});
 assert(Math.abs(w.d)-w.width/2>10,`west pier ${(Math.abs(w.d)-w.width/2).toFixed(1)} m off the lap`);
 const row=data.pit.walls.filter(v=>v.name==='Muro_boxes').flatMap(v=>v.points),mid=bridgePoint(m.a,0,0),wall=Math.min(...row.map(p=>Math.hypot(p[0]-mid[0],p[1]-mid[1])));assert(wall<2.2,`the middle pier stands on the pit wall's platform: ${wall.toFixed(2)}`);
 assert(!e.onRoad&&e.pitD!==null,'the east pier stands past the pit exit');
 // The floodlight masts along the pit wall (floodlights.js) pass beside it.
 const P=data.pit;for(let s=P.wall_nose+15;s<P.wall_end;s+=30){const m=pitPoint(P,s,pitPoint(P,s,0).lo-.35),[a,c]=along([m.x,-m.z]);assert(a<FRAMES.from-5||a>FRAMES.to+16||Math.abs(c)>BRIDGE.width/2+1.6,`a mast through the bridge: ${a.toFixed(1)}, ${c.toFixed(1)}`);}
 return `(a ${gap} m ou mais)`;
});
ok('o tabuleiro na altura, no rumo e no tamanho medidos',()=>{
 for(const [a,z] of BRIDGE.deck)if(a>=10&&a<=54)near(deckHeight(a),z,.02,`deck at ${a} m`);
 for(const part of Object.values(bridges)){const steel=solid(part).find(m=>m.name==='Passarela_estrutura'),c=corners(steel).map(p=>[...along(p),p[2]]).filter(p=>p[0]>FRAMES.from-.2&&p[0]<FRAMES.to+.2);
  // (Between the piers, and off the gallery's bay: the cage's own width under its lamps' arms, and the measured top of its guards.)
  const cage=c.filter(p=>p[0]>12&&p[0]<34&&Math.abs(p[2]-deckHeight(p[0])-1)<1.3),wide=Math.max(...cage.map(p=>p[1]))-Math.min(...cage.map(p=>p[1]));assert(wide>=BRIDGE.width&&wide<BRIDGE.width+.5,`${wide.toFixed(2)} m across`);
  for(const [a,,guard] of BRIDGE.deck.filter(d=>d[0]>=14&&d[0]<=50)){const top=Math.max(...c.filter(p=>Math.abs(p[0]-a)<2&&p[1]<.5*BRIDGE.width+.3).map(p=>p[2]));near(top,guard,.45,`guard at ${a} m`);}}
 const s=road(...bridgePoint(26,0,0)).s;near(s,289,8,'where it crosses the lap');
 for(const [a,z] of Object.values(bridges.alto.stats.foot)){const p=bridgePoint(a,0,0);near(z,ground(p[0],p[1]),.1,'the stairs reach the ground');}
 for(const p of bridges.alto.stats.piers)if(p.on==='chao')for(const [x,y,z] of p.feet)near(z,ground(x,y),.02,'the piers stand on the ground');
 // The gallery ends on the pit building's terrace, 8.2 m over the lane.
 const g=bridges.alto.stats.gallery,p=data.pit,at=k=>p.columns.indexOf(k),end=p.samples.reduce((b,q)=>Math.abs(q[at('s')]-p.garages[1])<Math.abs(b[at('s')]-p.garages[1])?q:b);assert(g,'the gallery to the terrace');near(g.floor,end[at('z')]+8.2,.02,'the terrace');
});
ok('as faixas se leem do lado de quem passa',()=>{
 assert(written.includes('AUTO-POBRE')&&written.includes('RACING'),'the game\'s name on the north face');
 for(const part of Object.values(bridges)){const m=solid(part).find(o=>o.name==='Passarela_faixas'),c=corners(m),n=m.geometry.attributes.normal,uv=m.geometry.attributes.uv;let north=0,south=0;
  for(let i=0;i<c.length;i+=3){const N=[n.getX(i),-n.getZ(i),n.getY(i)],right=[-N[1],N[0],0],P=k=>[c[i+k][0]*right[0]+c[i+k][1]*right[1],c[i+k][2]],[a,b,d]=[P(0),P(1),P(2)],U=k=>[uv.getX(i+k),uv.getY(i+k)],[ua,ub,ud]=[U(0),U(1),U(2)];
   const area=(b[0]-a[0])*(d[1]-a[1])-(d[0]-a[0])*(b[1]-a[1]),turn=(ub[0]-ua[0])*(ud[1]-ua[1])-(ud[0]-ua[0])*(ub[1]-ua[1]);assert(area*turn>0,'no mirrored letters');
   for(const [u,v] of [ua,ub,ud])assert(u>=-1e-6&&u<=1+1e-6&&v>=-1e-6&&v<=1+1e-6,'inside its sheet');
   if(N[0]*-BRIDGE.uy+N[1]*BRIDGE.ux>0)north++;else south++;}
  assert(north>0&&south>0,'one a side');}
});

// ---------- The water tower and its tanks.
ok('a torre no lugar e nas alturas medidas',()=>{
 for(const [level,part] of Object.entries(towers)){const c=corners(solid(part).find(m=>m.name==='Caixa_dagua_torre')),R=p=>Math.hypot(p[0]-TOWER.x,p[1]-TOWER.y),zs=c.map(p=>p[2]);
  near(Math.max(...zs),TOWER.mast,.05,`${level}: the mast's tip`);near(Math.max(...c.map(R)),TOWER.r,.02,`${level}: the rim's radius`);
  const rim=c.filter(p=>R(p)>TOWER.r-.01).map(p=>p[2]);near(Math.max(...rim),TOWER.rim,.05,`${level}: the rim's height`);
  const drum=c.filter(p=>R(p)>1.5&&R(p)<2.6&&p[2]>TOWER.rim).map(p=>p[2]);near(Math.max(...drum),TOWER.crown,.05,`${level}: the drum's top`);
  // The column: straight and slender between the band at its foot and the collar; the cone only over it.
  const mid=c.filter(p=>p[2]>part.stats.foot+6&&p[2]<TOWER.rim-7).map(R);assert(Math.max(...mid)<1.95&&Math.min(...mid)>1.65,`${level}: the column ${Math.max(...mid).toFixed(2)}`);
  assert(Math.min(...zs)<ground(TOWER.x,TOWER.y)-.5,`${level}: rooted in the ground`);}
 const q=road(TOWER.x,TOWER.y);assert(Math.abs(q.d)>120&&Math.abs(q.s-3700)<60,`133 m off the lap at s 3,698: ${q.d.toFixed(0)} m at ${q.s.toFixed(0)}`);
});
ok('os cinco reservatorios no lugar e no tamanho medidos',()=>{
 for(const [level,part] of Object.entries(towers)){const c=corners(solid(part).find(m=>m.name==='Caixa_dagua_tanques'));
  for(const [x,y,r,,roof] of TANKS){const own=c.filter(p=>Math.hypot(p[0]-x,p[1]-y)<r+.1),top=own.filter(p=>{const d=Math.hypot(p[0]-x,p[1]-y);return d>.5&&Math.abs(d-r*.55)<.05;});
   assert(top.length>10,`${level}: a round roof at ${x}, ${y}`);for(const p of top)near(p[2],roof,.1,`${level}: the roof at ${x}, ${y}`);near(Math.max(...own.map(p=>Math.hypot(p[0]-x,p[1]-y))),r,.12,'its radius');
   for(let k=0;k<12;k++){const a=k*Math.PI/6,px=x+Math.cos(a)*r,py=y+Math.sin(a)*r;assert(Math.min(...own.map(p=>p[2]))<ground(px,py)+.05,`${level}: no gap under the wall at ${x}, ${y}`);}}}
});
ok('a taca aparece por cima do morro na subida da Juncao',()=>{
 // From a driver's eyes to the middle of the cone: the ground never in the way.
 let first=null;for(let s=3300;s<=3700;s+=20){let i=0;while(data.samples[i+1][0]<s)i++;const p=data.samples[i],eye=[p[1],p[2],p[3]+1.15],to=[TOWER.x,TOWER.y,TOWER.rim-2.5];let clear=true;
  for(let u=.01;u<.99;u+=.004){const x=eye[0]+(to[0]-eye[0])*u,y=eye[1]+(to[1]-eye[1])*u,z=eye[2]+(to[2]-eye[2])*u;if(ground(x,y)>z){clear=false;break;}}
  if(clear)first??=s;else first=null;}
 assert(first!==null&&first<=3380,`in sight from s ${first}`);return `(do metro ${first} em diante)`;
});

// ---------- Both.
ok('sem lampada de cena, a luz da hora em cada um',()=>{
 for(const part of [...Object.values(bridges),...Object.values(towers)]){const lamps=[];part.root.traverse(o=>{assert(!o.isLight,'no lamp of the scene');});const glow=meshes(part).find(m=>!m.geometry.attributes.normal);assert(glow,'its lights');
  const worn=solid(part).map(m=>m.material).filter(m=>m.lightMap);assert(worn.length>0);
  part.setNight(0);part.setRain(0);const day=worn.map(m=>m.lightMapIntensity);assert.equal(glow.visible,false);part.setRain(1);worn.forEach((m,i)=>assert(m.lightMapIntensity<day[i]*.3,'under cloud the ground gives little back'));
  for(const v of [.45,1]){part.setNight(v);assert.equal(glow.visible,true);assert(worn.every(m=>m.lightMapIntensity>0));}part.update(.016,null);part.setNight(0);part.setRain(0);assert.deepEqual(worn.map(m=>m.lightMapIntensity),day,'the day comes back as it was');
  for(const m of solid(part))for(const k of ['position','normal','uv'])assert(m.geometry.attributes[k].array.every(Number.isFinite),`${m.name}: ${k}`);}
});
ok('o custo cabe em cada nivel',()=>{
 const cost=(part,tri,draws,mb,name)=>{const list=meshes(part),t=list.reduce((s,m)=>s+(m.geometry.index?.count??m.geometry.attributes.position.count)/3*(m.geometry.instanceCount<1e6?m.geometry.instanceCount:1),0);assert(list.length<=draws&&list.length===part.stats.drawCalls,`${name}: ${list.length} draws`);assert(t<=tri&&part.stats.triangles<=tri,`${name}: ${t} triangles`);assert(part.stats.textureMB<=mb,`${name}: ${part.stats.textureMB} MB`);return `${list.length} chamadas, ${part.stats.triangles} triangulos, ${part.stats.textureMB} MB`;};
 const notes=[];for(const k of Object.keys(LEVELS)){notes.push(`\n   ${k}: passarela ${cost(bridges[k],9000,5,k==='alto'?8.1:2.1,'the bridge')}; caixa d'agua ${cost(towers[k],8000,4,2.8,'the tower')}`);}
 for(const list of [bridges,towers])assert(list.baixo.stats.triangles<list.alto.stats.triangles*.9,`lighter on Baixo: ${list.baixo.stats.triangles} / ${list.alto.stats.triangles}`);return notes.join('');
});
ok('os pilares param o carro; pilares, torre e reservatorios param quem anda a pe',()=>{
 const field=new TreeField([]);for(const part of [bridges.alto,towers.alto])field.addSolids(part.solids);
 // A car let go at the west pier from 60 m, at 40 m/s: it stops there, and the pier stays out of its body.
 const [px,py]=bridgePoint(PIERS[0].a,0,0),foot=bridges.alto.solids.reduce((b,q)=>Math.hypot(q.x-px,q.y-py)<Math.hypot(b.x-px,b.y-py)?q:b),runaway=new TestCar(data),i=data.samples.findIndex(p=>p[0]>=229);
 runaway.posts=field;runaway.recover(i);const h=runaway.heading=Math.atan2(foot.y-runaway.y,foot.x-runaway.x);runaway.vx=Math.cos(h)*40;runaway.vy=Math.sin(h)*40;let deep=0;
 for(let k=0;k<120*4;k++){runaway.step({throttle:.5,brake:0,left:0,right:0,reverse:0,handbrake:0},1/120);const dx=foot.x-runaway.x,dy=foot.y-runaway.y,c=Math.cos(runaway.heading),s=Math.sin(runaway.heading),a=Math.max(0,Math.abs(dx*c+dy*s)-2.4),b=Math.max(0,Math.abs(-dx*s+dy*c)-.93);deep=Math.max(deep,foot.r-Math.hypot(a,b));}
 assert(field.stats.hits>0&&deep<.35,`the pier holds the car: ${field.stats.hits} blows, ${deep.toFixed(2)} m in`);assert.equal(field.shaking.length,0,'a pier does not shake');
 const at=(x,y)=>field.blocks(x,y,ground(x,y));
 for(const p of bridges.alto.stats.piers)for(const [x,y] of p.feet)assert(at(x,y),'a pier in his way');assert(at(TOWER.x,TOWER.y),'the column');for(const [x,y] of TANKS)assert(at(x,y),'a tank');
 // Under the deck, over the lap and the pit lane, and beside each of them the way is free.
 for(let a=12;a<34;a+=.5){const p=bridgePoint(a,0,0);if(road(p[0],p[1]).onRoad)assert(!at(p[0],p[1]),`free under the bridge at ${a} m`);}
 assert(!at(TOWER.x+4,TOWER.y));for(const [x,y,r] of TANKS)assert(!at(x,y-r-1.2)||TANKS.some(q=>Math.hypot(q[0]-x,q[1]-(y-r-1.2))<q[2]+.6),'free round a tank');
 return `(${field.stats.hits} contatos)`;
});
ok('as clareiras nao pegam o asfalto',()=>{for(const part of [bridges.alto,towers.alto])for(const c of part.clearings)assert([c.x,c.y,c.r].every(Number.isFinite)&&c.r>0&&c.r<30);for(const c of towers.alto.clearings)assert(!road(c.x,c.y).onRoad,'the tower\'s sight takes trees, not the lap\'s verge');});
console.log(`${passed} verificacoes da passarela e da caixa d'agua`);
