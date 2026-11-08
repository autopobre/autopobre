import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

// Modelled people for pit-crew.js: a textured figure made from pictures (Tripo), rigged (AccuRIG, its weights and joints
// moved onto a lighter mesh by modelo_3d/scripts/rigar_pessoa_glb.py), worn by a person() in place of its built body
// when its outfit names the model (outfit.model). The figure rides the person's own bones, so everything that poses
// people (walking, the idle life, the selfie, snacks, a car throwing him) poses it the same way; its fingers have bones
// of their own (fingerBones, posed by poseFingers: the selfie's V and the hand round the phone), and its face two shapes
// (morph targets made by the script on the painted eyes and mouth: Piscar, Sorriso; faceShape, and pit-crew.js blinks).
// The GLB brings the mesh, its weights by bone name and the joints it was rigged at (scene extras "juntas", game frame:
// metres, y up, x forward, +z the figure's right). A person's bones are frames that hang the limbs straight down at
// rest (arm and leg: -y, swung about z and spread about x; forearm: bent about z, rolled about the upper arm's axis), so
// the figure is bound here with each bone at its joint, turned the way that limb stands in the model; the bones then
// sit at the model's joints while it is worn (pit-crew.js dressPerson). Fingers are bound turned as the hand is, so
// at rest they hang as in the model, relaxed.
export const PERSON_MODELS=Object.freeze({
 // Stevan in his red OMP overalls with Oli on the chest (geracoes_piloto/v01_omp_oli: Stevan.glb, and the same figure
 // rigged with its fingers in stevan_fbx_dedos/Stevan_Dedos.fbx; the user's, 2026-11-08).
 stevan:Object.freeze({url:'./assets/piloto/stevan_v1.glb?v=stevan-v1-5',name:'Stevan_modelo'}),
});
// Fingers from the thumb, three bones each (joint 4 is the tip), per side: Polegar1_1 ... Minimo3_-1.
export const FINGERS=Object.freeze(['Polegar','Indicador','Medio','Anelar','Minimo']);
const fingerBoneNames=side=>FINGERS.flatMap(f=>[1,2,3].map(k=>`${f}${k}_${side}`));
// A vertex wholly on the head bone goes on the head's own rigid mesh (hidden under a helmet); the rest is the body.
const RIGID_ONLY=.98;
const models=new Map(),waiting=new Set();
const DOWN=new THREE.Vector3(0,-1,0),IDENTITY=new THREE.Quaternion();
// The model of that name once in, or null (not asked for, still coming, or failed).
export const personModel=name=>models.get(name)?.model??null;
// Models come in by themselves only in a page served over http (the Node checks hand them in: parsePersonModel).
const SERVED=/^https?:$/.test(globalThis.location?.protocol??'');
// Starts bringing a model in (once): the promise gives it, or null if it could not come.
export function loadPersonModel(name){
 const spec=PERSON_MODELS[name];if(!spec||!SERVED&&!models.has(name))return Promise.resolve(null);
 let m=models.get(name);if(!m)models.set(name,m={model:null,loading:null});
 return m.loading??=new GLTFLoader().loadAsync(spec.url).then(gltf=>arrived(m,gltf,name)).catch(err=>{console.warn('person model',name,err);return null;});
}
// A model from the GLB's bytes (the Node checks).
export async function parsePersonModel(name,buffer){
 let m=models.get(name);if(!m)models.set(name,m={model:null,loading:null});
 const gltf=await new GLTFLoader().parseAsync(buffer,'');m.loading=Promise.resolve(arrived(m,gltf,name));return m.model;
}
function arrived(m,gltf,name){m.model=prepare(gltf,name);for(const fn of waiting)fn(name,m.model);return m.model;}
// fn(name, model) when any model arrives (pit-crew.js: people already made in the built body then wear it).
export function onPersonModel(fn){waiting.add(fn);}

// Limb frames: the rotation that turns the bone's -y to `dir` (in the parent's frame), in the same angles the poses use,
// so a pose that brings the limb back to where it stands in the model shows the model unchanged.
// Arm and leg: Euler XYZ (spread about x, swing about z). Forearm: Euler XYZ (0, roll, bend).
function swingSpread(dir,q){const b=Math.asin(THREE.MathUtils.clamp(dir.x,-1,1)),a=Math.atan2(-dir.z,-dir.y);return q.setFromEuler(new THREE.Euler(a,0,b,'XYZ'));}
function bendRoll(dir,q){const e=Math.acos(THREE.MathUtils.clamp(-dir.y,-1,1)),r=Math.sin(e)>1e-4?Math.atan2(-dir.z,dir.x):0;return q.setFromEuler(new THREE.Euler(0,r,e,'XYZ'));}

function prepare(gltf,name){
 const source=gltf.scene.getObjectByProperty('isSkinnedMesh',true);if(!source)throw new Error('no skinned mesh in '+name);
 const extras=gltf.scene.userData,j=Object.fromEntries(Object.entries(extras.juntas??{}).map(([k,v])=>[k,new THREE.Vector3(...v)]));
 for(const need of ['quadris','pescoco','ombro_1','cotovelo_1','punho_1','mao_1','quadril_1','joelho_1'])if(!j[need])throw new Error(`${name}: joint ${need} missing`);
 // Bind frames (relative to the figure's feet) and the bones' rest offsets in their parents' frames, by bone name.
 const bind={},rest={},hip=j.quadris.y,M=(p,q)=>new THREE.Matrix4().compose(p,q,new THREE.Vector3(1,1,1)),Q=()=>new THREE.Quaternion();
 const pelvis=new THREE.Vector3(0,hip,0);
 bind.Quadril=M(pelvis,Q());bind.Tronco=bind.Quadril.clone();rest.Quadril=pelvis.clone();rest.Tronco=new THREE.Vector3();
 bind.Cabeca=M(j.pescoco,Q());rest.Cabeca=j.pescoco.clone().sub(pelvis);
 bind.Palpebras=M(j.pescoco.clone().add(new THREE.Vector3(0,.142,0)),Q());rest.Palpebras=new THREE.Vector3(0,.142,0);
 const local=(world,parentQ)=>world.clone().applyQuaternion(parentQ.clone().invert()).normalize();
 const fingers=!!j['Indicador1_1'],hands={};
 for(const side of [-1,1]){
  const s='_'+side,S=j['ombro'+s],E=j['cotovelo'+s],W=j['punho'+s],H=j['mao'+s],L=j['quadril'+s],K=j['joelho'+s],A=j['tornozelo'+s];
  const arm=swingSpread(E.clone().sub(S).normalize(),Q()),fore=arm.clone().multiply(bendRoll(local(W.clone().sub(E),arm),Q()));
  const hand=fore.clone().multiply(Q().setFromUnitVectors(DOWN,local(H.clone().sub(W),fore)));
  bind['Membro_braco'+s]=M(S,arm);bind['Antebraco'+s]=M(E,fore);bind['Mao'+s]=M(W,hand);
  rest['Membro_braco'+s]=S.clone().sub(pelvis);rest['Antebraco'+s]=new THREE.Vector3(0,-S.distanceTo(E),0);rest['Mao'+s]=new THREE.Vector3(0,-E.distanceTo(W),0);
  const leg=swingSpread(K.clone().sub(L).normalize(),Q()),shin=leg.clone().multiply(swingSpread(local(A.clone().sub(K),leg),Q()));
  bind['Membro_perna'+s]=M(L,leg);bind['Canela'+s]=M(K,shin);
  rest['Membro_perna'+s]=L.clone().sub(pelvis);rest['Canela'+s]=new THREE.Vector3(0,-L.distanceTo(K),0);
  if(!fingers)continue;
  // Each finger bone turned as the hand is: its offset is the step from the joint before (the wrist for the first).
  const inHand=hand.clone().invert();
  for(const f of FINGERS)for(const k of [1,2,3]){const at=j[f+k+s],from=k===1?W:j[f+(k-1)+s];bind[f+k+s]=M(at,hand);rest[f+k+s]=at.clone().sub(from).applyQuaternion(inHand);}
  hands[side]=handShapes(j,side,W,inHand);
 }
 const g=source.geometry,names=source.skeleton.bones.map(b=>b.name);
 const material=new THREE.MeshStandardMaterial({name:PERSON_MODELS[name].name,map:source.material.map??null,roughness:.85,metalness:0});
 if(material.map){material.map.colorSpace=THREE.SRGBColorSpace;material.map.anisotropy=4;}
 // The face's shapes by name (the GLB's targetNames): Piscar (both eyes shut), Sorriso (a closed-mouth smile).
 const shapes={...(source.morphTargetDictionary??{})};
 return {name,hip,joints:j,bind,rest,material,source:g,names,fingers,hands,shapes,forBones:new Map()};
}

// The hand's shapes, as each finger bone's turn in its parent's frame (all in the hand's frame at rest): 'v' (index and
// middle up and apart, ring and little curled into the palm, the thumb over them) and 'segura' (the selfie's phone: the
// hand behind it, palm to the phone's back, fingers straight up it, the thumb left as it is; curled, the fingers and the
// thumb came round in front of the lens). Worked out on the model's own joints, so any rigged hand gets them.
function handShapes(j,side,W,inHand){
 const s='_'+side,P=(f,k)=>j[f+k+s].clone().sub(W).applyQuaternion(inHand),V=THREE.Vector3;
 // The palm's normal (out of the palm), the line across the knuckles toward the thumb, the hand's length.
 const along=P('Medio',1).normalize(),across=P('Indicador',1).sub(P('Minimo',1)).normalize(),palm=new V().crossVectors(along,across).multiplyScalar(-side).normalize();
 const chain=f=>[1,2,3,4].map(k=>P(f,k)),dirs=c=>[0,1,2].map(k=>c[k+1].clone().sub(c[k]).normalize());
 // World-in-hand turns of the three segments to local turns (each in the one before's frame).
 const locals=Qs=>Qs.map((q,k)=>k?Qs[k-1].clone().invert().multiply(q):q.clone());
 // Straight along dir (each segment turned onto it), then curled toward the palm by the angles, joint by joint.
 const shape=(f,dir,angles=[0,0,0])=>{const d=dirs(chain(f)),axis=new V().crossVectors(dir,palm).normalize();let sum=0;
  return locals(d.map((dk,k)=>{sum+=angles[k];return new THREE.Quaternion().setFromAxisAngle(axis,sum).multiply(new THREE.Quaternion().setFromUnitVectors(dk,dir));}));};
 const base=f=>P(f,1).normalize(),spread=(dir,away)=>{const a=dir.clone().applyAxisAngle(palm,.13),b=dir.clone().applyAxisAngle(palm,-.13);return (a.dot(across)>b.dot(across))===(away>0)?a:b;};
 const v={Indicador:shape('Indicador',spread(base('Indicador'),1)),Medio:shape('Medio',spread(base('Medio'),-1)),Anelar:shape('Anelar',base('Anelar'),[1.55,1.65,1.1]),Minimo:shape('Minimo',base('Minimo'),[1.6,1.6,1.1])};
 // The thumb over the curled ring finger: its tip reaches for the ring's middle joint, a little out of the palm.
 const ring=chain('Anelar'),turned=v.Anelar.reduce((acc,q)=>{acc.push((acc.at(-1)??new THREE.Quaternion()).clone().multiply(q));return acc;},[]);
 let tip=ring[0].clone();for(const k of [0,1])tip.add(ring[k+1].clone().sub(ring[k]).applyQuaternion(turned[k]));
 v.Polegar=reach(chain('Polegar'),tip.addScaledVector(palm,.012));
 const flat=f=>shape(f,base(f),[.06,.08,.04]);
 const segura={Indicador:flat('Indicador'),Medio:flat('Medio'),Anelar:flat('Anelar'),Minimo:flat('Minimo'),Polegar:[0,1,2].map(()=>new THREE.Quaternion())};
 const order=s=>FINGERS.flatMap(f=>s[f]);
 return {bones:fingerBoneNames(side),shapes:{v:order(v),segura:order(segura)}};
}
// A finger chain's tip brought to a point (cyclic coordinate descent from the tip back), as local turns.
function reach(points,target){
 const p=points.map(q=>q.clone()),turns=[0,1,2].map(()=>new THREE.Quaternion()),R=new THREE.Quaternion(),a=new THREE.Vector3(),b=new THREE.Vector3();
 for(let it=0;it<12;it++)for(let k=2;k>=0;k--){
  a.subVectors(p[3],p[k]).normalize();b.subVectors(target,p[k]).normalize();R.setFromUnitVectors(a,b);
  for(let m=k+1;m<4;m++)p[m].sub(p[k]).applyQuaternion(R).add(p[k]);for(let m=k;m<3;m++)turns[m].premultiply(R);
 }
 return turns.map((q,k)=>k?turns[k-1].clone().invert().multiply(q):q.clone());
}
// A worn model's hand into one of its shapes (amount 0 = as modelled, relaxed; 1 = the shape). root: the person.
export function poseFingers(root,side,shape,amount){
 const u=root.userData,bones=u.fingerBones?.[side],model=u.model&&personModel(u.model),target=model?.hands?.[side]?.shapes[shape];if(!bones||!target)return false;
 const k=THREE.MathUtils.clamp(amount,0,1);bones.forEach((b,i)=>b.quaternion.slerpQuaternions(IDENTITY,target[i],k));return true;
}
// A worn model's face shape (Piscar, Sorriso) to amount 0-1; false if it has none.
export function faceShape(root,name,amount){
 const face=root.userData.rig?.face,i=face?.mesh.morphTargetDictionary?.[name];if(i===undefined)return false;
 face.mesh.morphTargetInfluences[i]=THREE.MathUtils.clamp(amount,0,1);return true;
}
// The finger bones a person wears with a model (made by pit-crew.js on its hand bones), by side, in fingerBoneNames order.
export const fingerNames=fingerBoneNames;

// The model's meshes for a person's bones (names in its skeleton's order): the body (skinned to them) and the head
// (rigid, in its bone's frame: hidden under a helmet), and the inverse bind matrices. Shared by everyone wearing it
// (never disposed).
export function modelFor(model,boneNames){
 const key=boneNames.join(',');let made=model.forBones.get(key);if(made)return made;
 const g=model.source,slot=model.names.map(n=>boneNames.indexOf(n)),head=boneNames.indexOf('Cabeca');
 const si=g.attributes.skinIndex,sw=g.attributes.skinWeight,n=g.attributes.position.count,index=new Uint16Array(n*4),weight=new Float32Array(n*4),onHead=new Uint8Array(n);
 for(let i=0;i<n;i++){let w0=0;for(let c=0;c<4;c++){const k=slot[si.getComponent(i,c)]??-1,w=sw.getComponent(i,c);index[i*4+c]=k<0?0:k;weight[i*4+c]=k<0?0:w;if(k===head)w0+=w;}onHead[i]=w0>=RIGID_ONLY?1:0;
  // Where the body meets the rigid head, its vertices follow the head wholly (at .98 a turned head opened slits of
  // light under the ears and along the chin: user, 11-08).
  if(onHead[i]){index.fill(0,i*4,i*4+4);weight.fill(0,i*4,i*4+4);index[i*4]=head;weight[i*4]=1;}}
 const body=new THREE.BufferGeometry();
 for(const a of ['position','normal','uv'])body.setAttribute(a,g.attributes[a]);
 body.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(index,4));body.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weight,4));
 // The head: its triangles out of the body, its vertices into the head bone's frame (no turn at bind: a shift).
 const tri=g.index.array,bodyTri=[],headTri=[];
 for(let t=0;t<tri.length;t+=3)(onHead[tri[t]]&&onHead[tri[t+1]]&&onHead[tri[t+2]]?headTri:bodyTri).push(tri[t],tri[t+1],tri[t+2]);
 body.setIndex(bodyTri);
 const remap=new Map(),pos=[],nor=[],uv=[],neck=model.joints.pescoco,P=g.attributes.position,N=g.attributes.normal,U=g.attributes.uv;
 const order=headTri.map(i=>{let k=remap.get(i);if(k===undefined){k=remap.size;remap.set(i,k);pos.push(P.getX(i)-neck.x,P.getY(i)-neck.y,P.getZ(i)-neck.z);nor.push(N.getX(i),N.getY(i),N.getZ(i));uv.push(U.getX(i),U.getY(i));}return k;});
 const face=new THREE.BufferGeometry();face.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));face.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));face.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));face.setIndex(order);
 // The face's shapes ride the head (they move only its vertices: the rest of the body takes none). Relative offsets,
 // and the head has no turn at bind, so they carry over as they are.
 const names=Object.entries(model.shapes).sort((a,b)=>a[1]-b[1]).map(e=>e[0]),kept=[...remap.keys()];let outside=0;
 for(const kind of ['position','normal']){
  const list=g.morphAttributes[kind];if(!list?.length)continue;
  face.morphAttributes[kind]=list.map((a,m)=>{const out=new Float32Array(kept.length*3);kept.forEach((i,k)=>{out[k*3]=a.getX(i);out[k*3+1]=a.getY(i);out[k*3+2]=a.getZ(i);});const attr=new THREE.Float32BufferAttribute(out,3);attr.name=names[m]??String(m);return attr;});
  if(kind==='position')for(const a of list)for(let i=0;i<a.count;i++)if(!remap.has(i)&&Math.abs(a.getX(i))+Math.abs(a.getY(i))+Math.abs(a.getZ(i))>1e-5)outside++;
 }
 face.morphTargetsRelative=true;
 for(const geo of [body,face]){geo.computeBoundingSphere();geo.userData.shared=true;}
 const inverses=boneNames.map(name=>(model.bind[name]??new THREE.Matrix4()).clone().invert());
 const rest=boneNames.map(name=>model.rest[name]?.clone()??null);
 made={body,head:face,inverses,rest,triangles:{body:bodyTri.length/3,head:headTri.length/3},shapesOffHead:outside};
 model.forBones.set(key,made);return made;
}
