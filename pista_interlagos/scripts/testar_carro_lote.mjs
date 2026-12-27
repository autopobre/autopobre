// The player's car in few draws (car-batch.js) and the enlargement (upscale.js): the batch holds every triangle of the
// live car, follows its wheels and its driver, gives the live car its place back, and is thrown away when what the car
// wears changes. Node only, a made-up car.
import assert from 'node:assert/strict';
import * as THREE from '../teste/node_modules/three/build/three.module.js';
import {CarBatch,CAR_BATCH} from '../teste/car-batch.js';
import {UPSCALE_LOOK,UPSCALE_QUALITY} from '../teste/upscale.js';

const parent=new THREE.Group(),model=new THREE.Group(),cabin=new THREE.Group(),driver=new THREE.Group();parent.position.set(40,2,-7);parent.rotation.y=.7;for(const g of [model,cabin,driver])parent.add(g);
const paint=new THREE.MeshPhysicalMaterial({name:'Pintura_preta',clearcoat:1}),steel=new THREE.MeshStandardMaterial({name:'Metal_escuro',color:0x333333}),rubber=new THREE.MeshStandardMaterial({name:'Pneu',color:0x111111}),glass=new THREE.MeshPhysicalMaterial({name:'Vidro',transparent:true,opacity:.3});
const box=(name,material,at,to=model,size=[1,.5,.4])=>{const m=new THREE.Mesh(new THREE.BoxGeometry(...size),material);m.name=name;m.position.set(...at);m.castShadow=true;to.add(m);return m;};
box('Capo',paint,[1.5,.8,0]);box('Teto',paint,[-.2,1.3,0]);box('Porta',paint,[0,.8,.8]);box('Escape',steel,[-2,.3,.4]);box('Grade',steel,[2.2,.5,0]);box('Para_brisa',glass,[.6,1.1,0]);
const wheel=new THREE.Group();wheel.name='Roda_Dianteira_D_PIVO';wheel.position.set(1.3,.3,.7);model.add(wheel);box('Pneu',rubber,[0,0,0],wheel,[.6,.6,.2]);
const hidden=box('Forro',steel,[0,.6,0]);hidden.userData.interno=true;box('Banco',steel,[-.4,.7,-.3],cabin);const arm=box('Braco',steel,[.2,.9,-.3],driver,[.4,.1,.1]);
const count=root=>{let n=0;root.traverse(o=>{if(o.isMesh)n+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;});return n;};
const batch=new CarBatch(parent);batch.build({body:[model],cabin,driver});
assert.equal(count(batch.root),count(parent)-count(batch.root)-count(hidden),'every triangle but the shut panels\' insides');
assert.ok(batch.root.children.length<batch.stats.sources,`${batch.stats.sources} parts in ${batch.root.children.length} meshes`);

// In place: a vertex of the live wheel and the batch's agree once both turn; and so does the driver's arm.
const far=new THREE.Vector3(50,4,0);assert.ok(batch.show(far));assert.ok(!model.visible&&!cabin.visible&&!driver.visible&&batch.root.visible);
const spread=(root,skinned)=>{const b=new THREE.Box3(),v=new THREE.Vector3();root.updateWorldMatrix(true,true);root.traverse(o=>{if(!o.isMesh||!!o.isSkinnedMesh!==skinned)return;o.skeleton?.update();for(let i=0;i<o.geometry.attributes.position.count;i++){o.getVertexPosition(i,v);if(o.isSkinnedMesh)o.applyBoneTransform(i,v.fromBufferAttribute(o.geometry.attributes.position,i));b.expandByPoint(v.applyMatrix4(o.matrixWorld));}});return b;};
for(const turn of [0,.8,2.1]){
 wheel.rotation.z=turn;arm.rotation.x=turn*.5;parent.updateMatrixWorld(true);
 const live=spread(wheel,false).union(spread(driver,false)),drawn=spread(batch.root,true);
 assert.ok(live.min.distanceTo(drawn.min)<1e-4&&live.max.distanceTo(drawn.max)<1e-4,`turned ${turn}: ${live.min.toArray()} ${drawn.min.toArray()}`);
}
batch.back();assert.ok(model.visible&&cabin.visible&&driver.visible&&!batch.root.visible,'the live car back in its place');
assert.ok(!batch.show(parent.localToWorld(new THREE.Vector3(0,.6,CAR_BATCH.near-.5))),'up close: the live car');assert.ok(model.visible);
driver.visible=false;assert.ok(batch.show(far)&&batch.seated.every(m=>!m.visible),'the pilot out of the car');batch.back();assert.ok(!driver.visible,'and still out after the frame');driver.visible=true;
// Built while he was out (another paint picked on foot): he is in it all the same once back at the wheel.
const seats=batch.seated.length;driver.visible=false;batch.build({body:[model],cabin,driver});driver.visible=true;assert.ok(seats>0&&batch.seated.length===seats&&!batch.stale());
assert.ok(batch.show(far)&&batch.seated.every(m=>m.visible),'back in his seat');batch.back();

// Another look, another batch.
assert.ok(!batch.stale());assert.ok(batch.stale(.02),'another cell');steel.color.setHex(0x884422);assert.ok(batch.stale(),'a part repainted');batch.build({body:[model],cabin,driver});assert.ok(!batch.stale());
model.children[0].visible=false;assert.ok(batch.stale(),'a part taken off');model.children[0].visible=true;
// Another paint is another model under the same car: the batch of the old one is thrown away (its wheels were left on the road).
const parts={body:[model],cabin,driver};assert.ok(!batch.stale(0,parts));const other=model.clone(true);
assert.ok(batch.stale(0,{...parts,body:[other]}),'another model');assert.ok(batch.stale(0,{...parts,cabin:cabin.clone(true)}),'another cabin');
model.removeFromParent();assert.ok(batch.stale(),'the old model off the car, its wheels with it');parent.add(model);assert.ok(!batch.stale());
wheel.removeFromParent();assert.ok(batch.stale(),'a wheel off the car');model.add(wheel);assert.ok(!batch.stale(0,parts));
const gone=[];for(const g of batch.owned)g.addEventListener('dispose',()=>gone.push(1));const made=batch.owned.length;batch.clear();assert.equal(gone.length,made,'its buffers freed');assert.equal(batch.root.children.length,0);

assert.ok(UPSCALE_QUALITY.leve<UPSCALE_QUALITY.fsr&&UPSCALE_LOOK.leve>0&&UPSCALE_LOOK.leve<1&&UPSCALE_LOOK.fsr>0&&UPSCALE_LOOK.fsr<=1,'sharpening dosed');
console.log('Carro em lote: mesmos triângulos, rodas e piloto no lugar, carro vivo devolvido, refeito quando muda.');
