// As arvores do jogo (teste/tree-models.js, teste/tree-field.js): cada forma cabe na copa que o plantio deixa livre
// (landscape.js CROWN_REACH), inclinada, esticada e ao vento; os triangulos de cada uma ficam no orcamento; as formas sao
// diferentes entre si; o retrato de longe tem lugar para todas; uma arvore tirada ou sacudida volta ao seu lugar; o tronco
// afina para dentro dos galhos; e as arvores do horizonte (landscape.js createHorizon) ficam em bosques, de pe no chao.
import assert from 'node:assert/strict';
import * as THREE from '../teste/node_modules/three/build/three.module.js';
import {treeModels,buildTree,FORMS,SPECIES,CROWN_LIMIT,KEEP,GROW,formIndex} from '../teste/tree-models.js';
import {treeMatrix,farLayout,speciesOf,tintOf,createTreeField,TREE_QUALITY,treeQuality} from '../teste/tree-field.js';
import {CROWN_REACH,createHorizon,random} from '../teste/landscape.js';

const models=treeModels();
assert.equal(models.length,FORMS.length);
for(const s of ['sibipiruna','folhosa','eucalipto'])assert(SPECIES[s].forms>=3,`${s}: pelo menos 3 formas`);

// --- Orcamento e saude da geometria.
for(const m of models){
 const {position,normal,treeBase,treeUv,treeData}=m.high.attributes,name=`${m.species} ${m.form}`;
 assert(m.triangles.high<=3600,`${name}: ${m.triangles.high} triangulos de perto`);assert(m.triangles.low<=660,`${name}: ${m.triangles.low} triangulos no meio`);assert(m.triangles.low<m.triangles.high);
 for(const a of [position,normal,treeBase,treeUv,treeData]){assert.equal(a.count,position.count);for(const v of a.array)assert(Number.isFinite(v),name);}
 for(const g of [m.high,m.low]){const n=position.count;for(const i of g.index.array)assert(i<n,name);}
 let top=0,foot=1,r=0;for(let i=0;i<position.count;i++){top=Math.max(top,position.getY(i));foot=Math.min(foot,position.getY(i));r=Math.max(r,Math.hypot(position.getX(i),position.getZ(i)));}
 assert(top<=1.001&&top>.85&&foot>-.05&&foot<0,`${name}: de ${foot} a ${top}`);assert(r<=CROWN_LIMIT[SPECIES[m.species].kind]+1e-3,`${name}: copa de ${r}`);
}
// Onde os galhos saem, o tronco segue afinando ate sumir entre eles (terminava num cano aberto, com um aro a mostra).
for(const m of models.filter(m=>['sibipiruna','folhosa','ipe'].includes(m.species)))for(const g of [m.high,m.low]){
 // (O tronco e a primeira peca do desenho: ate o primeiro salto entre vertices que nao se tocam.)
 const at=g.attributes,index=g.index.array,rings=new Map();let last=0;const sides=g===m.high?9:4;
 const first=index[0],points=(g===m.high?6:3)*(sides+1);for(let v=first;v<first+points;v++){const ring=Math.floor((v-first)/(sides+1)),r=Math.hypot(at.position.getX(v)-at.treeBase.getX(v),at.position.getZ(v)-at.treeBase.getZ(v));rings.set(ring,Math.max(rings.get(ring)??0,r));last=ring;}
 assert(rings.get(last)<.25*rings.get(0),`${m.species} ${m.form}: o tronco acaba com ${(rings.get(last)/rings.get(0)).toFixed(2)} da grossura do pe`);
}
// A mesma semente da sempre a mesma arvore (dois computadores veem o mesmo bosque).
assert.deepEqual(buildTree('sibipiruna',1).high.attributes.position.array,models[formIndex('sibipiruna',1)].high.attributes.position.array);

// --- A copa inteira dentro do que o plantio deixa livre, com o jeito de cada arvore e o vento mais forte (tree-field.js
// WIND: 1,1% da altura no topo, folhas .45% + .14%).
const M=new THREE.Matrix4(),P=new THREE.Vector3(),worst={round:0,tall:0};
for(let k=0;k<400;k++)for(const [kind,h,ratio] of [['round',5+k%9,.72+.5*(k%7)/6],['tall',9+k%12,.36+.3*(k%5)/4]]){
 const item={x:k*13.7,y:k*-7.1,z:3,height:h,width:h*ratio,turn:k*.77,kind},forms=FORMS.map((f,i)=>[f,i]).filter(([f])=>f.kind===kind&&f.species!=='arbusto'),[,index]=forms[k%forms.length],a=models[index].high.attributes;
 treeMatrix(item,M);
 for(let i=0;i<a.position.count;i+=3){
  const grow=a.treeData.getX(i)<.1&&a.treeData.getW(i)<KEEP?GROW:1,get=(j,at)=>at.getComponent(i,j),q=[0,1,2].map(j=>get(j,a.treeBase)+(get(j,a.position)-get(j,a.treeBase))*grow);
  P.set(...q).applyMatrix4(M);const wind=h*.011*1.1*q[1]*q[1]+.006*item.width;
  worst[kind]=Math.max(worst[kind],(Math.hypot(P.x-item.x,P.z+item.y)+wind)/item.width);
 }
}
for(const kind of ['round','tall'])assert(worst[kind]<=CROWN_REACH[kind],`${kind}: a copa chega a ${worst[kind].toFixed(3)} larguras do tronco (limite ${CROWN_REACH[kind]})`);

// --- O retrato: cada forma num lugar so seu, dentro da folha.
for(const q of Object.values(TREE_QUALITY)){
 const {width,height,cells}=farLayout(q.atlas);assert(width<=4096&&height<=4096,'folha dos retratos ate 4096');
 const boxes=cells.map(c=>[c.x,c.y,c.x+c.w*16,c.y+c.h]);
 boxes.forEach((a,i)=>{assert(a[0]>=0&&a[1]>=0&&a[2]<=width+1&&a[3]<=height,`forma ${i} fora da folha`);boxes.forEach((b,j)=>{if(j>i)assert(a[2]<=b[0]+1||b[2]<=a[0]+1||a[3]<=b[1]||b[3]<=a[1],`retratos ${i} e ${j} um sobre o outro`);});});
}
assert.equal(treeQuality({lean:true}),'basico');assert.equal(treeQuality({mobile:true}),'leve');assert.equal(treeQuality({lod:200}),'denso');assert.equal(treeQuality(),'completo');

// --- Que arvore e cada uma, e a cor.
const noise=(x,y)=>.5+.5*Math.sin(x*3.1+y*1.7),round=k=>({x:k*17.3,y:k*5.9,kind:'round'}),kinds=new Set(Array.from({length:300},(_,k)=>speciesOf(round(k),noise)));
assert.deepEqual([...kinds].sort(),['folhosa','sibipiruna']);
assert.equal(speciesOf({x:1,y:2,kind:'round',ipe:true},noise),'ipe');assert.equal(speciesOf({x:1,y:2,shrub:true},noise),'arbusto');assert.equal(speciesOf({x:1,y:2,species:'imperial'},noise),'imperial');
for(const color of [[.087,.14,.046],[.02,.05,.01],[.3,.3,.1]])for(const v of tintOf({color,form:0}))assert(v>.2&&v<1.6);

// --- O bosque: os cartoes de todas, tirar uma e sacudir outra (tree-contact.js, landscape.js clearAround).
const items=Array.from({length:60},(_,k)=>({x:(k%10)*14,y:Math.floor(k/10)*14,z:1,height:8,width:7,turn:k,color:[.08,.14,.05],kind:k%4?'round':'tall'}));items.push({x:-20,y:0,z:1,height:11,width:10,turn:1,color:[.08,.14,.05],kind:'palm',species:'coqueiro',lean:[2,0]});
const forest=createTreeField({quality:'completo',noise});forest.add(items);
assert.equal(forest.stats.trees,61);assert(items.every(i=>i.instance&&i.tree.form>=0));
const camera=new THREE.PerspectiveCamera(58,16/9,.1,2000);camera.position.set(-30,3,0);camera.lookAt(40,3,-30);forest.look(camera);
assert(forest.stats.near>10&&forest.stats.high>0&&forest.stats.high<=forest.stats.near);
{const t=items[5],before=t.tree.matrix.slice();
 // (Sacudir com a matriz de repouso deixa a arvore onde estava, com a inclinacao que e dela.)
 t.instance.mesh.setMatrixAt(t.instance.index,treeMatrix(t,new THREE.Matrix4(),false));t.tree.matrix.forEach((v,i)=>assert(Math.abs(v-before[i])<1e-4,'arvore sacudida fora do lugar'));
 const near=forest.stats.near;t.instance.mesh.setMatrixAt(0,new THREE.Matrix4().makeScale(0,0,0));assert(t.tree.gone);forest.look(camera);assert(forest.stats.near<=near);}
// Os cartoes em ordem de distancia da camera, e cada arvore ainda dona do seu (a batida e as clareiras mexem por ele).
{assert(forest.stats.sorts>=1);const at=new THREE.Matrix4(),place=new THREE.Vector3();let last=-1;
 for(const t of items.map(i=>i.tree).filter(t=>t.block===items[0].tree.block).sort((a,b)=>a.index-b.index)){
  t.mesh.getMatrixAt(t.index,at);place.setFromMatrixPosition(at).add(t.mesh.position);assert(Math.hypot(place.x-t.x,-place.z-t.y)<1e-3,'cartao de outra arvore');assert.equal(t.mesh.geometry.attributes.treeForm.getX(t.index),t.form);
  const d=Math.hypot(t.x-camera.position.x,t.y+camera.position.z);assert(d>=last-1e-6,'cartoes fora de ordem');last=d;}}
// O coqueiro inclina para onde o plantio mandou (leste).
{const m=new THREE.Matrix4().fromArray(items.at(-1).tree.matrix),top=new THREE.Vector3(0,1,0).applyMatrix4(m);assert(top.x>-20+1.5&&top.x<-20+2.6,`topo em ${top.x}`);}
forest.dispose();

// --- O horizonte: as arvores de fora do terreno em grupos de copas que se encostam, o pe na malha que aparece (dois aneis
// distantes, a formula das colinas fica metros fora dela), nenhuma alem do alcance pedido, onde o chao ja e da cor da neblina.
{const n=31,step=50,half=(n-1)*step/2,terrain={x0:-half,y0:-half,nx:n,ny:n,step,z:Array.from({length:n*n},(_,k)=>9*Math.sin(k*.37)+(k%n)*.9)},down=new THREE.Vector3(0,-1,0),ray=new THREE.Raycaster();
 for(const [urban,rural] of [[true,false],[false,true],[false,false]])for(const [trees,reach] of [[500,1100],[4200,1900]]){
  const make=()=>{let all=null;const {root,town}=createHorizon({terrain,meta:{}},null,random(3),{mobile:true,urban,rural,forest:{add(items,{horizon}){assert(horizon);all=items;}},trees,reach});return {all,town,soil:root.children.find(c=>c.name==='Horizonte_solo')};};
  const {all,town,soil}=make(),name=`horizonte ${urban?'cidade':rural?'fazenda':'cerrado'}, ${trees} arvores`;assert.equal(all.length,trees);assert.deepEqual(make().all.slice(0,50),all.slice(0,50));
  soil.material.side=THREE.DoubleSide;soil.updateMatrixWorld();const beyond=i=>Math.hypot(Math.max(0,Math.abs(i.x)-half),Math.max(0,Math.abs(i.y)-half));let close=0,far=0;
  for(const i of all){assert(beyond(i)<=reach+1&&beyond(i)>1,`${name}: a ${beyond(i)} m`);assert(i.height<36&&i.width<i.height*1.9&&i.width>i.height*.4,`${name}: ${i.width} x ${i.height}`);assert(i.species!=='sibipiruna');}
  for(let k=0;k<trees;k+=Math.ceil(trees/120)){
   const i=all[k];ray.set(new THREE.Vector3(i.x,4000,-i.y),down);const sunk=ray.intersectObject(soil).map(h=>h.point.y-i.z);assert(sunk.some(s=>s>.35&&s<.45+i.height*.2),`${name}: pe a ${sunk} m do chao`);
   if(beyond(i)<750)continue;far++;if(all.some(o=>o!==i&&Math.hypot(o.x-i.x,o.y-i.y)<(o.width+i.width)/2))close++;
  }
  assert(close>=far*.95,`${name}: ${far-close} de ${far} arvores longe sozinhas`);
  // Os sitios tambem: nenhum enterrado ate o telhado nem no ar.
  if(rural){const lots=town.audit;let homes=0;for(let k=0;k<lots.length;k+=12,homes++){const [x,y,,,,floor,base]=lots.slice(k,k+11);ray.set(new THREE.Vector3(x,4000,-y),down);assert(ray.intersectObject(soil).some(h=>h.point.y<floor+.15&&h.point.y>base+.1),`${name}: sitio fora do chao`);}assert(homes>=60,`${name}: ${homes} sitios`);}
 }}
const total=models.reduce((s,m)=>s+m.high.attributes.position.count*36+m.high.index.count*2+m.low.index.count*2,0);
console.log(`Arvores do jogo OK: ${models.length} formas, copa ate ${worst.round.toFixed(2)} / ${worst.tall.toFixed(2)} larguras (limite ${CROWN_REACH.round} / ${CROWN_REACH.tall}), ${(total/1e6).toFixed(1)} MB de geometria.`);
