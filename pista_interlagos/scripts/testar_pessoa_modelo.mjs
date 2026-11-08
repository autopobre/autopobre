// Pessoas modeladas (teste/person-model.js, pedido do usuário em 2026-11-08): o Stevan feito a partir das fotos
// (geracoes_piloto/v01_omp_oli/Stevan.glb, rigado por modelo_3d/scripts/rigar_pessoa_glb.py) veste o esqueleto das
// pessoas do jogo (pit-crew.js), com os pesos e as juntas do AccuRIG (stevan_fbx_dedos): no lugar de bind ele é
// exatamente o modelo, de pé fica de pé, anda com as poses de sempre, a cabeça é peça à parte, troca de roupa com o
// boneco montado e volta; os dedos têm ossos, e a selfie faz o V com eles (e a outra mão segura o celular); o rosto
// pisca (pelas pálpebras das poses ou sozinho) e sorri na selfie.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from '../teste/node_modules/three/build/three.module.js';
const ctx=new Proxy({},{get:(target,key)=>key.startsWith?.('create')?()=>({addColorStop(){}}):()=>({width:0})});
globalThis.document??={createElement:()=>({width:0,height:0,getContext:()=>ctx})};
const {parsePersonModel,personModel,modelFor,poseFingers,faceShape,fingerNames,PERSON_MODELS}=await import('../teste/person-model.js');
const {createPeople,dressPerson,applyPose,clonePose,updatePeople,POSES,OUTFITS,STEVAN_OUTFITS}=await import('../teste/pit-crew.js');
const {Selfie}=await import('../teste/selfie.js');
let passed=0;const ok=async(name,fn)=>{await fn();passed++;console.log('ok',name);};

// The GLB without its picture (Node has no image decoder): the mesh, weights and joints are what is checked.
const file=new URL('../teste/'+PERSON_MODELS.stevan.url.split('?')[0],import.meta.url);
function withoutImages(bytes){
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),length=view.getUint32(12,true),json=JSON.parse(new TextDecoder().decode(bytes.subarray(20,20+length)));
 for(const m of json.materials??[])delete m.pbrMetallicRoughness?.baseColorTexture;delete json.textures;delete json.images;delete json.samplers;
 let text=JSON.stringify(json);while(text.length%4)text+=' ';const head=new TextEncoder().encode(text),bin=bytes.subarray(20+length);
 const out=new Uint8Array(12+8+head.length+bin.length),o=new DataView(out.buffer);
 out.set(bytes.subarray(0,12));o.setUint32(8,out.length,true);o.setUint32(12,head.length,true);o.setUint32(16,0x4E4F534A,true);out.set(head,20);out.set(bin,20+head.length);
 return out.buffer;
}
const people=createPeople();
await ok('without the model the pilot keeps the built body (and waits for nothing here)',()=>{
 const p=people.person(OUTFITS.driver);assert.equal(p.userData.model,undefined);assert.equal(p.userData.outfit,OUTFITS.driver);assert.equal(OUTFITS.driver.model,'stevan');
});
const model=await parsePersonModel('stevan',withoutImages(readFileSync(file)));
const v=new THREE.Vector3(),w=new THREE.Vector3();
const bodyOf=p=>p.children.find(c=>c.isSkinnedMesh);
await ok('the model comes in: joints, light enough, every vertex on a bone',()=>{
 assert.ok(model&&personModel('stevan')===model);
 assert.ok(model.hip>.8&&model.hip<.97,`hips at ${model.hip}`);assert.ok(model.fingers,'rigged with fingers');
 const g=model.source,n=g.attributes.position.count;assert.ok(g.index.count/3<=24000,`${g.index.count/3} triangles`);
 let top=0,low=9;for(let i=0;i<n;i++){top=Math.max(top,g.attributes.position.getY(i));low=Math.min(low,g.attributes.position.getY(i));}
 assert.ok(Math.abs(top-1.75)<.01&&Math.abs(low)<.01,`from ${low} to ${top}`);
 for(let i=0;i<n;i++){let s=0;for(let c=0;c<4;c++)s+=g.attributes.skinWeight.getComponent(i,c);assert.ok(Math.abs(s-1)<.02,`vertex ${i} weighs ${s}`);}
 for(const name of ['Quadril','Tronco','Cabeca','Membro_braco_1','Antebraco_-1','Mao_1','Membro_perna_-1','Canela_1',...fingerNames(1),...fingerNames(-1)])assert.ok(model.names.includes(name),name);
 // The fingers carry weight (the hand is not one block).
 const w=new Map();for(let i=0;i<n;i++)for(let c=0;c<4;c++){const name=model.names[g.attributes.skinIndex.getComponent(i,c)];w.set(name,(w.get(name)??0)+g.attributes.skinWeight.getComponent(i,c));}
 for(const name of fingerNames(1))assert.ok((w.get(name)??0)>3,`${name} weighs ${w.get(name)}`);
});
const pilot=people.person(OUTFITS.driver),u=pilot.userData,rig=u.rig;
await ok('a pilot made now wears it: body, head and fingers, the bones at its joints',()=>{
 assert.equal(u.model,'stevan');assert.equal(bodyOf(pilot).material.name,'Stevan_modelo');assert.equal(u.head.material.name,'Stevan_modelo');
 for(const side of [-1,1]){const f=u.fingerBones[side];assert.equal(f.length,15);assert.ok(f[0].parent===rig.limbs[side].hand&&f[1].parent===f[0]&&f[3].parent===rig.limbs[side].hand);}
 assert.equal(bodyOf(pilot).skeleton.bones.length,14+30);
 assert.equal(rig.hipHeight,model.hip);assert.ok(Math.abs(rig.limbs[1].fore.position.y+model.joints.ombro_1.distanceTo(model.joints.cotovelo_1))<1e-6);
 const made=modelFor(model,bodyOf(pilot).skeleton.bones.map(b=>b.name));
 assert.ok(made.triangles.head>500&&made.triangles.body>8000,JSON.stringify(made.triangles));
 assert.equal(bodyOf(pilot).geometry,made.body);assert.ok(made.body.userData.shared);
});
// Skinned positions of the body (and the rigid pieces) in the pilot's frame.
function shape(p){
 p.updateMatrixWorld(true);const body=bodyOf(p),out=[];body.skeleton.update();
 const idx=body.geometry.index.array,used=new Set(idx);for(const i of used){body.getVertexPosition(i,v);out.push([i,v.clone()]);}
 return out;
}
await ok('posed as the model stands, the figure is the model exactly',()=>{
 // Each bone turned to its bind frame (relative to its parent's), the hips at the model's height.
 const bones=bodyOf(pilot).skeleton.bones,parentBind=new Map();
 for(const b of bones){const bind=model.bind[b.name];if(!bind)continue;const parent=b.parent?.isBone?model.bind[b.parent.name]:new THREE.Matrix4();
  const local=parent.clone().invert().multiply(bind);local.decompose(b.position,b.quaternion,w);parentBind.set(b,true);}
 const g=model.source.attributes.position;let worst=0;
 for(const [i,p] of shape(pilot))worst=Math.max(worst,p.distanceTo(v.fromBufferAttribute(g,i)));
 assert.ok(worst<1e-4,`body off by ${worst}`);
 // The head and the hands, rigid on their bones, fall where the model has them.
 for(const piece of [u.head]){const pos=piece.geometry.attributes.position;let far=0;
  for(let i=0;i<pos.count;i+=7){v.fromBufferAttribute(pos,i).applyMatrix4(piece.matrixWorld);let best=9;for(let k=0;k<g.count;k+=1)best=Math.min(best,v.distanceToSquared(w.fromBufferAttribute(g,k)));far=Math.max(far,Math.sqrt(best));}
  assert.ok(far<1e-4,`${piece.name} off by ${far}`);}
});
// Back to standing (the bones turned back; worn, at the model's joints again).
function reset(p){
 const bones=bodyOf(p).skeleton.bones;for(const b of bones)b.quaternion.identity();
 if(p.userData.model){const made=modelFor(model,bones.map(b=>b.name));bones.forEach((b,i)=>made.rest[i]&&b.position.copy(made.rest[i]));}
 applyPose(p.userData.rig,clonePose(POSES.stand));
}
// The skinned body and the head on its bone.
const extent=p=>{const box=new THREE.Box3();for(const [,q] of shape(p))box.expandByPoint(q);return box.union(new THREE.Box3().setFromObject(p.userData.head,true));};
await ok('standing: feet on the ground, his height, hands by the hips',()=>{
 reset(pilot);const box=extent(pilot);assert.ok(Math.abs(box.min.y)<.04,`feet at ${box.min.y}`);assert.ok(Math.abs(box.max.y-1.75)<.05,`top at ${box.max.y}`);
 const hand=rig.limbs[1].hand.getWorldPosition(new THREE.Vector3());assert.ok(hand.y>.7&&hand.y<.95&&hand.z>.15,`right wrist at ${hand.toArray()}`);
});
await ok('a stride and an arm raised move the right parts',()=>{
 reset(pilot);const g=model.source.attributes.position,before=new Map(shape(pilot));
 const p=clonePose(POSES.stand);p.thigh=[.6,-.4];p.knee=[.2,.9];p.arm=[0,2.6];applyPose(rig,p);
 const after=new Map(shape(pilot)),knee=model.joints['joelho_-1'],moved=(near,r)=>{let n=0,sum=0;for(const [i,q] of after){if(v.fromBufferAttribute(g,i).distanceTo(near)<r){sum+=q.distanceTo(before.get(i));n++;}}return sum/n;};
 const k=moved(knee,.1);assert.ok(k>.15,`the left knee went forward (${k})`);assert.ok(moved(model.joints.mao_1,.05)>1,'the right hand went up');
 const chest=moved(model.joints.pescoco.clone().add(new THREE.Vector3(.1,-.25,0)),.06);assert.ok(chest<.01,`the chest stayed (${chest})`);
 const hand=rig.limbs[1].hand.getWorldPosition(new THREE.Vector3());assert.ok(hand.y>model.joints.ombro_1.y+.3,`the raised hand at ${hand.y}`);
});
await ok('other clothes: the built body comes back, and the model again after',()=>{
 dressPerson(pilot,STEVAN_OUTFITS.civil);assert.equal(u.model,null);assert.equal(u.fingerBones,null);assert.equal(rig.hipHeight,undefined);
 assert.equal(bodyOf(pilot).material.name,'Pessoas_boxes');assert.ok(bodyOf(pilot).geometry.attributes.color);assert.equal(rig.limbs[1].fore.position.y,-.28);
 assert.equal(bodyOf(pilot).skeleton.bones.length,14);assert.equal(rig.limbs[1].hand.children.filter(c=>c.isBone).length,0);
 reset(pilot);const box=extent(pilot);assert.ok(Math.abs(box.min.y)<.05&&box.max.y>1.6&&box.max.y<1.85,`built body from ${box.min.y} to ${box.max.y}`);
 dressPerson(pilot,STEVAN_OUTFITS.proprio);assert.equal(u.model,'stevan');assert.equal(rig.limbs[1].hand.children.filter(c=>c.isBone).length,5);
 const decal=rig.torso.getObjectByName('Macacao_costas_99');assert.ok(!decal||!decal.visible,'no 99 painted over the model');
});
// Where a finger's joints are (pilot frame): bones 1-3 and the tip (bone 3 carried on by the step from joint 3 to 4).
function finger(side,name){
 pilot.updateMatrixWorld(true);const list=u.fingerBones[side],i=['Polegar','Indicador','Medio','Anelar','Minimo'].indexOf(name)*3,b=list.slice(i,i+3);
 const tip=model.joints[name+'4_'+side].clone().sub(model.joints[name+'3_'+side]);
 const inHand=new THREE.Quaternion().setFromRotationMatrix(model.bind['Mao_'+side]).invert();
 return [...b.map(x=>x.getWorldPosition(new THREE.Vector3())),b[2].localToWorld(tip.applyQuaternion(inHand))];
}
await ok('the fingers: a V (index and middle out and apart, ring and little curled, the thumb over them) and the phone held flat',()=>{
 reset(pilot);const side=-1,wrist=()=>rig.limbs[side].hand.getWorldPosition(new THREE.Vector3());
 const at=name=>finger(side,name),reachOf=name=>at(name)[3].distanceTo(wrist());
 const rest={index:reachOf('Indicador'),ring:reachOf('Anelar'),little:reachOf('Minimo')},spread0=at('Indicador')[3].distanceTo(at('Medio')[3]);
 assert.ok(poseFingers(pilot,side,'v',1));
 const v={index:reachOf('Indicador'),middle:reachOf('Medio'),ring:reachOf('Anelar'),little:reachOf('Minimo')},spread=at('Indicador')[3].distanceTo(at('Medio')[3]);
 assert.ok(v.index>rest.index+.005&&v.index>.15,`index out (${rest.index.toFixed(3)} -> ${v.index.toFixed(3)})`);
 assert.ok(v.ring<rest.ring-.03&&v.little<rest.little-.02,`ring and little in (${rest.ring.toFixed(3)} -> ${v.ring.toFixed(3)}, ${rest.little.toFixed(3)} -> ${v.little.toFixed(3)})`);
 assert.ok(spread>spread0+.01&&spread>.035,`the V opens (${spread0.toFixed(3)} -> ${spread.toFixed(3)})`);
 const thumb=at('Polegar')[3],ring=at('Anelar');assert.ok(thumb.distanceTo(ring[2])<.035,`the thumb over the ring finger (${thumb.distanceTo(ring[2]).toFixed(3)} m)`);
 // Holding the phone: the fingers straight up its back (never curled round in front of its lens).
 poseFingers(pilot,side,'segura',1);const flat=reachOf('Medio');assert.ok(flat>reachOf('Anelar')-.03&&flat>.15,`the phone hand lies flat (${flat.toFixed(3)})`);
 poseFingers(pilot,side,'v',0);assert.ok(u.fingerBones[side].every(b=>b.quaternion.equals(new THREE.Quaternion())),'back as modelled');
});
await ok('the selfie V uses his own fingers (no props), and the built body keeps its V fingers',()=>{
 const s=new Selfie({hero:pilot,hud:false});s.open({outfit:OUTFITS.driver});assert.equal(Object.keys(s.fingers).length,0);
 poseFingers(pilot,1,'v',1);s.hideFingers();assert.ok(u.fingerBones[1].every(b=>b.quaternion.equals(new THREE.Quaternion())),'put away: relaxed again');
 s.setMouth('smile');assert.equal(s.mouthState,'smile');faceShape(pilot,'Sorriso',.8);s.close(true);
 assert.equal(u.head.morphTargetInfluences[u.head.morphTargetDictionary.Sorriso],0,'put away: the smile goes');
 const other=people.person(STEVAN_OUTFITS.emprestado),t=new Selfie({hero:other,hud:false});t.open({outfit:STEVAN_OUTFITS.emprestado});
 assert.ok(t.fingers[1]&&t.fingers[1].geometry.attributes.position.count<600);t.close(true);
});
await ok('the face: its shapes on the head only, the eyes shut by a pose lid, blinking alone when nothing poses them',()=>{
 assert.deepEqual(Object.keys(model.shapes).sort(),['Piscar','Sorriso']);
 const made=modelFor(model,bodyOf(pilot).skeleton.bones.map(b=>b.name));assert.equal(made.shapesOffHead,0,'shapes move only the head');
 const face=u.head,blink=face.morphTargetDictionary.Piscar;assert.equal(face.geometry.morphAttributes.position.length,2);
 // Shut, the painted eye's vertices come down to the lash line (several millimetres).
 let most=0;const d=face.geometry.morphAttributes.position[blink];for(let i=0;i<d.count;i++)most=Math.max(most,Math.abs(d.getY(i)));assert.ok(most>.004,`the lid comes down ${most}`);
 const q=clonePose(POSES.stand);q.lid=1;applyPose(rig,q);assert.equal(face.morphTargetInfluences[blink],1);q.lid=0;applyPose(rig,q);assert.equal(face.morphTargetInfluences[blink],0);
 // Alone (in a scene, nobody posing him), he blinks within a few seconds and opens again.
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera();scene.add(pilot);let shut=0,open=0;
 for(let t=0;t<9;t+=1/60){updatePeople(1/60,camera,[]);const k=face.morphTargetInfluences[blink];if(k>.9)shut++;else if(k===0)open++;}
 assert.ok(shut>0&&open>shut*5,`blinks now and then (${shut} frames shut, ${open} open)`);
 // Posed again (an idle's lids), his own blinking waits.
 applyPose(rig,q);updatePeople(.1,camera,[]);assert.equal(face.morphTargetInfluences[blink],0);
 assert.ok(faceShape(pilot,'Sorriso',.5));assert.equal(face.morphTargetInfluences[face.morphTargetDictionary.Sorriso],.5);faceShape(pilot,'Sorriso',0);
 scene.remove(pilot);
});
await ok('no slit where the head meets the body, the head turned and nodded, smiling (light showed through: user, 11-08)',()=>{
 reset(pilot);const q=clonePose(POSES.stand);q.turn=.8;q.head=.4;q.tilt=.2;applyPose(rig,q);faceShape(pilot,'Sorriso',1);pilot.updateMatrixWorld(true);bodyOf(pilot).skeleton.update();
 // Each head vertex that the body also draws (same place at rest) must stay with it.
 const face=u.head,hp=face.geometry.attributes.position,morph=face.geometry.morphAttributes.position,inf=face.morphTargetInfluences,neck=model.joints.pescoco,src=model.source.attributes.position;
 const key=(x,y,z)=>[x,y,z].map(t=>t.toFixed(5)).join(','),at=new Map();for(let i=0;i<src.count;i++){const k=key(src.getX(i)-neck.x,src.getY(i)-neck.y,src.getZ(i)-neck.z);if(!at.has(k))at.set(k,[]);at.get(k).push(i);}
 const drawn=new Set(bodyOf(pilot).geometry.index.array);let worst=0,shared=0;
 for(let k=0;k<hp.count;k++)for(const i of at.get(key(hp.getX(k),hp.getY(k),hp.getZ(k)))??[]){if(!drawn.has(i))continue;shared++;
  w.fromBufferAttribute(hp,k);morph.forEach((m,j)=>w.add(new THREE.Vector3().fromBufferAttribute(m,k).multiplyScalar(inf[j])));w.applyMatrix4(face.matrixWorld);
  bodyOf(pilot).getVertexPosition(i,v);worst=Math.max(worst,v.distanceTo(w));}
 assert.ok(shared>50,`${shared} vertices on the seam`);assert.ok(worst<1e-4,`a slit of ${(worst*1000).toFixed(2)} mm`);
 faceShape(pilot,'Sorriso',0);reset(pilot);
});
await ok('other clothes take the face shapes off',()=>{
 dressPerson(pilot,STEVAN_OUTFITS.civil);assert.equal(u.head.morphTargetInfluences,undefined);assert.equal(rig.face,null);assert.equal(faceShape(pilot,'Sorriso',1),false);
 const q=clonePose(POSES.stand);q.lid=1;applyPose(rig,q);
 dressPerson(pilot,STEVAN_OUTFITS.proprio);assert.ok(rig.face&&u.head.morphTargetDictionary.Piscar!==undefined);
});
console.log(`${passed} checks passed`);
