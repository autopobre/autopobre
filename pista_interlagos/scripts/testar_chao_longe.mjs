// The ground's far pieces in fewer triangles (ground-lod.js), on two circuits' own grids: no crack beside any neighbour,
// nothing turned over or missing, the ground by the asphalt untouched, the heights within what the eye can tell, and the
// piece shown right for the distance. Node only.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from '../teste/node_modules/three/build/three.module.js';
import {GroundLod,GROUND_LOD,coarseTriangles} from '../teste/ground-lod.js';
import {terrainMesh} from '../teste/open-circuit.js';
import {buildTrackField} from '../teste/landscape.js';

// The edges only one triangle uses, one way round: the piece's outline (and its holes').
const outline=g=>{const ix=g.index.array,s=g.drawRange.start,e=Math.min(ix.length,s+g.drawRange.count),open=new Set();for(let t=s;t<e;t+=3)for(let k=0;k<3;k++){const a=ix[t+k],b=ix[t+(k+1)%3];if(!open.delete(b*2**21+a))open.add(a*2**21+b);}return open;};
const plan=(g,least={v:Infinity})=>{const p=g.attributes.position,ix=g.index.array,s=g.drawRange.start,e=Math.min(ix.length,s+g.drawRange.count);let sum=0;for(let t=s;t<e;t+=3){const [a,b,c]=[ix[t],ix[t+1],ix[t+2]],v=(p.getZ(b)-p.getZ(a))*(p.getX(c)-p.getX(a))-(p.getX(b)-p.getX(a))*(p.getZ(c)-p.getZ(a));least.v=Math.min(least.v,v);sum+=v;}return sum;};
for(const id of ['pista','pista_floripa']){
 const data=JSON.parse(readFileSync(new URL(`../dados/${id}.json`,import.meta.url))),t=data.terrain,heights=Float32Array.from((t.heights??t.z).flat?.()??(t.heights??t.z)),field=buildTrackField(data);
 const root=terrainMesh(data,heights,new THREE.MeshBasicMaterial()),full=root.children.map(m=>m.geometry),roadside=(x,z)=>{const c=field.cell(x,-z);return c>=0&&field.edge[c]<30;};
 const lod=new GroundLod(root.children,{step:t.step,keep:roadside}),total=lod.stats.full;
 // (the grid's border leaves slivers of a hundred triangles: nothing to gain there)
 const large=full.filter(g=>Math.min(g.index.count,g.drawRange.count)>3000).length;assert.ok(large>15&&lod.stats.pieces>=large&&lod.stats.coarse<total*.55,`${id}: ${lod.stats.coarse} of ${total} triangles far off`);
 let kept=0;const off=[[],[]];
 for(const {lists} of lod.pieces){
  const base=outline(lists[0].geometry),area=plan(lists[0].geometry),pos=lists[0].geometry.attributes.position,all=new Set(lists[0].geometry.index.array);
  lists.slice(1).forEach(({geometry:g,gap})=>{
   const level=GROUND_LOD.findIndex(l=>l.gap===gap);assert.equal(g.attributes.position,pos,'the same vertices');const mine=outline(g),least={v:Infinity};
   assert.ok(mine.size===base.size&&[...mine].every(e=>base.has(e)),`${id}: the outline kept, no crack beside a neighbour`);
   assert.ok(Math.abs(plan(g,least)-area)<area*1e-5&&least.v>0,`${id}: the same ground covered once (${least.v})`);
   const used=new Set(g.index.array);for(const v of all)if(roadside(pos.getX(v),pos.getZ(v))){assert.ok(used.has(v),'the ground by the asphalt as it is');kept++;}
   // How far the drawn ground is from a vertex that went, right above or below it.
   const cells=new Map(),size=t.step*8,ix=g.index.array;for(let k=0;k<ix.length;k+=3){const xs=[0,1,2].map(q=>pos.getX(ix[k+q])),zs=[0,1,2].map(q=>pos.getZ(ix[k+q]));for(let i=Math.floor(Math.min(...xs)/size);i<=Math.floor(Math.max(...xs)/size);i++)for(let j=Math.floor(Math.min(...zs)/size);j<=Math.floor(Math.max(...zs)/size);j++){const key=i*1e5+j;if(!cells.has(key))cells.set(key,[]);cells.get(key).push(k);}}
   let n=0;for(const v of all){if(used.has(v)||n++%5)continue;const x=pos.getX(v),z=pos.getZ(v);for(const k of cells.get(Math.floor(x/size)*1e5+Math.floor(z/size))??[]){const [a,b,c]=[ix[k],ix[k+1],ix[k+2]],ax=pos.getX(a),az=pos.getZ(a),bx=pos.getX(b)-ax,bz=pos.getZ(b)-az,cx=pos.getX(c)-ax,cz=pos.getZ(c)-az,d=bx*cz-cx*bz,u=((x-ax)*cz-cx*(z-az))/d,w=(bx*(z-az)-(x-ax)*bz)/d;if(u<-1e-6||w<-1e-6||u+w>1+1e-6)continue;
    off[level].push(Math.abs(pos.getY(v)-(pos.getY(a)*(1-u-w)+pos.getY(b)*u+pos.getY(c)*w)));break;}}
  });
 }
 assert.ok(kept>1000,'roadside vertices looked at');
 // In lines of a 1080p picture at the distance where each list comes in: most under half a line, the odd bank a few.
 const lines=off.map((l,k)=>{l.sort((a,b)=>a-b);return [.5,.99,1].map(q=>l[Math.ceil(l.length*q)-1]*935/GROUND_LOD[k].gap);});
 assert.ok(lines.every(([half,most,worst])=>half<.5&&most<2&&worst<6),`${id}: ${JSON.stringify(lines)}`);console.log(id,JSON.stringify(lod.stats),'linhas de 1080p (metade, 99%, pior):',lines.map(l=>l.map(v=>v.toFixed(2)).join(' ')).join(' | '));
 // By distance: all whole beside the camera, and again once the mirror has had its turn.
 const s=data.samples[0],eye=new THREE.Vector3(s[1],s[3]+2,-s[2]),shown=()=>lod.pieces.map(p=>p.lists.findIndex(l=>l.geometry===p.mesh.geometry));
 lod.update(eye);const main=shown();lod.pieces.forEach((p,i)=>{const d=p.box.distanceToPoint(eye);assert.ok(main[i]===0||d>p.lists[main[i]].gap);if(d<GROUND_LOD[0].gap)assert.equal(main[i],0);});assert.ok(main.includes(0)&&main.some(k=>k>0));
 lod.coarse(eye,.1);assert.ok(shown().reduce((a,b)=>a+b)>main.reduce((a,b)=>a+b));lod.back();assert.deepEqual(shown(),main);
 lod.off=true;lod.update(eye);assert.ok(shown().every(k=>k===0));lod.off=false;lod.update(eye);
 // Freed with the circuit: the full lists back, the shared vertices never thrown away with a far list.
 let freed=0;for(const g of lod.owned)g.addEventListener('dispose',e=>{freed++;assert.equal(Object.keys(e.target.attributes).length,0);});const owned=lod.owned.length;lod.dispose();assert.equal(freed,owned);root.children.forEach((m,i)=>assert.ok(m.geometry===full[i]&&m.geometry.attributes.position));
}
assert.ok(GroundLod.share(1080,60)>.99&&GroundLod.share(1080,60)<1.01&&GroundLod.share(540,60)<.51&&GroundLod.share(1080,12)>4,'a longer lens looks nearer');
assert.equal(coarseTriangles(new THREE.BufferGeometry().setAttribute('position',new THREE.BufferAttribute(new Float32Array(9),3)),{cell:8}),null,'no list, nothing to thin');
console.log('Chão ao longe: menos triângulos, sem fresta, beira da pista intacta, lista certa pela distância.');
