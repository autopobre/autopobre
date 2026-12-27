import * as THREE from 'three';
import {TestCar} from './physics.js';

// Beside the lap: the paved shoulders, the flat turn's paved run-off and its gravel trap; metres along the lap (from, to)
// and from its middle (lo, hi; right of it below zero). No grass grows there (verge-vegetation.js).
const HALF=7,SHOULDER=8.4,RUNOFF={from:880,to:1100,edge:11.5},TRAP={from:890,to:1085,edge:30};
export const CURVELO_APRONS=Object.freeze([{from:0,to:1250,lo:-SHOULDER,hi:-HALF},{from:0,to:1250,lo:HALF,hi:SHOULDER},{from:RUNOFF.from,to:RUNOFF.to,lo:-RUNOFF.edge,hi:-SHOULDER},{from:TRAP.from,to:TRAP.to,lo:-TRAP.edge,hi:-RUNOFF.edge}]);
export const curveloAprons=data=>data.meta?.id==='curvelo'?CURVELO_APRONS:[];

// groundMaterial/gravelMap come from the shared landscape; the scene falls back to plain colours.
export function createCurveloScene(data,roadSurface,{groundMaterial=null,gravelMap=null}={}){
 const root=new THREE.Group();root.name='Circuito_Oval_de_Curvelo';
 const car=new TestCar(data),a=data.samples;
 const mat=(color,extras={})=>new THREE.MeshStandardMaterial({color,roughness:.95,...extras});
 const grass=mat(0xffffff,{vertexColors:true}),concrete=mat(0x8f918b,{name:'Concreto'}),white=mat(0xe9e2cb,{polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}),dark=mat(0x292e30),roof=mat(0x667477,{name:'Boxes_azul',metalness:.35,roughness:.6});
 function mesh(g,m,name){g.computeVertexNormals();const o=new THREE.Mesh(g,m);o.name=name;o.receiveShadow=true;root.add(o);return o;}
 // step: widest gap between vertices across the strip. Off the asphalt the ground curves
 // down into the hills, and a strip spanning it in one quad sinks under the terrain mid-way.
 // outer: how far out its outer edge stands at s, in place of start (a paving that widens along the lap).
 function strip(start,end,material,name,from=0,to=1250,step=Infinity,outer=null){
  const positions=[],uv=[],indices=[],n=Math.max(1,Math.ceil(Math.abs(end-start)/step));
  for(let i=0;i<=a.length;i++){
   const p=a[i%a.length];car.index=i%a.length;const [lo,hi]=[outer?outer(p[0]):start,end].sort((a,b)=>a-b);
   for(let k=0;k<=n;k++){
    const d=lo+(hi-lo)*k/n,x=p[1]+p[9]*d,y=p[2]+p[10]*d;positions.push(x,car.sample(x,y).z+.008,-y);uv.push(d/2,(i===a.length?1250:p[0])/2);
   }
   if(i&&a[i-1][0]>=from&&a[i-1][0]<=to)for(let k=0;k<n;k++){const v=(i-1)*(n+1)+k,w=v+n+1;indices.push(v,w,v+1,v+1,w,w+1);}
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeVertexNormals();
  return mesh(material===roadSurface.material?roadSurface.geometry(g):g,material,name);
 }
 // Terrain is locally sculpted to the same banking used by car/wheel physics.
 const t=data.terrain,positions=[],colors=[],indices=[],vertices=new Map();
 function terrainVertex(x,y){
  const key=x+','+y;if(vertices.has(key))return vertices.get(key);
  car.index=car.nearest(x,y,true).i;const surface=car.sample(x,y),index=positions.length/3;
  // Refine the road/shoulder blend so the terrain cannot bury the banked kerb.
  positions.push(x,surface.z-.09,-y);
  const v=.5+.5*Math.sin(x*.15+Math.sin(y*.07))*Math.cos(y*.12),c=new THREE.Color().setRGB(.20+v*.065,.255+v*.055,.095+v*.03);colors.push(c.r,c.g,c.b);
  vertices.set(key,index);return index;
 }
 for(let iy=0;iy<t.ny-1;iy++)for(let ix=0;ix<t.nx-1;ix++){
  const x=t.x0+ix*t.step,y=t.y0+iy*t.step;
  car.index=car.nearest(x+5,y+5,true).i;
  const divisions=Math.abs(car.sample(x+5,y+5).d)<24?4:1,step=t.step/divisions;
  for(let row=0;row<divisions;row++)for(let col=0;col<divisions;col++){
   const px=x+col*step,py=y+row*step;
   const v0=terrainVertex(px,py),v1=terrainVertex(px+step,py),v2=terrainVertex(px,py+step),v3=terrainVertex(px+step,py+step);
   indices.push(v0,v1,v2,v1,v3,v2);
  }
 }
 const terrain=new THREE.BufferGeometry();terrain.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));terrain.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));terrain.setIndex(indices);mesh(terrain,groundMaterial??grass,'Terreno_Cerrado_aproximado');
 // The paving beside the lap (track-surface.js apronMaterial): older and paler than the road, each vertex its own patch,
 // the verge's earth over it, thick and ragged toward the grass and in the corner under the kerb. One draw for all of it.
 const paving=roadSurface.apronMaterial?.()??mat(0xffffff,{vertexColors:true}),{color:tone,dust}=roadSurface.tone??{color:[.106,.1065,.1075],dust:[.22,.19,.14]};
 const chance=(i,j)=>{const h=Math.sin(i*127.1+j*311.7)*43758.5453;return h-Math.floor(h);},ease=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
 function pave(start,name,from,to,outer=()=>start){
  const g=strip(start,Math.sign(start)*HALF,paving,name,from,to,.7,outer).geometry,uv=g.attributes.uv,colors=[];
  for(let i=0;i<uv.count;i++){
   const d=uv.getX(i)*2,s=uv.getY(i)*2,row=Math.round(s/2),col=Math.round(Math.abs(d)/.7),out=Math.abs(outer(s))-Math.abs(d);
   const patch=1.28+.16*Math.sin(s*.09+Math.sign(d))*Math.sin(s*.031+2)+.2*(chance(row,col)-.5),earth=Math.min(.85,(1-ease(out/1.1))*(.3+.65*chance(row,col+40))+.22*chance(Math.floor(row/3),col+80)*chance(row,90));
   for(let k=0;k<3;k++)colors.push(tone[k]*patch*(1-earth)+dust[k]*.8*earth);
  }
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
 }
 pave(SHOULDER,'Acostamento_interno',0,1250);pave(-SHOULDER,'Acostamento_externo',0,RUNOFF.from);pave(-SHOULDER,'Acostamento_externo',RUNOFF.to,1250);
 // The flat turn's external apron, widening from the shoulder and back into it, followed by a broad gravel trap.
 pave(-RUNOFF.edge,'Escape_asfaltado',RUNOFF.from,RUNOFF.to,s=>-SHOULDER-(RUNOFF.edge-SHOULDER)*ease((s-RUNOFF.from)/10)*ease((RUNOFF.to-s)/10));
 strip(-7,7,roadSurface.material,'Asfalto_Curvelo');
 for(const side of [-1,1])strip(side*6.75,side*6.89,white,'Linha_borda');
 const gravel=strip(-TRAP.edge,-RUNOFF.edge,gravelMap&&roadSurface.gravelMaterial?.(gravelMap)||mat(0xffffff,{vertexColors:true}),'Caixa_de_brita',TRAP.from,TRAP.to,1.5);
 const gravelColors=[];for(let i=0;i<gravel.geometry.attributes.position.count;i++){const c=.9+.2*chance(i%97,i>>5);gravelColors.push(.31*c,.285*c,.24*c);}gravel.geometry.setAttribute('color',new THREE.Float32BufferAttribute(gravelColors,3));
 function box(x,y,z,w,h,d,m,name,heading=0){const o=mesh(new THREE.BoxGeometry(w,h,d),m,name);o.position.set(x,y,z);o.rotation.y=heading;o.castShadow=true;return o;}
 const p=a[0],heading=Math.atan2(p[8],p[7]);
 const point=(s,offset)=>{const p=a.reduce((best,q)=>Math.abs(q[0]-s)<Math.abs(best[0]-s)?q:best,a[0]);return {x:p[1]+p[9]*offset,y:3+p[5]*offset,z:-p[2]-p[10]*offset,heading:Math.atan2(p[8],p[7])};};
 // Two rows of checkers across the actual timing line, including on the minimap.
 for(let row=0;row<2;row++)for(let col=0;col<20;col++){
  const d=-7+(col+.5)*.7,s=(row-.5)*.7;
  box(p[1]+p[7]*s+p[9]*d,3.08,-p[2]-p[8]*s-p[10]*d,.7,.02,.7,(row+col)%2?dark:white,'Linha_chegada',heading);
 }
 for(let i=0;i<8;i++){const q=point(1250-12-i*8, i%2?2.4:-2.4);box(q.x,3.078,q.z,.1,.02,2.1,white,'Marca_grid',q.heading);}
 for(const d of [-10,10])box(p[1]+p[9]*d,6,-p[2]-p[10]*d,.25,6,.25,dark,'Portico_poste');
 const sign=box(0,8.6,0,.45,1.5,20,dark,'Portico_Curvelo',heading);
 function label(text,w,h){const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=128;const ctx=canvas.getContext('2d');ctx.fillStyle='#172b27';ctx.fillRect(0,0,1024,128);ctx.fillStyle='#ffdb32';ctx.font='bold 67px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,512,64,960);const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;return new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({map,side:THREE.DoubleSide}));}
 const title=label('CURVELO · AUTO-POBRE RACING',18,1.25);title.rotation.y=-Math.PI/2;title.position.x=-.24;sign.add(title);
 // Stands on the opposite straight; the garages stand on the infield behind the service
 // lane (pit-building.js).
 for(let step=0;step<6;step++){
  const b=point(710,19+step*1.3);box(b.x,b.y+.4+step*.65,b.z,65,.65,1.5,step%2?white:concrete,'Arquibancada_Curvelo',b.heading);
 }
 const tower=point(1190,-42);box(tower.x,7,tower.z,8,8,7,white,'Torre_cronometragem',tower.heading);box(tower.x,11.3,tower.z,9,.4,8,roof,'Torre_cobertura',tower.heading);
 return root;
}
