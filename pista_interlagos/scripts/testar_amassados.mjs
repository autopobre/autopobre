// The bodywork that dents in a crash (car-dents.js, race-bodywork.js) and the pieces that fly off (crash-parts.js), on the
// game's own models. The simulation drives the same to the last bit whether or not anybody asks where it was hit; a dent
// is as deep as its speed says; the stickers stay on the metal; the wheels, the cage and all that never moves stay clear
// of it; nothing but the dented mesh's own copy changes, and the car goes back to the very geometry it came with.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from '../teste/node_modules/three/build/three.module.js';
import {GLTFLoader} from '../teste/node_modules/three/examples/jsm/loaders/GLTFLoader.js';
import {BODIES,BodyShop,Bodywork,DENT,DentView,carBlow,dentDepth,dentParts,hardMesh,hardPoints,skinPoints,straightened} from '../teste/car-dents.js';
import {RaceBodywork} from '../teste/race-bodywork.js';
import {CrashParts} from '../teste/crash-parts.js';
import {TestCar,OPALA_BODY,recognitionInput} from '../teste/physics.js';
import {CAR_FIELDS,BlowGate,BlowTeller,RemoteCar,packBlow,packCar,readBlow,readCar} from '../teste/net-cars.js';
import {validExtra,validMessage} from '../teste/net-room.js';
import {LAMP_SETS,PlayerHeadlights,ROAD_LAMPS,updateRoadLamps} from '../teste/headlights.js';

// ------------------------------------------------------------------------------- the simulation, recorded and not recorded
const track=JSON.parse(fs.readFileSync(new URL('../dados/pista.json',import.meta.url)));
class Deaf extends TestCar{noteBlow(){}}
const state=c=>{const out=[];for(const k of Object.keys(c).sort()){if(k==='blow')continue;const v=c[k];if(typeof v==='number')out.push(k,v);else if(Array.isArray(v)&&typeof v[0]==='number')out.push(k,...v);}return out;};
let crashes=0,noted=0;const real=[];
for(const [s,turn,speed] of [[380,0,20],[380,.9,34],[700,-1.2,45],[1500,.4,28],[2600,1.45,50],[3300,-.2,12],[60,.7,40]]){
 const cars=[new TestCar(track),new Deaf(track)];
 for(const c of cars){c.reset(Math.round(s/track.meta.reconstructed_xy_m*track.samples.length));const p=c.surface;c.heading=Math.atan2(p.ly,p.lx)+turn;c.vx=Math.cos(c.heading)*speed;c.vy=Math.sin(c.heading)*speed;c.awaitingStart=false;}
 for(let i=0;i<900;i++){
  const u=i<500?{throttle:i%90<60?1:0,steer:Math.sin(i*.03),brake:0,left:i%70<20?1:0,right:i%110<30?1:0}:recognitionInput(cars[0]);for(const c of cars)c.step({...u},1/120);
  if(cars[0].wallImpactSpeed>1.6){crashes++;const b=cars[0].blow;assert(Math.abs(b.speed-cars[0].wallImpactSpeed)<1e-9||b.kind==='ground','the blow is the hardest of the step');noted++;
   const l=Math.hypot(...b.normal);assert(Math.abs(l-1)<.02,'a direction');assert(b.point[0]*b.normal[0]+b.point[2]*b.normal[2]<.2,'into the car, from outside');assert(Math.abs(b.point[0])<OPALA_BODY.halfLength+.4&&Math.abs(b.point[2])<OPALA_BODY.halfWidth+.2,'on the body');real.push(structuredClone(b));}
 }
 const [a,b]=cars.map(state);assert.equal(a.length,b.length);for(let i=0;i<a.length;i++)assert(Object.is(a[i],b[i]),`the same to the last bit (${s} ${turn} ${speed}: ${a[i-1]})`);
}
assert(crashes>5&&noted===crashes,`walls were hit (${crashes})`);

// ------------------------------------------------------------------------------------------------------------- the models
async function load(name){
 const b=fs.readFileSync(new URL('../teste/assets/'+name,import.meta.url)),n=b.readUInt32LE(12),json=JSON.parse(b.subarray(20,20+n).toString()),bin=b.subarray(20+n+8),strip=o=>{if(o&&typeof o==='object')for(const k of Object.keys(o)){if(/Texture$/.test(k))delete o[k];else strip(o[k]);}};
 // (Node has no pictures: the materials keep their names and colours)
 for(const m of json.materials)strip(m);for(const k of ['images','textures','samplers'])delete json[k];for(const k of ['extensionsUsed','extensionsRequired'])json[k]=json[k]?.filter(x=>x!=='EXT_texture_webp');
 let text=Buffer.from(JSON.stringify(json));while(text.length%4)text=Buffer.concat([text,Buffer.from(' ')]);const head=Buffer.alloc(20),mid=Buffer.alloc(8),total=28+text.length+bin.length;head.writeUInt32LE(0x46546C67,0);head.writeUInt32LE(2,4);head.writeUInt32LE(total,8);head.writeUInt32LE(text.length,12);head.writeUInt32LE(0x4E4F534A,16);mid.writeUInt32LE(bin.length,0);mid.writeUInt32LE(0x004E4942,4);
 const all=Buffer.concat([head,text,mid,bin]);return(await new GLTFLoader().parseAsync(all.buffer.slice(all.byteOffset,all.byteOffset+total),'')).scene;
}
const sum=g=>{let h=2166136261;for(const a of [...Object.values(g.attributes),g.index])if(a){const v=new Uint8Array((a.data??a).array.buffer,(a.data??a).array.byteOffset,(a.data??a).array.byteLength);for(let i=0;i<v.length;i+=7)h=Math.imul(h^v[i],16777619);}return h;};
const placed=(part,g=part.mesh.geometry,count=g.attributes.position.count)=>{const p=g.attributes.position,out=new Float32Array(count*3),v=new THREE.Vector3();for(let i=0;i<count;i++)v.fromBufferAttribute(p,i).applyMatrix4(part.matrix).toArray(out,i*3);return out;};
const materialName=p=>[p.mesh.material].flat()[0].name;
const triangle=new THREE.Triangle(),spot=new THREE.Vector3(),near=new THREE.Vector3(),cross=new THREE.Vector3();
const HITS=[['side',[.2,.5,.93],[0,0,-1]],['nose',[2.35,.5,.1],[-1,0,0]],['corner',[2.3,.5,-.85],[-.8,0,.6]],['tail',[-2.25,.5,-.3],[1,0,0]]];
const report=[];
for(const [file,kind] of [['opala99_assinaturas_omp.glb','opala'],['opala99_seiva_danilo.glb','opala'],['fusca_v2.glb','fusca']]){
 const root=await load(file),twin=root.clone(true),body=BODIES[kind],parts=dentParts(root),hard=hardPoints(root,body),skin=skinPoints(parts.filter(p=>!p.lens).map(p=>({geometry:p.intact,matrix:p.matrix}))),came=parts.map(p=>p.mesh.geometry),sums=came.map(sum),view=new DentView(parts);
 const paint=parts.filter(p=>/^(Pintura_preta|Pintura_fusca|Paralama_fusca|Faixa_amarela)$/.test(materialName(p))),stickers=parts.filter(p=>p.lift>0);assert(parts.length>20&&paint.length&&(kind==='fusca'||stickers.length>8));
 root.traverse(o=>{if(o.isMesh&&hardMesh(o))assert(!parts.some(p=>p.mesh===o),'what is hard is never handed over: '+o.name);});
 for(const [side,point,normal] of HITS){
  const place=kind==='fusca'?[Math.max(-1.95,Math.min(2.0,point[0])),point[1],point[2]*.82]:point,n=new THREE.Vector3(...normal);let shallower=0;
  for(const speed of [2.2,5,10,20]){
   const work=new Bodywork({body,hard,skin,seed:5}),field=work.add({point:place,normal,speed,slide:3});work.settle();view.step(work.fields);
   let deepest=0,grown=0,touched=0;
   for(const p of parts){
    const g=p.mesh.geometry;if(g===p.intact)continue;touched++;const count=p.vertices,before=placed(p,p.intact),after=placed(p,g,count),I=g.index.array;grown+=p.triangles-(p.intact.index?.count??p.intact.attributes.position.count)/3;
    for(let i=0;i<after.length;i++)assert(Number.isFinite(after[i]),`${side} ${speed} ${materialName(p)}: a number`);for(let t=0;t<p.triangles*3;t++)assert(I[t]<count,'an index within the vertices');
    const N=g.attributes.normal?.array;if(N)for(let i=0;i<count;i++){const l=Math.hypot(N[i*3],N[i*3+1],N[i*3+2]);assert(Number.isFinite(l)&&(l>.5&&l<1.5||i<before.length/3),'a normal');}
    for(let i=0;i<before.length/3;i++){
     const dx=after[i*3]-before[i*3],dy=after[i*3+1]-before[i*3+1],dz=after[i*3+2]-before[i*3+2],far=[0,1,2].some(k=>before[i*3+k]<field.lo[k]-.1||before[i*3+k]>field.hi[k]+.1);
     if(far)assert(dx*dx+dy*dy+dz*dz<1e-10,'nothing moves away from the dent');else deepest=Math.max(deepest,dx*n.x+dy*n.y+dz*n.z);
    }
    // Only near the dent are the triangles split.
    for(let i=before.length/3;i<count;i++)assert([0,1,2].every(k=>after[i*3+k]>field.lo[k]-.4&&after[i*3+k]<field.hi[k]+.4),'new vertices near the dent');
   }
   // (the Fusca's engine stands right behind its tail)
   const [low,high]={2.2:[0,.012],5:[.015,.065],10:[.06,.19],20:[kind==='fusca'?.09:.12,.34]}[speed];assert(deepest>=low&&deepest<=high,`${file} ${side} at ${speed} m/s: ${deepest.toFixed(3)} m deep`);assert(deepest>=shallower-.01);shallower=deepest;assert(grown<45000,`${side} ${speed}: ${grown} triangles more`);if(speed===10)report.push(`${side} ${deepest.toFixed(2)}`);
   if(speed<10){view.restore();continue;}
   // The wheels turn free: no metal within a tyre that was not there before.
   for(const p of parts){const g=p.mesh.geometry;if(g===p.intact)continue;const before=placed(p,p.intact),after=placed(p,g,p.vertices),inside=(a,i)=>body.wheels.some(([x,y,z])=>Math.hypot(a[i*3]-x,a[i*3+1]-y)<body.radius&&Math.abs(Math.abs(a[i*3+2])-z)<body.half);
    for(let i=0;i<before.length/3;i++)if(inside(after,i))assert(inside(before,i)||Math.abs(Math.hypot(after[i*3]-before[i*3],after[i*3+1]-before[i*3+1],after[i*3+2]-before[i*3+2]))<.02,`${side} ${speed}: ${materialName(p)} in a wheel`);}
   // The cage stays inside: where one of its tubes stood behind the skin, the skin is still in front of it.
   const lay=new THREE.Vector3(...place),u=new THREE.Vector3(...field.u),v=new THREE.Vector3(...field.v),cells=new Map(),cell=(x,y,z)=>{spot.set(x,y,z).sub(lay);return [Math.round(spot.dot(u)/.03)*4096+Math.round(spot.dot(v)/.03),spot.dot(n)];};
   for(const p of paint){const g=p.mesh.geometry;if(g===p.intact)continue;const before=placed(p,p.intact),after=placed(p,g,p.vertices);for(let i=0;i<before.length/3;i++){const [k,q]=cell(before[i*3],before[i*3+1],before[i*3+2]),q2=(after[i*3]-lay.x)*n.x+(after[i*3+1]-lay.y)*n.y+(after[i*3+2]-lay.z)*n.z;(cells.get(k)??cells.set(k,[]).get(k)).push([q,q2]);}}
   let bars=0;for(let i=0;i<hard.length;i+=4){if(hard[i+3]!==Math.fround(.022))continue;const [k,q]=cell(hard[i],hard[i+1],hard[i+2]);for(const [was,is] of cells.get(k)??[])if(was<q-.02&&is>was+.004){bars++;assert(is<q+.004,`${file} ${side} ${speed}: a bar of the cage through the skin (${was.toFixed(3)} ${is.toFixed(3)} ${q.toFixed(3)})`);}}
   // The stickers lie on the metal they are glued to: over it, and by a few millimetres.
   const sheets=paint.filter(p=>p.mesh.geometry!==p.intact).map(p=>({at:placed(p,p.mesh.geometry,p.vertices),I:p.mesh.geometry.index.array,n:p.triangles,was:placed(p,p.intact),J:p.intact.index.array,m:p.intact.index.count/3}));
   const gap=(at,I,count,x,y,z)=>{spot.set(x,y,z);let best=9,over=0;for(let t=0;t<count;t++){const a=I[t*3]*3;if(Math.abs(at[a]-x)>.14||Math.abs(at[a+1]-y)>.14||Math.abs(at[a+2]-z)>.14)continue;triangle.a.fromArray(at,a);triangle.b.fromArray(at,I[t*3+1]*3);triangle.c.fromArray(at,I[t*3+2]*3);triangle.closestPointToPoint(spot,near);const d=near.distanceTo(spot);if(d<best){best=d;triangle.getNormal(cross);over=cross.dot(near.sub(spot))<0?1:-1;}}return best*over;};
   let checked=0,under=0;for(const p of stickers){const g=p.mesh.geometry;if(g===p.intact)continue;const before=placed(p,p.intact),after=placed(p,g,p.vertices),many=before.length/3,step=Math.max(1,Math.floor(many/25));
    for(let i=0;i<many;i+=step){const move=Math.hypot(after[i*3]-before[i*3],after[i*3+1]-before[i*3+1],after[i*3+2]-before[i*3+2]);if(move<.02)continue;let was=9,now=9;for(const s of sheets){const a=gap(s.was,s.J,s.m,before[i*3],before[i*3+1],before[i*3+2]),b=gap(s.at,s.I,s.n,after[i*3],after[i*3+1],after[i*3+2]);if(Math.abs(a)<Math.abs(was))was=a;if(Math.abs(b)<Math.abs(now))now=b;}
     if(Math.abs(was)>.006)continue;checked++;if(now<-.0005)under++;assert(now>-.003&&now<.022,`${side} ${speed}: ${materialName(p)} ${(now*1000).toFixed(1)} mm off the metal (${(was*1000).toFixed(1)} before, moved ${(move*100).toFixed(1)} cm)`);}}
   assert(under<=checked*.05,`${side} ${speed}: ${under} of ${checked} places of the stickers under the paint`);if(process.env.AMASSADOS)console.log(file,side,speed,'adesivos',checked,'sob a lata',under);
   if(kind==='opala'&&side!=='tail')assert(checked>6,`${side} ${speed}: stickers looked at (${checked})`);
   view.restore();
  }
 }
 // Rolled over: the roof gives a little in its middle, less at its frame.
 {const work=new Bodywork({body,hard,skin,seed:2}),field=work.add({point:[-.1,1.33,.15],normal:[0,-.99,-.1],speed:12,slide:8,kind:'ground'});work.settle();view.step(work.fields);let middle=0,frame=0;
  for(const p of paint){const g=p.mesh.geometry;if(g===p.intact)continue;const a=placed(p,p.intact),b=placed(p,g,a.length/3);for(let i=0;i<a.length;i+=3)if(a[i+1]>1.2){const d=a[i+1]-b[i+1];if(Math.abs(a[i+2])<.35&&a[i]>-.5&&a[i]<.2)middle=Math.max(middle,d);else if(a[i]>.42)frame=Math.max(frame,d);}}
  assert(middle>.02&&middle<.12&&frame<.05,`${file}: the roof ${middle.toFixed(3)} m down, its frame ${frame.toFixed(3)}`);assert(field.most>.05);view.restore();}
 // Back to the very geometry it came with; its twin, which shares it, never changed.
 parts.forEach((p,i)=>{assert.equal(p.mesh.geometry,came[i]);assert.equal(sum(came[i]),sums[i],'the shared geometry as it came');});
 const mine=new Set(came);twin.traverse(o=>{if(o.isMesh&&!hardMesh(o))assert(mine.has(o.geometry));});

 if(kind==='fusca')continue;
 // In slices or in one go, the same dents; the drawing changed under them (the paint key) wears them again.
 const shop=new BodyShop(),car={},other=root.clone(true);let shown=root;shop.add(car,{body,hard,skin,views:()=>[{key:shown,parts:()=>dentParts(shown)}]});
 shop.hit(car,{point:[2.35,.5,.1],normal:[-1,0,0],speed:14,slide:2,kind:'wall'},0);shop.hit(car,{point:[.2,.5,.93],normal:[0,0,-1],speed:9,slide:6,kind:'wall'},3);let frames=1;while(!shop.update(.4))frames++;assert(frames>4,`in slices (${frames})`);
 const whole=dentParts(other),again=new DentView(whole);again.step(shop.of(car).fields);const worn=dentParts(root);
 worn.forEach((p,i)=>{const a=p.mesh.geometry,b=whole[i].mesh.geometry;assert.equal(a===p.intact,b===whole[i].intact);if(a===p.intact)return;assert.equal(a.drawRange.count,b.drawRange.count);const x=a.attributes.position.array,y=b.attributes.position.array;for(let k=0;k<Math.min(x.length,y.length);k++)assert.equal(x[k],y[k]);});
 again.restore();const third=straightened(root.clone(true));third.traverse(o=>{if(o.isMesh)assert(!o.geometry.userData.intact,'a clone of a dented car is straight');});shown=third;shop.update(1e4);
 assert(dentParts(root).every(p=>p.mesh.geometry===p.intact),'the drawing left behind is straight');assert(dentParts(third).some(p=>p.mesh.geometry!==p.intact),'and the new one dented');
 // Box 99 beats out what is near the part it mended; the rest stays until everything is.
 assert.equal(shop.repair(car,[2.1,.5,0],1.05),1);assert.equal(shop.of(car).fields.length,1);shop.update(1e4);assert.equal(shop.repair(car),1);shop.update(1e4);assert(dentParts(third).every(p=>p.mesh.geometry===p.intact),'straight again');
 // Blow upon blow on the same place: deeper, never past what leaves it a car.
 const work=new Bodywork({body,hard,skin,seed:9});for(let i=0;i<12;i++)work.add({point:[.2,.5,.93],normal:[0,0,-1],speed:20,slide:0},i*2);work.settle();let pushed=0;for(let i=0;i<skin.length;i+=3)pushed=Math.max(pushed,Math.hypot(work.skin[i]-skin[i],work.skin[i+1]-skin[i+1],work.skin[i+2]-skin[i+2]));assert(pushed>.25&&pushed<.42,`twelve blows at 72 km/h: ${pushed.toFixed(2)} m`);
 for(let i=0;i<300;i++)work.add({point:[Math.sin(i)*2,.5,.93*(i%2?1:-1)],normal:[0,0,i%2?-1:1],speed:2+i%4,slide:9},100+i*2);assert(work.fields.length<=39,`a list with an end (${work.fields.length})`);
}
// As deep as the speed: a scuff under 3 m/s.
assert.equal(dentDepth(2.5),0);assert(dentDepth(3)<.01);assert(dentDepth(5)>.02&&dentDepth(5)<.045);assert(dentDepth(10)>.09&&dentDepth(10)<.14);assert(dentDepth(60)<=DENT.cap);
// One crash touches for many steps: one dent, deeper if the later touch was much harder.
{const w=new Bodywork({});w.add({point:[2,.5,0],normal:[-1,0,0],speed:9},0);w.add({point:[2,.5,.1],normal:[-1,0,0],speed:9.5},.05);assert.equal(w.fields.length,1);w.add({point:[2,.5,.1],normal:[-1,0,0],speed:16},.1);assert.equal(w.fields.length,2);w.add({point:[2,.5,0],normal:[-1,0,0],speed:9},2);assert.equal(w.fields.length,3);assert.equal(w.add({point:[0,0,0],normal:[0,1,0],speed:9},4),null,'the floor under the car is not its skin');}
// Two cars: the one behind on the nose, the one ahead on the tail, whichever way they head.
for(const h of [0,1.1,-2.4]){const c=Math.cos(h),s=Math.sin(h),behind={x:10,y:5,heading:h},ahead={x:10+4.5*c,y:5+4.5*s,heading:h},hit={speed:12,point:[10+2.25*c,5+2.25*s],normal:[c,s]},a=structuredClone(carBlow(hit,behind,1)),b=structuredClone(carBlow(hit,ahead,-1));
 assert(a.point[0]>2&&a.normal[0]<-.99,'his nose');assert(b.point[0]<-2&&b.normal[0]>.99,'the other\'s tail');assert(a.speed>6&&a.speed<9);}

// The windscreen cracks after a hard blow on the nose or the roof alone.
{const cracks=RaceBodywork.prototype.cracks,at=(speed,normal,y=.5)=>cracks([{speed,normal,point:[1,y,0]}]);assert.equal(cracks([]),0);assert.equal(at(10,[-1,0,0]),0);assert(at(20,[-1,0,0])>.2&&at(60,[-1,0,0])<.6);assert.equal(at(30,[0,0,-1]),0);assert(at(10,[0,-1,0],1.3)>0);}

// ---------------------------------------------------------------------------------- online: a blow told to the other windows
{const wire=v=>JSON.parse(JSON.stringify(v)),near=(a,b,by)=>a.every((v,i)=>Math.abs(v-b[i])<=by);
 // Every blow of the crashes above gets there as it was, in a few bytes.
 for(const b of real){const v=wire(packBlow(7,b)),r=readBlow(v);assert(r&&r.kind===b.kind&&Math.abs(r.speed-b.speed)<.006&&near(r.point,b.point,.006)&&near(r.normal,b.normal,.02),JSON.stringify([b,v]));assert(JSON.stringify(v).length<70);}
 const good=packBlow(3,{speed:12,slide:2,kind:'post',point:[2.3,.5,-.4],normal:[-1,0,0]});assert(readBlow(good));
 for(const [i,v] of [[0,-1],[0,1000],[0,1.5],[1,3],[1,-1],[1,.5],[2,1.5],[2,61],[2,NaN],[2,'9'],[2,null],[2,Infinity],[3,-1],[4,9],[5,-4],[6,2],[7,.2],[8,1.02],[9,5]]){const bad=[...good];bad[i]=v;assert.equal(readBlow(bad),null,`${i}: ${v}`);}
 for(const bad of [null,undefined,'x',{},[],good.slice(1),[...good,0]])assert.equal(readBlow(bad),null);
 assert(readBlow(packBlow(5000,{speed:900,slide:1e9,kind:'ground',point:[99,99,-99],normal:[0,-1,0]})).speed===60,'what goes out is within the limits');
 // A car's state is as long as in the published games, which refuse any other; the blow goes beside it, and a state or a
 // snapshot without one, from an older game, still reads.
 const car=new TestCar(track);car.reset(100);const state=packCar(car),id='0123abcd';assert.equal(state.length,27);assert.equal(CAR_FIELDS.length,27);assert(readCar(state));
 const told={t:'state',from:id,race:id,seq:1,lat:0,car:state},snap=x=>({t:'snap',from:id,race:id,seq:1,cars:[['64',0,state,...(x?[x]:[])]]});
 assert(validMessage(told)&&validMessage({...told,ba:good})&&!validMessage({...told,ba:[1,2]}));assert(validMessage(snap())&&validMessage(snap({g:1}))&&validMessage(snap({g:1,ba:good}))&&!validMessage(snap({ba:'x'})));assert(validExtra({ba:good})&&!validExtra({ba:null}));
 // Who tells: a crash that touches for a quarter of a second is one blow, the hardest; told with each state for .2 s.
 const teller=new BlowTeller(()=>.9995),c={},hit=(speed,x=2.3)=>({speed,slide:0,kind:'wall',point:[x,.5,0],normal:[-1,0,0]}),run=(from,to,blow)=>{const out=[];for(let i=Math.round(from*120);i<Math.round(to*120);i++){const b=blow?.(i/120);if(b)teller.note(c,b);if(i%4===0){const w=teller.word(c,i/120);if(w)out.push(w);}}return out;};
 assert.equal(teller.word(c,0),null);const first=run(0,1,t=>t<.24?hit(t<.02?12:9-t*9):null);assert(first.length>=5&&first.length<=8&&first.every(w=>w[0]===0&&w[2]===12),JSON.stringify(first));
 const second=run(1,2,t=>t<1.01?hit(5):t>1.09&&t<1.1?hit(11):t>1.12&&t<1.14?hit(4,-2.2):null);assert.deepEqual([...new Set(second.map(w=>w[0]+':'+w[2]+':'+w[4]))],['1:5:2.3','2:11:2.3','3:4:-2.2'],'much harder at once; elsewhere on the car in its turn');
 assert(new Set(run(2,12,()=>hit(2.2)).map(w=>w[0])).size<=11,'scraping along a wall: one a second');assert.equal(teller.word({},0),null);const d={};teller.note(d,{...hit(20),kind:'car'});assert.equal(teller.word(d,99),null,'car against car is not told');
 // Who hears: each once; however many are sent, a few at once, then one or two a second, and an end to them.
 const gate=new BlowGate(),say=(n,speed=20)=>packBlow(n%1000,hit(speed));assert.equal(gate.take(say(1),0,40).speed,20);assert.equal(gate.take(say(1),.03,40),null);assert.equal(gate.take(say(2,55),1,10).speed,16,'no harder than the car was fast');assert.equal(gate.take([1],2,40),null);
 let taken=0;for(let i=0;i<3000;i++)if(gate.take(say(i+5),3+i/300,40))taken++;assert(taken>=15&&taken<=21,`ten seconds of a flood: ${taken}`);for(let i=0;i<9000;i++)if(gate.take(say(i),20+i/3,40))taken++;assert.equal(gate.count,120);
 // A car handed to the network just after a hit does not hit again at every step; a blow told is one step of it.
 const mine=new TestCar(track);mine.reset(100);mine.noteBlow(2.3,0,0,-1,0,0,14,0,'wall');mine.wallImpactSpeed=mine.crashImpactSpeed=14;assert.equal(mine.blow.speed,14);const remote=new RemoteCar(mine);remote.drive(mine,1/120);assert.deepEqual([mine.blow.speed,mine.wallImpactSpeed,mine.crashImpactSpeed],[0,0,0],'handed over: its last blow is gone');
 {const b=new RemoteCar();mine.blow.speed=9;b.drive(mine,1/120);assert.equal(mine.blow.speed,0,'not heard from yet: the same');}
 const heard=[];remote.hit(readBlow(good));for(let i=0;i<5;i++){remote.drive(mine,1/120);heard.push(mine.blow.speed);}assert.deepEqual(heard,[12,0,0,0,0]);assert.deepEqual([mine.blow.kind,...mine.blow.point],['post',2.3,.5,-.4]);for(let i=0;i<50;i++)remote.hit(readBlow(good));assert(remote.blows.length<=3);
 // The same dent as in the window that steps it, however long that car's clock has stood still; and the relay goes on.
 const race={field:{time:3},rivals:[]},shop=new RaceBodywork({car:()=>null,race:()=>race}),relay=shop.told=new BlowTeller(()=>0);mine.remote=true;shop.shop.add(mine,{body:BODIES.opala,views:()=>[]});
 for(const time of [3,5]){race.field.time=time;Object.assign(mine.blow,{speed:12});shop.blow(mine);mine.blow.speed=0;shop.blow(mine);}assert.equal(shop.shop.of(mine).fields.length,2,'the second blow on the same place, two seconds later');assert.equal(relay.word(mine,9)[2],12,'the host tells the others');}

// A headlamp broken in the crash lights the road no more; its other side does, and both once it is mended.
{const body=new RaceBodywork({car:()=>mine,race:()=>null}),mine={clock:1},{lamps}=LAMP_SETS.milha,holder=new THREE.Group(),lights=new PlayerHeadlights(holder);body.shop.add(mine,{body:BODIES.opala,views:()=>[]});lights.install(true);lights.on(true);const full=lights.info().intensity;
 const road=()=>{const sides=body.beams(null,lamps);lights.setSides(sides);const n=updateRoadLamps([{obj:holder,set:'milha',head:1,tail:0,own:true,sides}],new THREE.Vector3());return [n,...(n?[ROAD_LAMPS.roadLampPos.value[0].z,ROAD_LAMPS.roadLampPos.value[0].w]:[])];},whole=road();assert.deepEqual(whole.slice(0,2),[1,0]);
 body.hit(mine,{speed:4,slide:0,kind:'wall',point:[2.3,.55,-.6],normal:[-1,0,0]});body.shop.update(1e4);assert.deepEqual(road(),whole,'a small dent leaves them lit');
 mine.clock=5;body.hit(mine,{speed:16,slide:0,kind:'post',point:[2.3,.55,-.6],normal:[-1,0,0]});body.shop.update(1e4);const one=road();assert(one[0]===1&&one[1]>.5&&Math.abs(one[2]-whole[2]/2)<1e-6,JSON.stringify([whole,one]));assert.deepEqual(lights.lights.map(l=>l.intensity),[0,full],'the left one out');
 mine.clock=9;body.hit(mine,{speed:16,slide:0,kind:'post',point:[2.3,.55,.6],normal:[-1,0,0]});body.shop.update(1e4);assert.equal(road()[0],0,'both out');body.shop.repair(mine);assert.deepEqual(road(),whole,'mended');assert.deepEqual(lights.lights.map(l=>l.intensity),[full,full]);}

// ----------------------------------------------------------------------------------------------------- what flies off the car
{const scene=new THREE.Scene(),pieces=new CrashParts(scene),car={vx:12,vy:3,sample:(x,y)=>({z:7+x*.01})},meshes=[];scene.traverse(o=>{if(o.isMesh)meshes.push(o);});
 assert(meshes.length===2&&meshes.every(m=>!m.visible),'two draws, none while nothing lies about');pieces.burst({speed:2.5,point:[0,0]},car);assert.equal(pieces.info().active,0);
 const count=speed=>{pieces.reset();pieces.update(1,car);pieces.burst({speed,point:[5,2],normal:[1,0],kind:'wall'},car,[new THREE.Color(1,0,0)]);return pieces.info();};
 const low=count(5),mid=count(11),high=count(24);assert(low.active>5&&low.active<mid.active&&mid.active<high.active&&high.large>low.large,'more, and larger, the harder');
 pieces.burst({speed:24,point:[5.2,2],normal:[1,0],kind:'wall'},car);assert.equal(pieces.info().total,high.total,'one crash, one burst');
 for(let i=0;i<400;i++)pieces.update(1/60,car);assert(meshes.some(m=>m.visible));for(const pool of [pieces.large,pieces.small])for(const p of pool.items)if(p.life>0&&!p.spark){assert(p.at.toArray().every(Number.isFinite));assert(p.at.y>=7+p.at.x*.01-.03&&p.at.y<7.6+p.at.x*.01,`on the road (${p.at.y-7-p.at.x*.01})`);assert(p.still||p.v.length()<2,'at rest');}
 const written=pieces.large.mesh.instanceMatrix.version;pieces.update(1/60,car);pieces.update(1/60,car);assert(pieces.large.mesh.instanceMatrix.version<=written+2);
 for(let i=0;i<900;i++)pieces.update(1/60,car);assert.equal(pieces.info().active,0);assert(meshes.every(m=>!m.visible),'gone, and no draw left');
 for(let i=0;i<30;i++){pieces.update(1,car);pieces.burst({speed:30,point:[i*9,0]},car);}assert(pieces.info().active<=pieces.info().capacity);}
console.log(`Amassados: a física igual até o último bit em ${crashes} batidas; 5 a 20 m/s em três carros (a 10 m/s: ${report.slice(0,4).join(', ')} m), adesivos na lata, rodas e gaiola livres, volta à forma de fábrica, destroços no chão; na sala online cada batida chega uma vez às outras janelas (${real.length} conferidas), com limite, e o farol quebrado apaga o seu facho.`);
