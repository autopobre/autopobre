import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from '../teste/node_modules/three/build/three.module.js';
import {buildTrackField} from '../teste/landscape.js';
import {createVergeVegetation,grassMask,groundMap,WAKE_CARS} from '../teste/verge-vegetation.js';
import {createCurveloData} from '../teste/curvelo-data.js';
import {CURVELO_APRONS} from '../teste/curvelo-scene.js';
import {groundProfile,groundToneUniforms,GROUND_PROFILES,packGround} from '../teste/ground-textures.js';
import {groundNoiseTexture} from '../teste/ground-noise.js';
import {sceneryBands,bandClearance,fitGround,groundHeight,smoothBankNormals} from '../teste/track-clearance.js';

const data=JSON.parse(fs.readFileSync(new URL('../dados/pista.json',import.meta.url)));data.meta.id='interlagos';
const field=buildTrackField(data),fit=fitGround(data),ground=(x,y)=>groundHeight(data.terrain,fit.heights,x,y);
// --- The mask: where grass may stand. A dry exclusion and an artificial paved patch verify the two independent masks.
const excluded=data.samples[Math.floor(data.samples.length*.25)],dry=(x,y)=>Math.hypot(x-excluded[1],y-excluded[2])>40;
const vegetated=(x,y)=>x<excluded[1]-20||x>excluded[1]+20?1:0;
const {nx,ny,sx,sy,x0,y0}=field,mask=grassMask({data,field,ground,vegetated,dry}),cells=mask.texture.image.data;
assert(mask.cells*mask.cellArea>2e5,'grass along the whole lap (m2)');
const bands=sceneryBands(data).map(b=>({...b,margin:0})),road=bands.filter(b=>b.name==='pista'),built=bands.filter(b=>b.name!=='pista'&&b.name!=='abismo');let checked=0,minBuilt=Infinity;
for(let j=0;j<ny;j+=5)for(let k=0;k<nx;k+=5){
 const i=(j*nx+k)*4;if(!cells[i])continue;const x=x0+(k+.5)*sx,y=y0+(j+.5)*sy;checked++;
 assert(dry(x,y),'grass obeys the dry mask');if(field.edge[j*nx+k]>=.4)assert(vegetated(x,y),'and the cover mask');
 // As the shader reads it: a card stands only past the metres the mask keeps from the nearest band.
 if(field.edge[j*nx+k]<cells[i+1]/255*4)continue;
 assert(bandClearance(road,x,y).distance>-.3,'no blade on the asphalt');minBuilt=Math.min(minBuilt,bandClearance(built,x,y).distance);
}
assert(checked>2000);assert(minBuilt>1.8,'nor by a garage, the pit lane or a stand: '+minBuilt);
// The cells under the asphalt's own edge follow the ground beside them: none by a paved run-off (the excluded band's sides
// left out: there the ground beside may lie across its border).
{let under=0,grown=0;for(let i=0;i<nx*ny;i++){if(field.edge[i]>=.4||field.edge[i]<-1||field.bands[field.owner[i]]!=='pista')continue;const x=x0+(i%nx+.5)*sx;if(Math.abs(x-excluded[1])<17){under++;assert(!cells[i*4],'no grass along the edge of a paved run-off');}else grown+=cells[i*4]>0;}
 assert(under>20&&grown>1000,`cells under the edge: ${under} by the paving, ${grown} by the lawns`);}
// The kerbs' width stays clear (samples 13 right, 14 left).
let kerbs=0;for(let i=0;i<data.samples.length;i+=7)for(const side of [-1,1]){const p=data.samples[i],flag=side<0?13:14;if(!p[flag])continue;
 const o=side*(p[4]/2+.6),c=field.cell(p[1]-p[8]*o,p[2]+p[7]*o);if(c<0||!cells[c*4]||field.bands[field.owner[c]]!=='pista')continue;kerbs++;assert(cells[c*4+1]/255*4>1,'the kerb keeps the grass off it');}
assert(kerbs>50,'kerbs checked: '+kerbs);

// --- The ground the cards stand on: its height and the very normal the visible ground is lit by, banks smoothed.
{
 const t=data.terrain,map=groundMap(t,ground),d=map.image.data,n=t.nx*t.ny,position=new Float32Array(n*3),index=[];
 for(let g=0;g<n;g++)position.set([t.x0+g%t.nx*t.step,d[g*2],-(t.y0+Math.floor(g/t.nx)*t.step)],g*3);
 for(let j=0;j<t.ny-1;j++)for(let i=0;i<t.nx-1;i++){const a=j*t.nx+i,b=a+1,c=b+t.nx,e=a+t.nx;index.push(a,b,c,a,c,e);}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(position,3));g.setIndex(index);g.computeVertexNormals();smoothBankNormals(g,t);
 const normal=g.attributes.normal;let worst=0,steep=0;
 for(let k=0;k<n;k++){const a=Math.floor(d[k*2+1]/2048),x=a/1023.5-1,z=(d[k*2+1]-a*2048)/1023.5-1;worst=Math.max(worst,Math.abs(x-normal.getX(k)),Math.abs(z-normal.getZ(k)));if(normal.getY(k)<.95)steep++;}
 assert(worst<.002&&steep>1000,`the cards are lit as the ground is: ${worst} over ${steep} steep nodes`);map.dispose();g.dispose();
}
// --- The strip between the lap and the pit wall grows none, even where the ground beside it would (Goiânia's grid).
for(const file of ['pista','pista_goiania']){
 const d=JSON.parse(fs.readFileSync(new URL(`../dados/${file}.json`,import.meta.url)));d.meta.id??='interlagos';
 const own=buildTrackField(d),grass=grassMask({data:d,field:own,ground:()=>3,vegetated:()=>1,dry:()=>true}).texture,cells=grass.image.data;let strip=0,beyond=0;
 for(const wall of d.pit.walls)if(wall.name==='Muro_boxes')for(const [x,y] of wall.points){const c=own.cell(x,y);if(own.bands[own.owner[c]]==='pista'&&own.edge[c]>.4&&own.edge[c]<2.4){strip++;assert(!cells[c*4],`${file}: grass at the pit wall's foot`);}}
 for(let i=0;i<cells.length;i+=4)beyond+=cells[i]>0;assert(strip>40&&beyond>20000,`${file}: ${strip} ${beyond}`);grass.dispose();own.texture.dispose();
}
// --- Curvelo's paved shoulders, its run-off and the gravel trap grow none; the verge right after them does.
{
 const oval=createCurveloData(),own=buildTrackField(oval),grass=grassMask({data:oval,field:own,ground:()=>3,vegetated:()=>1,dry:()=>true}),cell=(p,d)=>own.cell(p[1]-p[8]*d,p[2]+p[7]*d);let bare=0,lawn=0;
 for(const p of oval.samples){for(const {from,to,lo,hi} of CURVELO_APRONS)if(p[0]>=from&&p[0]<=to)for(let d=lo;d<=hi;d+=.4){assert(!grass.texture.image.data[cell(p,d)*4],`grass on the paving at ${p[0].toFixed(0)} m, ${d} m out`);bare++;}
  for(const d of [-34,34])if(p[0]>200&&p[0]<1050)lawn+=grass.texture.image.data[cell(p,d)*4]>0;}
 assert(bare>5000&&lawn>700,`${bare} ${lawn}`);grass.texture.dispose();own.texture.dispose();
}

// --- The cards: a fixed set for any circuit, drawn only in the camera's own picture.
const tone=groundToneUniforms(groundProfile(data),.12),atlas=new THREE.Texture(),build=level=>createVergeVegetation({data,field,ground,dry,vegetated,level,tone,atlas});
const high=build('completo'),ultra=build('denso'),low=build('leve');
assert(high.count>10000&&ultra.count>high.count&&low.count<high.count/4,`cards by level: ${low.count} ${high.count} ${ultra.count}`);
assert(ultra.reach>high.reach&&ultra.reach<=145&&low.reach<high.reach,'and so does how far they stand');
assert(high.root.children.length<=2,'a draw or two for the whole lap');
const camera=new THREE.PerspectiveCamera(58),p=data.samples[0];camera.position.set(p[1],p[3]+2,-p[2]);camera.rotation.y=.7;camera.updateMatrixWorld();high.update(camera,[{x:p[1],y:p[2],heading:1}]);
for(const mesh of high.root.children){
 const g=mesh.geometry,card=g.getAttribute('card'),n=g.instanceCount;
 assert(!mesh.castShadow&&mesh.receiveShadow&&!mesh.frustumCulled&&mesh.userData.live,'lit, no shadow draws, moves with the camera');
 mesh.onBeforeRender(null,null,camera);assert(g.instanceCount===n,'drawn in the picture');mesh.onBeforeRender(null,null,new THREE.PerspectiveCamera());assert.equal(g.instanceCount,0,'not in the mirrors nor the reflections');mesh.onBeforeRender(null,null,camera);
 for(let i=0;i<card.count;i++)assert(card.getX(i)>=0&&card.getX(i)<1&&card.getY(i)>=0&&card.getY(i)<1);
 // Spread evenly: every sixteenth of the square holds its share.
 const share=new Array(16).fill(0);for(let i=0;i<card.count;i++)share[Math.floor(card.getX(i)*4)*4+Math.floor(card.getY(i)*4)]++;
 assert(Math.min(...share)>card.count/16*.8&&Math.max(...share)<card.count/16*1.2,'no bunching: '+share);
 const shader={uniforms:{},vertexShader:THREE.ShaderLib.physical.vertexShader,fragmentShader:THREE.ShaderLib.physical.fragmentShader};mesh.material.onBeforeCompile(shader);
 for(const name of ['trackField','grassMask','grassHeight','groundNoiseMap','landGreen','landTune','vergeCars','pressCars','grassRing'])assert(shader.uniforms[name],'uniform '+name);
 assert(!shader.vertexShader.includes('#include <begin_vertex>')&&shader.vertexShader.includes('vec3 transformed=vec3(0.0);'),'the foot is worked out before the normal');
 assert(shader.fragmentShader.includes('directLight.color*grassBack'),'the sun through the blades has its shadow counted');
 assert(mesh.material.userData.terrain,'the cars\' lamps light it as they light the ground');
 const ring=shader.uniforms.grassRing.value,d=Math.hypot(ring.x-camera.position.x,ring.y-camera.position.z);assert(d>5&&d<ring.z*1.3,'the square lies ahead of the camera');
}
assert.equal(high.root.children[0].material.userData.wake.pressCarCount.value,1,'the car on the grass presses it');
camera.position.y+=200;high.update(camera);assert(!high.root.visible,'nothing from far above');
// Later structures keep it off their feet.
let spot=null;for(let i=0;i<nx*ny&&!spot;i++)if(cells[i*4]&&field.edge[i]>8)spot={x:x0+(i%nx+.5)*sx,y:y0+(Math.floor(i/nx)+.5)*sy,r:3,i};
const own=high.mask.image.data;assert.equal(own[spot.i*4],255);high.clearAround([spot]);assert.equal(own[spot.i*4],0,'later trackside structures clear the grass');
high.setCars(Array.from({length:9},(_,k)=>({x:k,y:2*k,vx:30,vy:-4})));assert.equal(high.wakeInfo().cars,WAKE_CARS);

// --- The ground's colours and textures.
for(const [id,g] of Object.entries(GROUND_PROFILES)){
 const [r,gr,b]=g.green;assert(gr>r&&r>b&&gr/r<1.6,`${id}: the lawn is a dull green, never lime`);
 assert(g.dry[0]>g.dry[1]&&g.dry[1]>g.dry[2]&&g.dry[0]/g.dry[2]<2.6,`${id}: straw`);assert(g.soil[0]>g.soil[1]&&g.soil[1]>g.soil[2]);
}
assert.equal(groundProfile({meta:{id:'chapecooval'}}).soil,GROUND_PROFILES.chapeco.soil,'a layout takes its place\'s land');
assert.equal(groundProfile({meta:{id:'nova'}}).mown,GROUND_PROFILES.interlagos.mown,'an unknown circuit takes the reference');
{const size=4,small=2,color=new Uint8ClampedArray(size*size*3*4),relief=new Uint8ClampedArray(small*small*3*4);for(let i=0;i<size*size*3;i++)color.set([Math.floor(i/size),i%size,7,255],i*4);for(let i=0;i<small*small*3;i++)relief.set([i,100+i,200+i,255],i*4);
 const out=packGround(color,relief,size,small);assert.deepEqual([...out.color.slice(0,4)],[3,0,7,202],'rows bottom up, the height in alpha');assert.deepEqual([...out.color.slice(size*size*4,size*size*4+4)],[7,0,7,206],'the second layer');assert.deepEqual([...out.slope.slice(0,2)],[2,102]);}
{const noise=groundNoiseTexture(),d=noise.image.data;let sum=0,lo=255,hi=0;for(let i=0;i<d.length;i+=4){sum+=d[i];lo=Math.min(lo,d[i]);hi=Math.max(hi,d[i]);}const mean=sum/(d.length/4)/255;assert(mean>.47&&mean<.53&&lo<12&&hi>243,`the noise covers 0..1 round a half: ${mean} ${lo} ${hi}`);assert.equal(groundNoiseTexture(),noise,'one texture for the session');}
for(const v of [high,ultra,low])v.dispose();mask.texture.dispose();field.texture.dispose();
console.log(JSON.stringify({checked,minBuilt:+minBuilt.toFixed(2),cells:mask.cells,m2:Math.round(mask.cells*mask.cellArea),low:low.count,high:high.count,ultra:ultra.count}));
console.log('vegetacao: ok');
