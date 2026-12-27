import * as THREE from 'three';

// The ground seen from afar in fewer triangles. Its grid (4 to 5 m a cell) is cut in pieces of 400 m (perf-probe.js
// splitByCells) and the ones in view were drawn whole, a kilometre off as beside the car: two hundred and forty thousand
// triangles of a frame, as many as everything else together on Baixo, most of them smaller than a pixel. Past GROUND_LOD's
// distances a piece draws a second list of triangles over the same vertices: cells of twice the size, then of four times.
// What must not move keeps its vertices: a piece's border (so two pieces side by side never open a crack, whatever each one
// shows), the ground near the asphalt (fitted a few centimetres under it: keep), crests, banks and shores (where the
// height bends more than `bend` metres from its neighbours' mean): about a pixel of a 1080p picture at each distance.
export const GROUND_LOD=Object.freeze([{gap:260,cells:2,bend:.3},{gap:700,cells:4,bend:.8}]);

// The coarser list of triangles of an indexed geometry (its drawRange only): the vertices of a square of `cell` metres
// become one of them, the triangles that fold go. keep(x, z): vertices left as they are. Null when nothing is gained.
export function coarseTriangles(geometry,{cell,step=cell/2,bend=Infinity,keep=null}){
 const p=geometry.attributes.position,index=geometry.index;if(!index)return null;
 const start=geometry.drawRange.start,end=Math.min(index.count,start+geometry.drawRange.count),n=end-start,pos=p.array,ix=index.array,count=p.count;
 // Each vertex's ring: open on the piece's border (the sum of next minus previous round a closed one is zero), and its
 // neighbours' mean height.
 const ring=new Float64Array(count),sum=new Float64Array(count),near=new Uint16Array(count);let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity;
 for(let t=start;t<end;t+=3)for(let k=0;k<3;k++){
  const a=ix[t+k],b=ix[t+(k+1)%3],c=ix[t+(k+2)%3];ring[a]+=b-c;sum[a]+=pos[b*3+1]+pos[c*3+1];near[a]+=2;
  const x=pos[a*3],z=pos[a*3+2];if(x<x0)x0=x;if(x>x1)x1=x;if(z<z0)z0=z;if(z>z1)z1=z;
 }
 const columns=Math.ceil((x1-x0+step)/cell)+2,squares=columns*(Math.ceil((z1-z0+step)/cell)+2),square=new Int32Array(count),fixed=new Uint8Array(count),used=[],to=new Int32Array(count),held=new Uint8Array(squares),first=new Int32Array(squares);
 for(let v=0;v<count;v++){if(!near[v])continue;used.push(v);square[v]=Math.floor((pos[v*3+2]-z0+step/2)/cell)*columns+Math.floor((pos[v*3]-x0+step/2)/cell);if(ring[v]!==0||Math.abs(pos[v*3+1]-sum[v]/near[v])>bend||keep?.(pos[v*3],pos[v*3+2]))fixed[v]=1;}
 const area=(a,b,c)=>(pos[b*3+2]-pos[a*3+2])*(pos[c*3]-pos[a*3])-(pos[b*3]-pos[a*3])*(pos[c*3+2]-pos[a*3+2]);
 // A square with a vertex that stays keeps them all, so do those of a triangle the move would turn over (looked again).
 for(let pass=0;pass<4;pass++){
  held.fill(0);first.fill(-1);for(const v of used)if(fixed[v])held[square[v]]=1;
  for(const v of used){const s=square[v];if(held[s])to[v]=v;else to[v]=first[s]<0?first[s]=v:first[s];}
  const out=[];let turned=0;
  for(let t=start;t<end;t+=3){
   const a=ix[t],b=ix[t+1],c=ix[t+2],A=to[a],B=to[b],C=to[c];if(A===B||B===C||A===C)continue;
   if(area(A,B,C)*area(a,b,c)<=0){turned++;fixed[a]=fixed[b]=fixed[c]=1;continue;}
   out.push(A,B,C);
  }
  if(!turned)return out.length<n*.85?out:null;
 }
 return null;
}

// Every piece's lists, and which one it shows. pieces: still, indexed meshes over a grid of `step` metres; steps:
// GROUND_LOD; keep(x, z) as above. update(eye, share): each frame, before the passes; coarse(eye, share): the same for a
// small picture (a mirror) from its own eye; back(): the main view's again.
export class GroundLod{
 constructor(pieces,{step,steps=GROUND_LOD,keep=null}){
  this.pieces=[];this.owned=[];this.stats={pieces:0,full:0,coarse:0,ms:0};const started=performance.now();
  for(const mesh of pieces){
   const g=mesh.geometry;if(!g?.index)continue;if(!g.boundingBox)g.computeBoundingBox();mesh.updateWorldMatrix(true,false);
   // (each list is made from the one before it: a square that keeps its vertices keeps them as far as that one did)
   let from=g;const lists=[{gap:0,geometry:g}],full=Math.min(g.index.count-g.drawRange.start,g.drawRange.count)/3;let last=full;
   for(const {gap,cells,bend} of steps){
    const out=coarseTriangles(from,{cell:step*cells,step,bend,keep});if(!out)continue;
    // (the same vertices: only the list is new)
    const light=new THREE.BufferGeometry();for(const [name,a] of Object.entries(g.attributes))light.setAttribute(name,a);
    light.setIndex(new THREE.BufferAttribute(g.attributes.position.count>65535?Uint32Array.from(out):Uint16Array.from(out),1));light.boundingBox=g.boundingBox;light.boundingSphere=g.boundingSphere;
    lists.push({gap,geometry:light});this.owned.push(from=light);last=out.length/3;
   }
   if(lists.length<2)continue;
   this.pieces.push({mesh,lists,box:g.boundingBox.clone().applyMatrix4(mesh.matrixWorld)});this.stats.pieces++;this.stats.full+=full;this.stats.coarse+=last;
  }
  this.eye=new THREE.Vector3(0,1e9,0);this.near=1;this.off=false;this.stats.ms=Math.round(performance.now()-started);
 }
 // How near a picture of this many lines through this lens lets the lists come, against 1080 lines at 60 degrees (GROUND_LOD's
 // own); half as many lines, half as near.
 static share(lines,fov){return Math.max(.1,lines/(2*Math.tan(fov*Math.PI/360))/935);}
 show(eye,share){for(const {mesh,lists,box} of this.pieces){const d=this.off?-1:box.distanceToPoint(eye);let k=lists.length-1;while(k>0&&d<=lists[k].gap*share)k--;if(mesh.geometry!==lists[k].geometry)mesh.geometry=lists[k].geometry;}}
 update(eye,share=1){this.eye.copy(eye);this.near=share;this.show(this.eye,share);}
 coarse(eye,share=.1){this.show(eye,share);}
 back(){this.show(this.eye,this.near);}
 // The full lists back on the meshes and the others' memory freed (clearCircuit).
 dispose(){for(const {mesh,lists} of this.pieces)mesh.geometry=lists[0].geometry;
  // (their vertices are the pieces' own: only the lists go)
  for(const g of this.owned){for(const name of Object.keys(g.attributes))g.deleteAttribute(name);g.dispose();}this.owned.length=this.pieces.length=0;}
 info(){return {...this.stats,shown:this.pieces.reduce((n,{mesh})=>n+Math.min(mesh.geometry.index.count,mesh.geometry.drawRange.count)/3,0)};}
}
