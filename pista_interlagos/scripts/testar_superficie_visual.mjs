import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from '../teste/node_modules/three/build/three.module.js';
import {createTrackSurface,createGuardrails,createCurbs,TRACK_DETAIL,ASPHALT_PROFILES,asphaltProfile} from '../teste/track-surface.js';

const data=JSON.parse(fs.readFileSync(new URL('../dados/pista.json',import.meta.url)));data.meta.id='interlagos';
// Each circuit's asphalt has its own age: new roads darker with few sealed cracks, old ones greyer.
assert.deepEqual(asphaltProfile(data),ASPHALT_PROFILES.interlagos,'Interlagos keeps the reference asphalt');
assert(asphaltProfile({meta:{id:'chapeco'}}).tone<1&&asphaltProfile({meta:{id:'chapeco'}}).tar<0&&asphaltProfile({meta:{id:'piracicaba'}}).tar>0,'new roads darker, old ones sealed');
assert.equal(asphaltProfile({meta:{id:'chapeco',asphalt:{tone:.5}}}).tone,.5,'meta.asphalt overrides the profile');
assert.deepEqual(asphaltProfile({meta:{id:'nova'}}),ASPHALT_PROFILES.interlagos,'an unknown circuit falls back to the reference');
// Textures themselves are browser assets. Mock only the loader so the same material,
// geometry and live quality transitions run without a DOM or graphics driver.
const original=THREE.TextureLoader.prototype.loadAsync;
THREE.TextureLoader.prototype.loadAsync=async()=>new THREE.Texture();
let surface;
try{surface=await createTrackSurface({capabilities:{getMaxAnisotropy:()=>8}},data,{quality:'ultra'});}
finally{THREE.TextureLoader.prototype.loadAsync=original;}
const rails=createGuardrails(data),curbs=createCurbs(data);
const pitMaterial=surface.cloneMaterial({polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1});
const railPositions=Array.from(rails.rails.geometry.attributes.position.array);
const reflector=rails.root.getObjectByName('Refletores_velocidade');
const fullCount=reflector.count;
assert(fullCount>100,'speed cues are distributed round the circuit');
assert.equal(rails.root.children.filter(m=>m.isInstancedMesh&&m!==rails.root.getObjectByName('Postes_guardrail')).length,2,'all reflector pairs require only two draws');

for(const quality of ['ultra','baixo','medio','alto','baixo','ultra']){
 surface.setQuality(quality);rails.setQuality(quality);curbs.userData.setQuality(quality);
 const detail=TRACK_DETAIL[quality],mat=surface.material;
 assert.equal(surface.stats.quality,quality);
 assert.equal(mat.defines.ROAD_DETAIL,detail.shader);
 assert.equal(mat.defines.STANDARD,'','preserve Three standard-material shader define');
 assert.equal(pitMaterial.defines.ROAD_DETAIL,detail.shader,'pit-lane clone follows every live quality switch');
 assert.equal(pitMaterial.onBeforeCompile,mat.onBeforeCompile);
 assert.equal(mat.map.anisotropy,Math.min(detail.anisotropy,8),'anisotropy respects GPU limits');
 assert(mat.map.isTexture&&!mat.normalMap&&!mat.roughnessMap,'one packed map: stones, slopes and polish from the same lookups');
 assert.equal(pitMaterial.map,mat.map,'the pit lane is the same asphalt');
 assert.equal(reflector.count,Math.ceil(fullCount*detail.reflectors));
 assert.equal(reflector.visible,detail.reflectors>0);
 assert.deepEqual(Array.from(rails.rails.geometry.attributes.position.array),railPositions,'quality never changes collision rail geometry');
 const shader={vertexShader:THREE.ShaderLib.standard.vertexShader,fragmentShader:THREE.ShaderLib.standard.fragmentShader,uniforms:{}};
 mat.onBeforeCompile(shader);
 assert(shader.vertexShader.includes('attribute vec4 roadData;'));
 assert(shader.fragmentShader.includes('#if ROAD_DETAIL > 1'),'expensive marks are compiled out on modest GPUs');
 assert(shader.fragmentShader.includes('#if ROAD_DETAIL > 0'),'and the relief on the lowest');
 assert.equal(shader.uniforms.roadAnisotropy.value,Math.min(detail.anisotropy,8));assert.equal(shader.uniforms.roadBump.value,detail.normal);
 assert(shader.uniforms.groundNoiseMap.value.isTexture,'the shared noise tile');
 assert(shader.fragmentShader.indexOf('uniform sampler2D map;')<0&&shader.fragmentShader.indexOf('#include <map_pars_fragment>')<shader.fragmentShader.indexOf('vec3 stonesAt('),'the stones are read after the map is declared');
 assert(!shader.fragmentShader.includes('#include <normal_fragment_maps>'),'normal shader hook remains valid for this Three version');
 assert(!shader.fragmentShader.includes('#include <roughnessmap_fragment>'),'roughness shader hook remains valid for this Three version');
 for(const mesh of curbs.children){
  assert.equal(Boolean(mesh.material.normalMap),detail.shader>0);
  assert.equal(Boolean(mesh.material.roughnessMap),detail.shader>0);
 }
}

// Weathered zinc is a pale grey: never darker than the posts behind it.
{const posts=rails.root.getObjectByName('Postes_guardrail').material,rail=rails.rails.material;assert(rail.color.r*(1-rail.metalness)>posts.color.r*(1-posts.metalness)*1.5,'the beam stays lighter than its posts, in the shade too');}
// The paving nobody races on: the road's stones, no texture read on the light builds; it follows the quality switches.
{
 const apron=surface.apronMaterial();assert.equal(apron.map,surface.material.map);assert.equal(apron.defines.ROAD_DETAIL,TRACK_DETAIL.ultra.shader);
 surface.setQuality('baixo');assert.equal(apron.defines.ROAD_DETAIL,0);surface.setQuality('ultra');
 const shader={vertexShader:THREE.ShaderLib.standard.vertexShader,fragmentShader:THREE.ShaderLib.standard.fragmentShader,uniforms:{}};apron.onBeforeCompile(shader);
 const light=shader.fragmentShader.split('#if ROAD_DETAIL > 1')[1].split('#else')[1].split('#endif')[0];assert(!light.includes('texture'),'the light builds read no texture for it');
 assert(!shader.fragmentShader.includes('#include <map_fragment>')&&shader.uniforms.roadWetness);apron.dispose();
}
// Curvelo's service lane over the lap: only its asphalt carries the lines that make them one road.
{
 const fragment=async id=>{THREE.TextureLoader.prototype.loadAsync=async()=>new THREE.Texture();try{const s=await createTrackSurface({capabilities:{getMaxAnisotropy:()=>8}},{...data,meta:{...data.meta,id}},{quality:'baixo'}),shader={vertexShader:THREE.ShaderLib.standard.vertexShader,fragmentShader:THREE.ShaderLib.standard.fragmentShader,uniforms:{}};s.material.onBeforeCompile(shader);s.material.dispose();return shader.fragmentShader;}finally{THREE.TextureLoader.prototype.loadAsync=original;}};
 assert((await fragment('curvelo')).includes('*(1.0-roadBeside)'));assert(!(await fragment('interlagos')).includes('roadBeside'),'no other circuit pays for it');
}

// A road triangle crosses s=0: surface detail must stay continuous instead of
// interpolating all 4.3 km of wear through a triangle at the finish line.
const p=data.samples.at(-1),q=data.samples[0],g=new THREE.BufferGeometry();
g.setAttribute('position',new THREE.Float32BufferAttribute([p[1],p[3],-p[2],q[1],q[3],-q[2],q[1]+q[9],q[3],-q[2]-q[10]],3));
const before=Array.from(g.attributes.position.array),mapped=surface.geometry(g);
assert.deepEqual(Array.from(mapped.attributes.position.array),before,'asphalt appearance preserves physical vertices');
const coords=mapped.attributes.roadData;
const s=[coords.getY(0),coords.getY(1),coords.getY(2)];
assert(Math.max(...s)-Math.min(...s)<20,'finish seam keeps metre-scale texture continuity');
assert(Array.from(coords.array).every(Number.isFinite));

const maps=new Set(),geometries=new Set(),materials=new Set();
for(const root of [rails.root,curbs])root.traverse(object=>{if(object.geometry)geometries.add(object.geometry);if(object.material)materials.add(object.material);});
materials.add(surface.material);materials.add(pitMaterial);geometries.add(mapped);
for(const mat of materials){for(const value of Object.values(mat))if(value?.isTexture)maps.add(value);mat.dispose();}
for(const map of maps)map.dispose();for(const geometry of geometries)geometry.dispose();
console.log(`Superficie visual: quatro qualidades, transicoes ao vivo, mapas e geometria OK; ${fullCount} refletores instanciados.`);
