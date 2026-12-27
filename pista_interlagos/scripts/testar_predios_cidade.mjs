// Os predios e casas de todos os circuitos (teste/town-buildings.js): de pe no chao que aparece (nem enterrados, nem no
// ar), dentro da pegada e da altura medidas, os mesmos a cada carga, sem numero quebrado, e dentro do orcamento de pecas,
// triangulos e desenhos de cada nivel do cenario. Perto da pista nenhuma porta ou janela cortada pelo chao, e nenhuma porta
// acima da calcada sem degraus ou rampa.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from '../teste/node_modules/three/build/three.module.js';
import {fitGround,groundHeight} from '../teste/track-clearance.js';
import {createHorizon,random} from '../teste/landscape.js';
import {Town,TOWN_LEVELS,STYLE,townHash} from '../teste/town-buildings.js';

const only=process.argv.slice(2),folder=new URL('../dados/',import.meta.url),files=fs.readdirSync(folder).filter(f=>/^pista(_\w+)?\.json$/.test(f)&&(!only.length||only.some(o=>f.includes(o))));
// Tudo o que se ve de um lugar, sem o corte do que fica fora da tela: o teto do que uma cena pode pedir.
const shown=(town,x,y,z)=>{town.update({position:new THREE.Vector3(x,z+1.5,-y),fov:60});let draws=0,triangles=0;for(const m of town.root.children)if(m.visible){draws++;triangles+=m.count*m.geometry.index.count/3;}return {draws,triangles};};
// O teto de cada nivel (o Minhocao no meio da cidade; a Pampulha em desenhos): sem corte de tela, longe e perto juntos.
const BUDGET={basico:{draws:230,ktri:350,mb:8.5},leve:{draws:230,ktri:410,mb:9},completo:{draws:310,ktri:900,mb:16.5},denso:{draws:350,ktri:1130,mb:18}};
// ---------- As aberturas: o sorteio do proprio shader (town-buildings.js FRAGMENT_FACE), refeito aqui vao por vao.
const f32=Math.fround,S=STYLE;
// O que cada modulo abre: de onde a onde, na altura e na largura do vao.
const HOLE={0:[.307,.77,.223,.775],1:[.307,.77,.221,.775],2:[.307,.77,.223,.775],3:[.049,.771,.223,.777],4:[.305,.787,.205,.793],5:[.305,.785,.207,.793],6:[.484,.719,.402,.598],7:[.205,.807,.107,.891],8:[.023,.83,.062,.939],9:[.023,.83,.062,.939],10:[.002,.83,.057,.941],11:[.002,.83,.062,.998],
 12:[.309,.799,0,1],13:[.309,.799,0,1],14:[.309,.799,0,1],15:[.309,.799,0,1],16:[.049,.926,.053,.951],17:[.051,.924,.037,.998],18:[0,1,0,1],19:[0,1,0,1],20:[0,.891,0,.924],21:[0,.891,.055,.945],22:[0,.941,.076,.924],23:[0,.807,.115,.879],24:[.324,.715,.244,.752],25:[0,.729,.316,.686],26:[0,1,.102,.896]};
const DOORS=new Set([20,21,22,23,25,26]);
function moduleAt(st,x,y,N,F,seed,own,mask,shut){
 const h=townHash(x,y,seed),column=st===S.SLIDE||st===S.BALCONY||st===S.SHUTTER||st===S.SERVICE||st===S.PARTY?townHash(Math.min(x,N-1-x),-7,seed):[1,1,1],bath=N>2.5?column[0]:1;let m=0;
 switch(st){
  case S.SLIDE:case S.BALCONY:case S.SHUTTER:m=st===S.BALCONY&&mask>>x&1?(h[0]<.36?8:h[0]<.7?9:h[0]<.88?10:11):bath<.2?(bath<.05?7:6):st===S.SHUTTER?(h[0]<.38?4:h[0]<.76?5:h[0]<.9?1:-1):h[0]<.4?-1:h[0]<.7?1:h[0]<.88?2:3;break;
  case S.OFFICE:m=12;break;case S.GRID:m=16;break;case S.FINS:m=17;break;case S.CURTAIN:m=18;break;
  case S.SHOPS:m=x===mask?22:h[0]<.42?20:h[0]<.93?21:23;break;
  case S.LOBBY:m=x===mask?22:h[0]<.3?23:h[0]<.55?24:h[0]<.7?7:0;break;
  case S.BASE:m=h[0]<.3&&y<.5?23:h[0]<.45?6:0;break;
  case S.HOUSE:m=y<.5?(N<1.5?(own[0]<.5?25:24):x===mask?25:x===N-1&&N>2.5&&own[0]<.6?26:24):own[1]<.4?1:own[1]<.7?5:-1;break;
  case S.HOUSE_SIDE:m=h[0]<.26?24:h[0]<.46?6:0;break;
  case S.SERVICE:m=x===Math.floor(own[1]*N)&&own[0]<.7?7:column[0]<.38?6:column[0]<.86?(h[0]<.5?-1:h[0]<.8?2:1):0;break;
  case S.PARTY:m=column[1]<.12&&h[0]<.8?6:0;break;
  case S.SHED:m=y<.5?(h[0]<.3?26:h[0]<.55?20:h[0]<.7?23:0):h[0]<.35?15:0;break;
  case S.SHED_SIDE:m=y>F-1.5&&h[0]<.8?(own[0]<.5?17:15):0;break;
  case S.SHEET_SIDE:m=F>1.5&&y>F-1.5&&townHash(Math.floor(x/3),-9,seed)[0]<.45?17:0;break;
  case S.GATE:m=x===mask?25:26;break;
  case S.DOOR:m=23;break;case S.HATCH:m=6;break;case S.GRILLE:m=24;break;
 }
 if(m===-1)m=30;
 if(shut&&y<.5&&m&&!(shut<16?x<shut-1.5:x>N-(shut-16)-.5)){if(st===S.SHOPS||st===S.LOBBY||st===S.HOUSE){if(DOORS.has(m))m=h[1]<.6||st===S.HOUSE?24:h[1]<.85?7:0;}else m=0;}
 return m;
}
HOLE[30]=HOLE[0];
// Cada abertura das caixas que keep(x, y) deixa: f({layer, st, x, y, nx, ny: para fora, a: pontas e meio, z0, z1: pe e topo}).
function openings(town,keep,f){
 const C=[[-.5,.5],[.5,.5],[.5,-.5],[-.5,-.5]];
 for(const mesh of town.root.children){if(!/_(box|slab)$/.test(mesh.name))continue;const A=mesh.geometry.attributes.tA.array,B=mesh.geometry.attributes.tB.array;
  for(let i=0;i<mesh.count;i++){const e=mesh.instanceMatrix.array.subarray(i*16,i*16+16);if(!keep(e[12],-e[14]))continue;
   const sides=A[i*4+1],F=A[i*4+3],tz=A[i*4+2],flags=Math.floor(tz/64),sx=Math.hypot(e[0],e[2]),sy=e[5],sz=Math.hypot(e[8],e[10]);
   for(let k=0;k<4;k++){const st=Math.floor(sides/64**k)%64,L=k%2?sz:sx,crop=st===S.DOOR||st===S.HATCH||st===S.GRILLE,N=Math.max(1,Math.floor(L/Math.max(.5,B[i*4])+.5)),seed=f32(A[i*4]+f32(k*f32(.137)));if(st===S.UNIT)continue;
    const front=k===0&&(st===S.SHOPS||st===S.LOBBY||st===S.HOUSE||st===S.SHED||st===S.GATE),mask=front?B[i*4+1]%64:B[i*4+1],shut=k===0&&!front?0:k===0?Math.floor(B[i*4+1]/64):flags>>5*k-2&31,own=townHash(-9,-9,seed);
    const q=C[k],r=C[(k+1)%4],at=u=>{const a=q[0]+(r[0]-q[0])*u,b=q[1]+(r[1]-q[1])*u;return [e[12]+a*e[0]+b*e[8],-(e[14]+a*e[2]+b*e[10])];},n=[[0,1],[1,0],[0,-1],[-1,0]][k],nx=n[0]*e[0]/sx+n[1]*e[8]/sz,ny=-(n[0]*e[2]/sx+n[1]*e[10]/sz);
    for(let x=0;x<N;x++)for(let y=0;y<Math.round(F);y++){const layer=moduleAt(st,x,y,N,F,seed,own,mask,shut);if(!layer)continue;
     const h=crop?[0,1,0,1]:HOLE[layer],a=at((x+h[2])/N),c=at((x+(h[2]+h[3])/2)/N),b=at((x+h[3])/N);
     f({layer,st,k,x:c[0],y:c[1],nx,ny,a:[a,c,b],z0:e[13]+sy*(y+h[0])/F,z1:e[13]+sy*(y+h[1])/F,name:mesh.name});}}}}
}
// Onde se pisa: os topos das caixas e das rampas, em quadras de 8 m. O mais alto abaixo de zmax num ponto.
function surfaces(town,keep){
 const G=8,grid=new Map();
 for(const mesh of town.root.children){const kind=/_(box|slab|roof)$/.exec(mesh.name)?.[1];if(!kind)continue;const T=mesh.geometry.attributes.tB.array,a=mesh.instanceMatrix.array;
  for(let i=0;i<mesh.count;i++){const e=a.subarray(i*16,i*16+16);if(!keep(e[12],-e[14]))continue;const lean=T[i*4+1];if(kind==='roof'&&!(lean===-1&&T[i*4]===1))continue;
   const sx=Math.hypot(e[0],e[2]),sz=Math.hypot(e[8],e[10]),r=Math.hypot(sx,sz)/2,p={x:e[12],y:-e[14],sx,sz,ux:e[0]/sx,uy:-e[2]/sx,vx:e[8]/sz,vy:-e[10]/sz,z:e[13],h:e[5],ramp:kind==='roof'};
   for(let u=Math.floor((p.x-r)/G);u<=Math.floor((p.x+r)/G);u++)for(let v=Math.floor((p.y-r)/G);v<=Math.floor((p.y+r)/G);v++){const k=u*65536+v,l=grid.get(k);if(l)l.push(p);else grid.set(k,[p]);}}}
 return (x,y,zmax)=>{let top=-Infinity;for(const p of grid.get(Math.floor(x/G)*65536+Math.floor(y/G))??[]){const dx=x-p.x,dy=y-p.y,u=(dx*p.ux+dy*p.uy)/p.sx,v=(dx*p.vx+dy*p.vy)/p.sz;if(Math.abs(u)>.501||Math.abs(v)>.501)continue;const z=p.z+p.h*(p.ramp?.5-v:1);if(z<=zmax&&z>top)top=z;}return top;};
}
// A saida de uma porta, andada de 10 em 10 cm: o maior degrau ate o chao.
function drop(o,ground,surface){let at=o.z0,worst=0;for(let d=.12;d<4.2;d+=.1){const x=o.x+o.nx*d,y=o.y+o.ny*d,g=ground(x,y)??at,z=Math.max(g,surface(x,y,o.z0+.12));worst=Math.max(worst,at-z);at=z;if(z-g<.02&&d>.3)break;}return worst;}
// Contadas a menos de 150 m da pista, com a frente livre de outro predio: cortadas pelo chao (mais de 25 cm a vista) e portas
// mais de 40 cm acima da calcada sem nada que leve ate elas.
function atStreet(data,town,list,ground){
 const lap=data.samples.filter((_,i)=>i%4===0),G=40,grid=new Map(),near=new Map();let cut=0,hang=0,doors=0;const where=[];
 const far=(x,y)=>{let d=Infinity;for(const s of lap)d=Math.min(d,(s[1]-x)**2+(s[2]-y)**2);return Math.sqrt(d);},keep=(x,y)=>{const k=Math.round(x/20)+':'+Math.round(y/20);if(!near.has(k))near.set(k,far(x,y)<190);return near.get(k);};
 for(const t of list){const r=Math.hypot(t.w,t.d)/2;for(let i=Math.floor((t.x-r)/G);i<=Math.floor((t.x+r)/G);i++)for(let j=Math.floor((t.y-r)/G);j<=Math.floor((t.y+r)/G);j++){const k=i+':'+j,l=grid.get(k);if(l)l.push(t);else grid.set(k,[t]);}}
 const inside=(x,y)=>(grid.get(Math.floor(x/G)+':'+Math.floor(y/G))??[]).some(t=>{const dx=x-t.x,dy=y-t.y,c=Math.cos(t.turn),s=Math.sin(t.turn);return Math.abs(dx*c+dy*s)<t.w/2+.1&&Math.abs(-dx*s+dy*c)<t.d/2+.1;}),surface=surfaces(town,keep);
 openings(town,keep,o=>{
  const z=o.a.map(p=>ground(p[0]+o.nx*.05,p[1]+o.ny*.05));if(z.some(v=>v==null))return;const hi=Math.max(...z),lo=Math.min(...z),sliced=hi>o.z0+.08&&hi<o.z1-.25,over=DOORS.has(o.layer)&&o.z0-lo>.4;
  if(!sliced&&!over||far(o.x,o.y)>=150||[.6,2,4,7].some(d=>inside(o.x+o.nx*d,o.y+o.ny*d)))return;
  if(sliced){cut++;where.push(`cortada ${o.x.toFixed(1)},${o.y.toFixed(1)} modulo ${o.layer}`);}if(over){doors++;if(drop(o,ground,surface)>.4){hang++;where.push(`no alto ${o.x.toFixed(1)},${o.y.toFixed(1)} modulo ${o.layer}`);}}});
 return {cut,hang,doors,where:where.slice(0,6)};
}

// As caixas vao com uma parede de cada par, que o shader vira para o lado da camera (town-buildings.js TURN, refeito aqui): de
// onde quer que se olhe, toda face de frente para a camera esta desenhada, e cada uma virada para fora.
{
 const town=new Town({level:'completo',lap:[[0,0,0,0,0,0,0,1,0]]});town.add([{x:20,y:14,w:14,d:12,h:30,turn:.4,kind:0},{x:44,y:14,w:9,d:12,h:6,turn:.4,kind:1}],{ground:()=>0});town.build();const seen=new Set();
 for(const {geometry:g} of town.root.children){
  if(!['box','slab'].includes(g.name)||seen.has(g.name))continue;seen.add(g.name);const P=g.attributes.position,N=g.attributes.normal,F=g.attributes.tF,ids=g.index.array,v=new THREE.Vector3();assert.equal(P.count,12,`${g.name}: tres faces`);
  let draw=0;const r=random(3);
  for(let turnNo=0;turnNo<1000;turnNo++){
   const m=new THREE.Matrix4().compose(v.set(r()*90-45,r()*9,r()*90-45).clone(),new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),r()*6.3),new THREE.Vector3(.1+r()*40,.1+r()*60,.1+r()*40)),eye=new THREE.Vector3(r()*200-100,r()*90-5,r()*200-100);
   const axis=k=>new THREE.Vector3().setFromMatrixColumn(m,k),toEye=eye.clone().sub(new THREE.Vector3(0,.5,0).applyMatrix4(m)),faces=new Set();
   for(let q=0;q<ids.length;q+=6){
    const c=[ids[q],ids[q+1],ids[q+2]].map(i=>{const at=new THREE.Vector3().fromBufferAttribute(P,i),n=new THREE.Vector3().fromBufferAttribute(N,i);let id=F.getZ(i);
     if(id>29.5){const back=axis(id===30?2:id===31?0:1).dot(toEye)<0;if(id===32){id=4;if(back){at.y=1-at.y;at.z*=-1;n.y*=-1;}}else{id-=30;if(back){at.x*=-1;at.z*=-1;n.x*=-1;n.z*=-1;id+=2;}}}
     return {at:at.applyMatrix4(m),n,id};});
    const out=c[1].at.clone().sub(c[0].at).cross(c[2].at.clone().sub(c[0].at)),world=c[0].n.clone().applyMatrix3(new THREE.Matrix3().getNormalMatrix(m));assert(out.dot(world)>0,`${g.name}: face ${c[0].id} do avesso`);
    if(eye.clone().sub(c[0].at).dot(out)>0)faces.add(c[0].n.toArray().map(Math.round).join());}
   for(const n of [[0,0,1],[1,0,0],[0,0,-1],[-1,0,0],[0,1,0],...(g.name==='slab'?[[0,-1,0]]:[])]){
    const at=new THREE.Vector3(n[0]*.5,.5+n[1]*.5,n[2]*.5).applyMatrix4(m),world=new THREE.Vector3(...n).applyMatrix3(new THREE.Matrix3().getNormalMatrix(m));
    if(eye.clone().sub(at).dot(world)>0){draw++;assert(faces.has(n.join()),`${g.name}: a face ${n} esta a vista e nao foi desenhada`);}}}
  assert(draw>1500);}
 assert.deepEqual([...seen].sort(),['box','slab']);
}
const rows=[];
for(const file of files){
 const data=JSON.parse(fs.readFileSync(new URL(file,folder))),id=file.replace(/^pista_?|\.json$/g,'')||'interlagos';data.meta.id=id;
 const buildings=data.scenery?.buildings,cols=buildings?Object.fromEntries(buildings.columns.map((k,i)=>[k,i])):null,fit=fitGround(data),ground=(x,y)=>groundHeight(data.terrain,fit.heights,x,y);
 const items=()=>data.scenery?.city?.buildings?[]:(buildings?.items??[]).map(b=>({x:b[cols.x],y:b[cols.y],w:b[cols.w],d:b[cols.d],h:b[cols.h],turn:b[cols.heading],kind:b[cols.kind]}));
 const make=(level,horizon=true)=>{const t0=performance.now(),town=new Town({level,lap:data.samples}),list=items();town.add(list,{ground});const near=list.length;let drawn=null,far=[];
  if(horizon){const add=town.add.bind(town);town.add=(l,o)=>{far=l;return add(l,o);};const rural=data.meta.horizon==='rural';drawn=createHorizon(data,null,random(7),{mobile:TOWN_LEVELS[level].small,urban:!rural,rural,town,ground}).drawn;}
  town.build();return {town,near,list,far,drawn,ms:Math.round(performance.now()-t0)};};
 const row={id};
 for(const level of Object.keys(TOWN_LEVELS)){
  const made=make(level),{town,near,list,far,drawn}=made,q=town.audit;
  if(near&&(level==='completo'||level==='basico')){const at=atStreet(data,town,list,ground);assert.equal(at.cut,0,`${id} ${level}: ${at.cut} aberturas cortadas pelo chao: ${at.where}`);assert.equal(at.hang,0,`${id} ${level}: ${at.hang} portas acima da calcada sem degraus: ${at.where}`);row['degraus_'+level]=at.doors;}
  if(level==='completo'){
   // Cada lote (x, y, giro, largura, fundo, piso, pe, altura, chao mais alto, mais baixo, longe, morro: quanto a rua da
   // frente fica abaixo do piso) contra o chao que aparece.
   let sunk=0,air=0,worst=0,n=0,high=0;
   for(let i=0;i<q.length;i+=12){const [x,y,turn,w,d,floor,base,tall,,,out,hill]=q.slice(i,i+12),c=Math.cos(turn),s=Math.sin(turn),at=out?drawn:ground;let street=-Infinity;n++;
    assert([x,y,turn,w,d,floor,base,tall].every(Number.isFinite),`${id}: ${q.slice(i,i+12)}`);assert(tall>=1.5,`${id}: ${tall} m de altura em ${x},${y}`);
    for(let u=0;u<=4;u++)for(let v=0;v<=4;v++){if(u%4&&v%4)continue;const lx=(u/4-.5)*w,lz=(.5-v/4)*d,z=at(x+c*lx+s*lz,y+s*lx-c*lz);if(z==null)continue;
     if(!v)street=Math.max(street,z);const over=z-(v?floor:floor-hill);worst=Math.max(worst,over);if(over>1.2)sunk++;if(base>z+.05){air++;if(process.env.VER)console.log('no ar',id,x,y,w,d,floor,base,z,out);}}
    // (as portas abrem para a rua: um degrau, nao uma varanda)
    if(floor-hill-street>.8&&street>-Infinity)high++;}
   assert.equal(air,0,`${id}: ${air} pontos no ar`);assert(sunk<=n*.004,`${id}: ${sunk} pontos mais de 1,2 m dentro do chao em ${n} lotes (pior ${worst.toFixed(1)} m)`);assert(high<=n*.01,`${id}: ${high} portas no alto em ${n} lotes`);row.lots=n;row.high=high;row.sunk=sunk;row.worst=+worst.toFixed(2);
   // As pecas: numeros inteiros de estilo, e nenhuma fora da pegada mais que uma marquise (os degraus e rampas, junto do chao,
   // ate 3,7 m).
   const m=new THREE.Matrix4(),p=new THREE.Vector3(),all=[...list,...far],G=60,grid=new Map();let pieces=0,out=0;
   for(const t of all){const r=Math.hypot(t.w,t.d)/2+2;for(let i=Math.floor((t.x-r)/G);i<=Math.floor((t.x+r)/G);i++)for(let j=Math.floor((t.y-r)/G);j<=Math.floor((t.y+r)/G);j++){const k=i+':'+j;if(!grid.has(k))grid.set(k,[]);grid.get(k).push(t);}}
   for(const mesh of town.root.children){const A=mesh.geometry.attributes.tA.array;
    for(let i=0;i<mesh.count;i+=mesh.count>4000?5:1){mesh.getMatrixAt(i,m);pieces++;assert(m.elements.every(Number.isFinite),`${id} ${mesh.name}`);assert(Number.isInteger(A[i*4+1])&&A[i*4+1]<16777216&&Number.isInteger(A[i*4+2])&&A[i*4+2]<16777216,`${id} ${mesh.name} estilos`);
     for(const [u,v] of [[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]]){p.set(u,0,v).applyMatrix4(m);const x=p.x,y=-p.z,over=mesh.name.startsWith('Predios_plan')&&p.y+m.elements[5]<(ground(x,y)??-1e9)+1.7?3.7:1.15,near=grid.get(Math.floor(x/G)+':'+Math.floor(y/G))??[];
      if(!near.some(t=>{const dx=x-t.x,dy=y-t.y,c=Math.cos(t.turn),s=Math.sin(t.turn);return Math.abs(dx*c+dy*s)<t.w/2+over&&Math.abs(-dx*s+dy*c)<t.d/2+over;}))out++;}}}
   assert(out<=pieces*.002,`${id}: ${out} cantos fora da pegada em ${pieces} pecas`);row.out=out;
   const again=make(level).town;assert.equal(again.root.children.length,town.root.children.length);town.root.children.forEach((o,k)=>assert.deepEqual(o.instanceMatrix.array.slice(0,320),again.root.children[k].instanceMatrix.array.slice(0,320),`${id}: outra cidade na segunda carga`));
  }
  let worst={draws:0,triangles:0};for(let k=0;k<data.samples.length;k+=Math.ceil(data.samples.length/40)){const p=data.samples[k],s=shown(town,p[1],p[2],p[3]);worst={draws:Math.max(worst.draws,s.draws),triangles:Math.max(worst.triangles,s.triangles)};}
  let bytes=0;for(const o of town.root.children)bytes+=o.count*108;
  const top=BUDGET[level];assert(worst.draws<=top.draws&&worst.triangles<=top.ktri*1e3&&bytes<=top.mb*1e6,`${id} ${level}: ${worst.draws} desenhos, ${worst.triangles} triangulos, ${bytes} bytes`);
  row[level]={ms:made.ms,mb:+(bytes/1e6).toFixed(1),draws:worst.draws,ktri:Math.round(worst.triangles/1e3),pieces:town.stats.pieces,relief:town.stats.relief};
 }
 rows.push(row);console.log(JSON.stringify(row));
}
