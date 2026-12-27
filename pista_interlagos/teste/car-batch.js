import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {finishClass,finishMaterial,carTone} from './car-finish.js';
import {clusterGeometry} from './car-lod.js';
import {DentPart,frameMatrix,hardMesh,partOptions} from './car-dents.js';
// The player's car as the cameras outside it see it while it drives: the same car in a quarter of the draws. Its model
// is 126 meshes (hinges, wheels, every sticker), its cabin and its driver, behind the tinted windows, another 138: more
// than half of a chase view's draw calls, each some 10 to 15 microseconds of the page's processor in every pass.
// Here, built once from the live car:
//  - the shell with its hinges shut is one mesh per material (what the shut panels hide, glTF extra "interno", left out);
//  - what turns on it (wheels, wipers, the front skirt) and the driver's limbs are one skinned mesh per material, their
//    bones the live parts themselves: they follow every pose with nothing copied;
//  - plain parts (one colour, no map: metal, hoses, the cage, the cabin) share one mesh of vertex colours with their own
//    roughness and metalness; the cabin's little pictures (gauges, tags), unreadable from outside, count as their mean colour;
//  - on the light levels (cell, in metres) those plain parts, the cabin and the driver lose the triangles smaller than a
//    pixel there (car-lod.js clusterGeometry): a third of the car's; the paint, the rims and the rest of the bodywork that
//    wear no picture lose those a finer cell apart (CAR_BATCH.fine of it); what wears one, the numbers and the stickers keep
//    theirs;
//  - see-through parts keep their own draws (their order matters), a sticker only while its side faces the camera.
// It is only a picture: the live car stays as the rest of the game knows it, and the two change places round a frame's
// passes (show, back: main.js runFrame). Up close (NEAR), with a part open, on foot, in the cockpit and wherever a part's
// material has changed since, the live car is drawn.
export const CAR_BATCH=Object.freeze({near:3.2,fine:.6});
const PLAIN_MAPS=['map','normalMap','roughnessMap','metalnessMap','alphaMap','bumpMap','emissiveMap','aoMap','clearcoatMap','clearcoatNormalMap'];
// The numbers cut out of white sheet keep every corner.
const LETTERS=/^Branco/,MOVER=/_PIVO$/,SKIRT=/^Saia_/,identity=new THREE.Matrix4();
const list=m=>Array.isArray(m)?m:[m];
const mapped=m=>PLAIN_MAPS.some(k=>m[k]);
// A part's look at a glance: its colour baked into the shared mesh must still be its own (a driver's gloves, a new suit).
// A part as it came from the maker: a dented one (car-dents.js) wears a copy of its shape. The batch is built from the
// straight car and dents its own meshes (dentParts), so a crash never builds it again.
const straight=o=>o.geometry.userData.intact??o.geometry;
const tone=m=>Array.isArray(m)||!m.color?0:m.color.r*3+m.color.g*5+m.color.b*7;
// A material the shared vertex-colour one stands for exactly: a plain standard one, lit, opaque, nothing patched in.
const plainlike=m=>m.isMeshStandardMaterial&&m.onBeforeCompile===THREE.Material.prototype.onBeforeCompile&&!(m.clearcoat>0)&&!m.transparent&&!(m.alphaTest>0)&&!mapped(m)&&!m.vertexColors&&!m.wireframe&&!m.emissive?.getHex()&&finishClass(m.name)==='trim';
// The mean colour of a texture (times its material's own), read once.
const means=new WeakMap();
function meanColor(m){
 const color=m.color?m.color.clone():new THREE.Color(.2,.2,.2),image=m.map?.image;if(!image)return color;
 if(!means.has(m.map)){
  let mean=null;
  try{const c=document.createElement('canvas');c.width=c.height=8;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(image,0,0,8,8);const d=x.getImageData(0,0,8,8).data;let r=0,g=0,b=0,a=0;for(let i=0;i<d.length;i+=4){const w=d[i+3];r+=d[i]*w;g+=d[i+1]*w;b+=d[i+2]*w;a+=w;}
   if(a)mean=new THREE.Color().setRGB(r/a/255,g/a/255,b/a/255,THREE.SRGBColorSpace);}catch{}
  means.set(m.map,mean);
 }
 const mean=means.get(m.map);return mean?color.multiply(mean):color;
}
// Roughness and metalness by vertex on the shared plain material.
function surfPatch(shader){
 shader.vertexShader='attribute vec2 surf;varying vec2 vSurf;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvSurf=surf;');
 shader.fragmentShader='varying vec2 vSurf;\n'+shader.fragmentShader.replace('#include <roughnessmap_fragment>','float roughnessFactor=vSurf.x;').replace('#include <metalnessmap_fragment>','float metalnessFactor=vSurf.y;');
}
function plainMaterial(side){const m=new THREE.MeshStandardMaterial({name:'Carro_lote_cores',vertexColors:true,roughness:1,metalness:1,side});m.onBeforeCompile=surfPatch;m.customProgramCacheKey=()=>'carro_lote_cores';finishMaterial(m);return m;}
// One part's geometry in the frame it will be drawn in, as plain floats (the GLB's may be quantised), one index range of
// it when it wears several materials.
function part(geometry,range,matrix,{uv,uv1,color},fill,cell=0){
 const src=geometry.attributes;let n=src.position.count,g=new THREE.BufferGeometry();const copy=(from,size)=>{const out=new Float32Array(n*size);for(let i=0;i<n;i++)for(let k=0;k<size;k++)out[i*size+k]=from.getComponent(i,k);return new THREE.BufferAttribute(out,size);};
 g.setAttribute('position',copy(src.position,3));if(src.normal)g.setAttribute('normal',copy(src.normal,3));
 if(uv)g.setAttribute('uv',src.uv?copy(src.uv,2):new THREE.BufferAttribute(new Float32Array(n*2),2));
 if(uv1)g.setAttribute('uv1',src.uv1?copy(src.uv1,2):new THREE.BufferAttribute(new Float32Array(n*2),2));
 if(color)g.setAttribute('color',src.color&&!fill?copy(src.color,3):new THREE.BufferAttribute(new Float32Array(n*3).fill(1),3));
 const index=geometry.index,start=range?.start??0,count=Math.min(range?.count??Infinity,(index?index.count:n)-start),ids=new Uint32Array(count);
 // A mirrored part (negative scale) keeps facing outward: its triangles turn over with it.
 const turn=matrix.determinant()<0;for(let i=0;i<count;i++){const j=turn?i-i%3+(3-i%3)%3:i;ids[i]=index?index.getX(start+j):start+j;}
 g.setIndex(new THREE.BufferAttribute(ids,1));if(!src.normal)g.computeVertexNormals();g.applyMatrix4(matrix);
 if(cell&&!uv1&&count>300){const light=clusterGeometry(g,{cell,tint:color&&!fill});if(light.index.count){g.dispose();g=light;n=g.attributes.position.count;if(color&&fill)g.setAttribute('color',new THREE.BufferAttribute(new Float32Array(n*3),3));}else light.dispose();}
 if(fill){const c=g.attributes.color.array,s=new Float32Array(n*2);for(let i=0;i<n;i++){c[i*3]=fill.color.r;c[i*3+1]=fill.color.g;c[i*3+2]=fill.color.b;s[i*2]=fill.roughness;s[i*2+1]=fill.metalness;}g.setAttribute('surf',new THREE.BufferAttribute(s,2));}
 return g;
}
const skinned=(g,bone)=>{const n=g.attributes.position.count,w=new Float32Array(n*4),s=new Uint8Array(n*4);for(let i=0;i<n;i++){s[i*4]=bone;w[i*4]=1;}g.setAttribute('skinIndex',new THREE.BufferAttribute(s,4));g.setAttribute('skinWeight',new THREE.BufferAttribute(w,4));return g;};
// A sticker's triangles, a hundred or so of them spread over it: [point, normal] in the car's frame, to tell whether any
// of it faces the camera.
function facing(g){
 const p=g.attributes.position,ix=g.index,count=ix.count/3,step=Math.max(1,Math.floor(count/96)),out=[],a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3();
 for(let t=0;t<count;t+=step){a.fromBufferAttribute(p,ix.getX(t*3));b.fromBufferAttribute(p,ix.getX(t*3+1)).sub(a);c.fromBufferAttribute(p,ix.getX(t*3+2)).sub(a);b.cross(c);if(b.lengthSq()>1e-16){b.normalize();out.push(a.x,a.y,a.z,b.x,b.y,b.z);}}
 return new Float32Array(out);
}
// (a little past edge on still counts: the sampled triangles stand for their neighbours)
function faces(samples,eye){for(let i=0;i<samples.length;i+=6){const x=eye.x-samples[i],y=eye.y-samples[i+1],z=eye.z-samples[i+2];if(x*samples[i+3]+y*samples[i+4]+z*samples[i+5]>-.12*Math.sqrt(x*x+y*y+z*z))return true;}return false;}
export class CarBatch{
 constructor(parent){
  this.parent=parent;this.root=new THREE.Group();this.root.name='Carro_em_lote';this.root.matrixAutoUpdate=false;this.root.visible=false;parent.add(this.root);
  this.watch=[];this.proxies=[];this.seated=[];this.hidden=[];this.owned=[];this.dentable=[];this.key='';this.shown=false;this.plain=new Map();this.twins=new Map();this.stats={meshes:0,sources:0,triangles:0,builds:0};this.off=false;
 }
 // body: the shell's groups (their hinges shut), cabin: the still copy of the cabin (cockpit.js outsideBatch), driver: his
 // root. Built when the car or anything it wears is another (the livery, the driver's suit); a tenth to half a second, so
 // under a menu or a load whenever it can be (main.js readyBatch).
 // cell: see above (0: every triangle).
 build({body,cabin,driver,cell=0}){
  this.clear();this.from={body:[...body],cabin,driver};const {parent}=this;parent.updateWorldMatrix(true,true);const inverse=parent.matrixWorld.clone().invert(),still=new Map(),moving=new Map(),bones=[],inverses=[],local=new THREE.Matrix4(),m=new THREE.Matrix4(),p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3(),scale=new THREE.Matrix4();
  this.roots=[...body,cabin,driver].filter(Boolean);this.driver=driver;this.cell=cell;
  const shown=(o,root)=>{for(let x=o;x;x=x.parent){if(!x.visible)return false;if(x===root)return true;}return false;};
  const boneOf=o=>{let i=bones.indexOf(o);if(i<0){i=bones.length;bones.push(o);o.matrixWorld.decompose(p,q,s);inverses.push(new THREE.Matrix4().makeScale(1/s.x,1/s.y,1/s.z));}return i;};
  // Where a part goes: its material's group, or the plain one of its side; o's frame: the car's, or its bone's.
  const add=(o,material,range,{bone=null,mean=false,seat=false})=>{
   const plain=mean||plainlike(material),side=plain?material.side:0,groups=bone?moving:still;
   if(!straight(o).attributes.position)return;
   const key=(plain?'plain|'+side:material.uuid)+'|'+o.renderOrder+'|'+seat;let g=groups.get(key);
   if(!g)groups.set(key,g={material:plain?null:material,side,seat,order:o.renderOrder,cast:false,parts:[],uv:false,uv1:false});
   if(bone){const i=boneOf(bone);bone.matrixWorld.decompose(p,q,s);local.copy(bone.matrixWorld).invert().multiply(o.matrixWorld);scale.makeScale(s.x,s.y,s.z);m.multiplyMatrices(scale,local);g.parts.push({o,range,material,matrix:m.clone(),bone:i});}
   else g.parts.push({o,range,material,matrix:m.multiplyMatrices(inverse,o.matrixWorld).clone(),bone:-1});
   g.cast||=o.castShadow;g.uv||=!plain&&!!straight(o).attributes.uv;g.uv1||=!plain&&!!straight(o).attributes.uv1;
  };
  const split=(o,options)=>{if(Array.isArray(o.material))for(const r of straight(o).groups)add(o,o.material[r.materialIndex],r,options);else add(o,o.material,null,options);};
  // The shell. A proxy (its geometry and material as they are) for what cannot be merged: see-through, two-toned (the tone
  // line is in the part's own frame), with tangents.
  for(const root of body)root.traverse(o=>{
   if(!o.isMesh)return;this.note(o);if(o.userData.interno||!shown(o,root))return;
   let mover=null;for(let x=o;x&&x!==root;x=x.parent)if(MOVER.test(x.name)){mover=x;break;}
   if(o.isSkinnedMesh||o.isInstancedMesh||o.morphTargetInfluences||straight(o).attributes.tangent||list(o.material).some(x=>x.transparent||x.alphaTest>0||carTone(x)>0||!x.isMeshStandardMaterial)){this.proxy(o,mover,inverse);return;}
   split(o,{bone:mover});
  });
  // The cabin through the windows: one colour a part, its panes and reflections of glass left out.
  cabin?.traverse(o=>{if(!o.isMesh||o.isInstancedMesh||o.isSkinnedMesh||list(o.material).some(x=>x.transparent))return;this.note(o);
   if(o.material.vertexColors)add(o,o.material,null,{});else split(o,{mean:true});});
  // The driver: the suit and the helmet keep their pictures; the controls' tags and screens are a colour. (His parts as he
  // sits, whether or not he is in the car now: out on foot he only hides, show.)
  const worn=o=>{for(let x=o;x&&x!==driver;x=x.parent)if(!x.visible)return false;return true;};
  driver?.traverse(o=>{if(!o.isMesh||o.isInstancedMesh||o.isSkinnedMesh)return;this.note(o);if(!worn(o))return;
   for(const [material,range] of Array.isArray(o.material)?o.geometry.groups.map(r=>[o.material[r.materialIndex],r]):[[o.material,null]]){const count=(range?.count??o.geometry.index?.count??o.geometry.attributes.position.count)/3;add(o,material,range,{bone:o,seat:true,mean:!material.transparent&&count<70||material.isMeshBasicMaterial&&!material.transparent});}});
  const skeleton=bones.length?new THREE.Skeleton(bones,inverses):null,ball=new THREE.Sphere(new THREE.Vector3(0,.7,0),3.2);
  if(skeleton)this.skeleton=skeleton;
  for(const [groups,isMoving] of [[still,false],[moving,true]])for(const g of groups.values()){
   const plain=!g.material,colored=plain||g.material.vertexColors;
   const parts=g.parts.map(x=>{const out=part(straight(x.o),x.range,x.matrix,{uv:g.uv,uv1:g.uv1,color:colored},plain?{color:meanColor(x.material),roughness:x.material.roughness??.6,metalness:x.material.map?0:x.material.metalness??0}:null,plain||g.seat||colored?cell:mapped(g.material)||LETTERS.test(g.material.name)?0:cell*CAR_BATCH.fine);return isMoving?skinned(out,x.bone):out;});
   const sizes=parts.map(x=>x.attributes.position.count),merged=mergeGeometries(parts,false);for(const x of parts)x.dispose();if(!merged)continue;
   if(merged.attributes.position.count<=65535)merged.setIndex(new THREE.BufferAttribute(Uint16Array.from(merged.index.array),1));merged.boundingSphere=ball.clone();
   let material=g.material;if(plain){if(!this.plain.has(g.side))this.plain.set(g.side,plainMaterial(g.side));material=this.plain.get(g.side);}
   if(isMoving)material=this.twin(material);
   const mesh=isMoving?new THREE.SkinnedMesh(merged,material):new THREE.Mesh(merged,material);if(isMoving){mesh.bind(skeleton,identity);mesh.boundingSphere=ball.clone();}
   Object.assign(mesh,{name:'Lote_'+(isMoving?'movel_':'')+(material.name||'motorista'),renderOrder:g.order,castShadow:g.cast,receiveShadow:true,matrixAutoUpdate:false});this.root.add(mesh);this.owned.push(merged);if(g.seat)this.seated.push(mesh);else this.dentable.push({mesh,parts:g.parts.map((x,i)=>({o:x.o,count:sizes[i],matrix:x.matrix}))});this.stats.triangles+=merged.index.count/3;
  }
  this.stats.meshes=this.root.children.length;this.stats.sources=this.watch.length;this.stats.builds++;this.built=true;return this;
 }
 proxy(o,mover,inverse){
  const mesh=o.isSkinnedMesh||o.isInstancedMesh?null:new THREE.Mesh(straight(o),o.material);if(!mesh)return;
  Object.assign(mesh,{name:'Lote_'+(list(o.material)[0].name||'peca'),renderOrder:o.renderOrder,castShadow:o.castShadow,receiveShadow:o.receiveShadow,matrixAutoUpdate:false});mesh.matrix.multiplyMatrices(inverse,o.matrixWorld);
  // A sticker flat on one side of the car is drawn only when that side can be seen.
  let cone=null;if(!mover&&!Array.isArray(o.material)&&finishClass(o.material.name)==='decal'){const g=part(straight(o),null,mesh.matrix,{},null);cone=facing(g);g.dispose();}
  this.root.add(mesh);this.proxies.push({mesh,o,mover,cone});if(!hardMesh(o))this.dentable.push({mesh,rest:mesh.matrix.clone()});
 }
 // The same material for the skinned meshes, as an object of its own to the renderer: worn by a plain mesh and a skinned
 // one alike, a material had its program looked up again twice a frame (three.js keeps one per material; a string of the
 // whole shader setup each time). All it is comes from the original, live.
 twin(material){let t=this.twins.get(material);if(!t){t=Object.create(material);t._listeners={};this.twins.set(material,t);}return t;}
 // Whether the live car is still the one built: the same models (parts: what build would take now), what turns still on
 // the car, every part's material, colour, shape and place among the shown. (Another paint picked in the race is another
 // model: the old one's wheels, the batch's bones, stood on the road where it was taken off.)
 note(o){this.watch.push([o,o.material,straight(o),tone(o.material),o.visible]);}
 stale(cell=this.cell,parts=null){
  if(!this.built||cell!==this.cell)return true;const f=this.from;
  if(parts&&(parts.cabin!==f.cabin||parts.driver!==f.driver||parts.body.length!==f.body.length||parts.body.some((o,i)=>o!==f.body[i])))return true;
  for(const bone of this.skeleton?.bones??[]){let o=bone;while(o&&o!==this.parent)o=o.parent;if(!o)return true;}
  for(const [o,material,geometry,colour,visible] of this.watch)if(o.material!==material||straight(o)!==geometry||(!o.userData.interno&&o.visible!==visible)||tone(material)!==colour)return true;return false;
 }
 // Its meshes for the dents (car-dents.js), in the car's own frame: what is still, all in it already; of what turns only
 // the front skirt gives (a mesh whose bones are elsewhere is hard: wheels, wipers).
 dentParts(){
  const out=[],frame=new THREE.Matrix4(),back=new THREE.Matrix4();
  for(const {mesh,parts,rest} of this.dentable){
   const options=partOptions(list(mesh.material)[0].name??'');
   if(!parts){out.push(new DentPart(mesh,rest,options));continue;}
   let hard=null,at=0,soft=0,matrix=null;const n=mesh.geometry.attributes.position.count;
   for(const {o,count,matrix:own} of parts){
    let stiff=hardMesh(o)||this.inCabin(o);
    if(!stiff&&mesh.isSkinnedMesh){
     if(!SKIRT.test(this.moverOf(o)?.name??''))stiff=true;
     else if(!matrix)matrix=frameMatrix(o,this.parent,frame).multiply(back.copy(own).invert()).clone();}
    if(stiff){hard??=new Uint8Array(n);hard.fill(1,at,at+count);}else soft++;at+=count;}
   if(soft)out.push(new DentPart(mesh,matrix??identity,{...options,hard}));
  }
  return out;
 }
 moverOf(o){for(let x=o;x&&x!==this.parent;x=x.parent)if(MOVER.test(x.name))return x;return null;}
 inCabin(o){const {cabin,driver}=this.from;for(let x=o;x;x=x.parent)if(x===cabin||x===driver)return true;return false;}
 // For this frame's passes: the batch in the live car's place, seen from `eye` (world). show returns whether it stands in.
 show(eye){
  const inverse=this.eyeMatrix??=new THREE.Matrix4(),at=this.eye??=new THREE.Vector3(),to=this.to??=new THREE.Vector3();
  at.copy(eye).applyMatrix4(inverse.copy(this.parent.matrixWorld).invert());if(this.off||at.distanceTo(to.set(0,.6,0))<CAR_BATCH.near)return false;
  for(const {mesh,o,mover,cone} of this.proxies){
   let seen=true;for(let x=o;x&&seen;x=x.parent){seen=x.visible;if(this.roots.includes(x))break;}
   if(seen&&cone)seen=faces(cone,at);
   mesh.visible=seen;
   if(seen&&mover){mesh.matrix.multiplyMatrices(inverse,o.matrixWorld);mesh.matrixWorldNeedsUpdate=true;}
  }
  // (the pilot out of the car, on foot)
  const seated=!!this.driver?.visible;for(const mesh of this.seated)mesh.visible=seated;
  for(const o of this.roots)if(o.visible){o.visible=false;this.hidden.push(o);}
  this.root.visible=this.shown=true;this.root.updateMatrixWorld(true);return true;
 }
 back(){if(!this.shown)return;for(const o of this.hidden)o.visible=true;this.hidden.length=0;this.root.visible=this.shown=false;}
 clear(){this.back();for(const t of this.twins.values())t.dispatchEvent({type:'dispose'});this.twins.clear();for(const g of this.owned)g.dispose();this.owned.length=0;this.skeleton?.dispose();this.skeleton=null;this.root.clear();this.watch.length=this.proxies.length=this.seated.length=this.dentable.length=0;this.built=false;Object.assign(this.stats,{meshes:0,sources:0,triangles:0});}
 // (reach: how far from the car the farthest moving part would be drawn, in metres)
 info(){const at=new THREE.Vector3(),car=this.parent.getWorldPosition(new THREE.Vector3());return {...this.stats,reach:Math.max(0,...(this.skeleton?.bones??[]).map(b=>at.setFromMatrixPosition(b.matrixWorld).distanceTo(car))),shown:this.shown,built:!!this.built,proxies:this.proxies.length,stickersSeen:this.proxies.filter(x=>x.mesh.visible).length};}
}
