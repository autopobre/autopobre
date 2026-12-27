import * as THREE from 'three';
import {TestCar} from './physics.js';
import {chainLinkMaterial} from './interlagos-pit.js';
import {muralPlan,muralGround,MURAL,BARRIER} from './pit-lane.js';

// The giant mural of Interlagos (user, 2026-12-27: "um painel gigante com umas pinturas do senna e outras pessoas"): 225 m
// of painted retaining wall over the Laranjinha's run-off, seen from the Senna S's exit to the end of the bend. The
// picture is its own file (scripts/gerar_mural_interlagos.py); here, on the plan of pit-lane.js (muralPlan), the wall it is
// painted on, with the debris fence on its coping (posts that lean in over the pit lane), the black barrier with its
// white top along the run-off, both pavings and the row of floodlights at its foot, whose light the painted face takes
// in its own shader after dark. Six draws, one more at night; one program of its own (the face).

const FENCE={every:3,rise:3.4,lean:.55,kink:.62,at:-.24},LAMP={first:MURAL.south+4.5,every:9,out:7.5};
// The picture's place in its file: f 0..1 along the strip from the south end, h 0..1 up it, in the row the station's
// piece belongs to (the strip is cut in four rows, one over the other; a gutter round each).
export function muralUv(f,h,row=Math.min(MURAL.rows-1,Math.floor(f*MURAL.rows))){
 const [W,H,gx,gy]=MURAL.atlas,rh=H/MURAL.rows;return [(gx+(f*MURAL.rows-row)*(W-2*gx))/W,1-(row*rh+gy+(1-h)*(rh-2*gy))/H];
}
// Dice for a place, the same every race.
const chance=(i,j=0)=>{const h=Math.sin(i*127.1+j*311.7)*43758.5453;return h-Math.floor(h);};

// Flat faces with a colour each, [x, y, z] in track metres, gathered into one geometry.
class Faces{
 constructor(){this.p=[];this.n=[];this.c=[];this.uv=[];}
 quad(a,b,c,d,out,col,uv=null){
  let nx=(c[1]-a[1])*(d[2]-b[2])-(c[2]-a[2])*(d[1]-b[1]),ny=(c[2]-a[2])*(d[0]-b[0])-(c[0]-a[0])*(d[2]-b[2]),nz=(c[0]-a[0])*(d[1]-b[1])-(c[1]-a[1])*(d[0]-b[0]);const l=Math.hypot(nx,ny,nz);if(l<1e-9)return;
  if(nx*out[0]+ny*out[1]+nz*out[2]<0){[b,d]=[d,b];if(uv)uv=[uv[0],uv[3],uv[2],uv[1]];nx=-nx;ny=-ny;nz=-nz;}
  for(const [q,k] of [[a,0],[b,1],[c,2],[a,0],[c,2],[d,3]]){this.p.push(q[0],q[2],-q[1]);this.n.push(nx/l,nz/l,-ny/l);if(col)this.c.push(col[0],col[1],col[2]);if(uv)this.uv.push(uv[k][0],uv[k][1]);}
 }
 // A bar from a to b, w wide along u and h along v (unit vectors across it), its long faces only, or with its ends.
 bar(a,b,u,w,v,h,col,ends=false){
  const at=(p,i,j)=>[0,1,2].map(k=>p[k]+u[k]*w*i/2+v[k]*h*j/2);
  for(const [i,j,m,n,o] of [[1,-1,1,1,u],[-1,-1,-1,1,u.map(x=>-x)],[-1,1,1,1,v],[-1,-1,1,-1,v.map(x=>-x)]])this.quad(at(a,i,j),at(b,i,j),at(b,m,n),at(a,m,n),o,col);
  if(ends)for(const [p,s] of [[a,-1],[b,1]])this.quad(at(p,-1,-1),at(p,1,-1),at(p,1,1),at(p,-1,1),[0,1,2].map(k=>(b[k]-a[k])*s),col);
 }
 mesh(name,material,{shadow=true}={}){
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(this.p,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(this.n,3));
  if(this.c.length)g.setAttribute('color',new THREE.Float32BufferAttribute(this.c,3));if(this.uv.length)g.setAttribute('uv',new THREE.Float32BufferAttribute(this.uv,2));
  return still(new THREE.Mesh(g,material),name,shadow);
 }
}
// Standing still, with the tight box the culling and the first race frame's uploads go by (perf-probe.js).
function still(mesh,name,shadow=false){
 mesh.name=name;mesh.castShadow=shadow;mesh.receiveShadow=true;mesh.matrixAutoUpdate=false;mesh.geometry.computeBoundingBox();mesh.geometry.computeBoundingSphere();mesh.userData.cullBox=mesh.geometry.boundingBox.clone().expandByScalar(.2);return mesh;
}

export function createMural(data,{mobile=false,lean=false,level='completo',ground,road=null}={}){
 const root=new THREE.Group(),plan=muralPlan(data);root.name='Mural_Laranjinha';if(!plan)return {root,obstacles:[],clearings:[],stats:{}};
 const probe=new TestCar(data),G=muralGround(data,(x,y)=>probe.sample(x,y,probe.nearest(x,y,true).i)),S=plan.stations,{south,length,height,band,out,thick,lip}=MURAL,fine=!mobile&&!lean&&level!=='leve',up=[0,0,1];
 const at=(s,e,z)=>[s.x+s.ex*e,s.y+s.ey*e,z],face=s=>[s.ex,s.ey,0],back=s=>[-s.ex,-s.ey,0],along=s=>[s.tx,s.ty,0];

 // ---------- The painted face: the wall, and its coping jutting out over it, painted too. Past the picture's two ends,
 // where the bank buries the wall, its last sky goes on.
 const picture=(()=>{
  const p=[],n=[],uv=[],w=[],idx=[],lipAt=height-band,profile=[[0,0,1],[0,lipAt,1],[0,lipAt,0],[out,lipAt,0],[out,lipAt,1],[out,height,1]];let last=-1;
  const column=(s,f,row)=>{
   for(const [e,h,front] of profile){const q=at(s,e,s.base+h),t=muralUv(f,h/height,row);p.push(q[0],q[2],-q[1]);n.push(...(front?[s.ex,0,-s.ey]:[0,-1,0]));uv.push(...t);w.push(s.m-south,h);}
   return p.length/3-profile.length;
  };
  for(let i=0;i+1<S.length;i++){
   const a=S[i],b=S[i+1],fa=Math.min(1,Math.max(0,(a.m-south)/length)),fb=Math.min(1,Math.max(0,(b.m-south)/length)),row=Math.min(MURAL.rows-1,Math.floor((fa+fb)/2*MURAL.rows+1e-9));
   if(row!==last){column(a,fa,row);last=row;}
   const k=column(b,fb,row),j=k-profile.length;for(const c of [0,2,4])idx.push(j+c,k+c,k+c+1,j+c,k+c+1,j+c+1);
  }
  const g=new THREE.BufferGeometry();for(const [name,list,size] of [['position',p,3],['normal',n,3],['uv',uv,2],['muralAt',w,2]])g.setAttribute(name,new THREE.Float32BufferAttribute(list,size));g.setIndex(idx);return g;
 })();
 const uniforms={muralNight:{value:0},muralBounce:{value:2.7}},paint=paintedMaterial(uniforms),painted=still(new THREE.Mesh(picture,paint),'Mural_pintura');root.add(painted);

 // ---------- Concrete, steel and rubber in one draw, a colour each.
 const solid=new Faces(),grey=k=>[.3*k,.295*k,.28*k],steel=[.13,.135,.14],mid=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2,ex:a.ex,ey:a.ey});
 for(let i=0;i+1<S.length;i++){
  const a=S[i],b=S[i+1],k=.92+.16*chance(i,3);
  // The coping's top and the lip behind it; under the picture a strip of bare plinth, down into the ground; and the
  // wall's back, inside the bank, for its shadow over the run-off when the sun is behind it.
  solid.quad(at(a,out,a.top),at(b,out,b.top),at(b,-thick,b.top),at(a,-thick,a.top),up,grey(k));
  solid.quad(at(a,-thick,a.top),at(b,-thick,b.top),at(b,-thick,b.base-.5),at(a,-thick,a.base-.5),back(a),grey(k*.9));
  if(a.foot<a.base+.5||b.foot<b.base+.5)solid.quad(at(a,.01,a.base+.02),at(b,.01,b.base+.02),at(b,.01,b.base-1.1),at(a,.01,a.base-1.1),face(a),grey(.42*k));
 }
 // At each end the wall turns back to the pit lane's outer wall and closes the bank.
 for(const [s,dir] of [[S[0],-1],[S.at(-1),1]]){
  const o=[s.tx*dir*.3,s.ty*dir*.3],shift=(q,d)=>[q[0]+o[0]*d,q[1]+o[1]*d,q[2]],low=s.foot-2.2,t=along(s).map(v=>v*dir);
  const A=at(s,out,s.top),B=at(s,-s.back,s.top),down=q=>[q[0],q[1],low];
  solid.quad(shift(A,1),shift(B,1),shift(down(B),1),shift(down(A),1),t,grey(.9));solid.quad(A,B,shift(B,1),shift(A,1),up,grey(1));solid.quad(A,shift(A,1),shift(down(A),1),down(A),face(s),grey(.9));
 }
 // The debris fence: posts up from the coping, their heads leaning in over the pit lane, a rail along the foot, the bend
 // and the head.
 const posts=[],F=FENCE,count=Math.round((plan.total-1)/F.every);
 for(let k=0;k<=count;k++){const s=plan.face(.5+(plan.total-1)*k/count),b=at(s,F.at,s.top-.05),t=at(s,F.at,s.top+F.rise),h=at(s,F.at-F.lean,s.top+F.rise+F.kink);posts.push([b,t,h]);
  solid.bar(b,t,along(s),.09,face(s),.1,steel);const l=Math.hypot(F.lean,F.kink),v=[s.ex*F.kink/l,s.ey*F.kink/l,F.lean/l];solid.bar(t,h,along(s),.08,v,.09,steel,!lean);
  if(k)for(const [j,z] of lean?[[1,0]]:[[0,.12],[1,0],[2,0]]){const lift=q=>[q[0],q[1],q[2]+z];solid.bar(lift(posts[k-1][j]),lift(posts[k][j]),up,.045,face(s),.045,steel);}
 }
 const veil=new Faces(),white=null;for(let k=1;k<posts.length;k++){const [a0,a1,a2]=posts[k-1],[b0,b1,b2]=posts[k],m0=(k-1)*F.every,m1=k*F.every,h1=F.rise,h2=h1+Math.hypot(F.lean,F.kink),o=[S[0].ex,S[0].ey,0];
  veil.quad(a0,b0,b1,a1,o,white,[[m0,0],[m1,0],[m1,h1],[m0,h1]]);veil.quad(a1,b1,b2,a2,o,white,[[m0,h1],[m1,h1],[m1,h2],[m0,h2]]);}
 const link=chainLinkMaterial(),fence=veil.mesh('Mural_alambrado',link,{shadow:false});fence.renderOrder=1;fence.onBeforeRender=renderer=>link.userData.onPass(renderer);root.add(fence);
 // The barrier: black blocks in courses, each its own wear, under a dirty white top.
 const line=plan.barrier,H=BARRIER.height,T=BARRIER.thick,courses=lean?1:3,cap=.2;
 for(let i=0;i+1<line.length;i++){
  const a=line[i],b=line[i+1],P=(p,d,z)=>[p.x+p.bx*d,p.y+p.by*d,p.z+z],n=[-a.bx,-a.by,0],m=[a.bx,a.by,0],dirt=.8+.2*chance(i,1),w=(.56+.24*chance(i,2))*dirt,pale=[w,w*.98,w*.92];
  for(let c=0;c<courses;c++){const z0=c?(H-cap)*c/courses:-.55,z1=(H-cap)*(c+1)/courses,v=.034+.04*chance(i*3+c,7)+(c?0:.02);solid.quad(P(a,0,z0),P(b,0,z0),P(b,0,z1),P(a,0,z1),n,[v,v*.98,v*.94]);}
  solid.quad(P(a,0,H-cap),P(b,0,H-cap),P(b,0,H),P(a,0,H),n,pale);solid.quad(P(a,0,H),P(b,0,H),P(b,T,H),P(a,T,H),up,pale);solid.quad(P(a,T,H),P(b,T,H),P(b,T,H-cap),P(a,T,H-cap),m,pale);solid.quad(P(a,T,H-cap),P(b,T,H-cap),P(b,T,-.55),P(a,T,-.55),m,[.05,.049,.047]);
 }
 for(const [p,q] of [[line[0],line[1]],[line.at(-1),line.at(-2)]]){const P=(d,z)=>[p.x+p.bx*d,p.y+p.by*d,p.z+z];solid.quad(P(0,-.55),P(T,-.55),P(T,H),P(0,H),[p.x-q.x,p.y-q.y,0],[.03,.03,.029]);}
 // The floodlights: small heads on the bank behind the barrier, each a little out of line, turned up at the picture.
 const glow=new Faces(),lamps=[];
 for(let k=0,m=LAMP.first;m<south+length;m+=LAMP.every,k++){
  const s=plan.face(m+(chance(k,11)-.5)*1.2);let d=Infinity;for(const p of line)d=Math.min(d,Math.hypot(p.x-s.x,p.y-s.y));
  const e=Math.max(2.2,Math.min(LAMP.out,d-T-.6)),q=at(s,e,0),z=ground(q[0],q[1]),tilt=.5+.12*chance(k,12),f=[-s.ex*Math.cos(tilt),-s.ey*Math.cos(tilt),Math.sin(tilt)],v=[s.ex*Math.sin(tilt),s.ey*Math.sin(tilt),Math.cos(tilt)],c=[q[0],q[1],z+.42],R=(i,j,l)=>[0,1,2].map(n=>c[n]+f[n]*i+v[n]*j+along(s)[n]*l),black=[.02,.02,.021];
  solid.bar(R(-.13,0,0),R(.13,0,0),along(s),.56,v,.36,black,true);for(const i of [-.24,.24])solid.bar([c[0]+s.tx*i,c[1]+s.ty*i,z-.3],[c[0]+s.tx*i,c[1]+s.ty*i,c[2]],along(s),.05,face(s),.05,steel);
  const L=[R(.135,-.13,-.23),R(.135,-.13,.23),R(.135,.13,.23),R(.135,.13,-.23)];solid.quad(...L,f,[.22,.23,.24]);glow.quad(...L.map(p=>p.map((x,n)=>x+f[n]*.004)),f,null);lamps.push(s.m-south);
 }
 const stuff=new THREE.MeshStandardMaterial({name:'Mural_estrutura',vertexColors:true,roughness:.9,metalness:0}),structure=solid.mesh('Mural_estrutura',stuff);root.add(structure);
 const lens=glow.mesh('Mural_refletores',new THREE.MeshBasicMaterial({name:'Mural_refletores',color:new THREE.Color(5,4.5,3.6)}),{shadow:false});lens.receiveShadow=false;lens.visible=false;root.add(lens);

 // ---------- The two pavings: the run-off out to the barrier, and behind the wall the ground it holds up.
 const paving=paved(G,data,road,line);root.add(paving);

 // ---------- For the cameras, the wall and its fence as plain faces. For the trees and houses, the open view: from the
 // lap where the mural comes into sight to where it is left behind.
 const hull=new Faces(),steps=S.filter((s,i)=>i%6===0||i===S.length-1);for(let i=0;i+1<steps.length;i++){const a=steps[i],b=steps[i+1];hull.quad(at(a,out,a.base-1),at(b,out,b.base-1),at(b,out,b.top),at(a,out,a.top),face(a),null);}
 const obstacle=hull.mesh('Mural_obstaculo',new THREE.MeshBasicMaterial(),{shadow:false});obstacle.updateMatrixWorld(true);
 const L=data.meta.reconstructed_xy_m,view=[...data.samples.filter(p=>p[0]>2040&&p[0]<2340).map(p=>[p[1]+p[9]*p[4]/2,p[2]+p[10]*p[4]/2]),...S.map(s=>[s.x,s.y]).reverse()],inside=(x,y)=>{let r=false;for(let i=0,j=view.length-1;i<view.length;j=i++){const [ax,ay]=view[i],[bx,by]=view[j];if((ay>y)!==(by>y)&&x<ax+(y-ay)*(bx-ax)/(by-ay))r=!r;}return r;};
 const clearings=[];for(let y=36;y<300;y+=7)for(let x=-420;x<-225;x+=7)if(inside(x,y))clearings.push({x,y,r:6});

 // ---------- The picture's file: the smaller one where the scenery is light. Until it is in (ready: main.js waits a
 // moment for it before the race shows) the wall is painted plain sky; a file that fails is asked for once more.
 const file=`./assets/texturas/mural_interlagos_v1${fine?'':'_p'}.webp`,stats={drawCalls:5,triangles:0,texture:file.split('/').at(-1),textureMB:fine?42.7:10.7,length,height,barrier:+line.at(-1).m.toFixed(1),lamps:lamps.length,clearings:clearings.length,night:0};
 root.traverse(o=>{if(o.isMesh&&o!==lens)stats.triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;});
 const fetch=()=>new THREE.TextureLoader().loadAsync(file),again=()=>new Promise(done=>setTimeout(done,1500)).then(fetch);
 const loaded=typeof document==='undefined'?Promise.resolve():fetch().catch(again).then(map=>{
  map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=fine?16:4;const plain=paint.map;paint.map=map;plain.dispose();stats.loaded=true;
 }).catch(e=>{console.warn('Mural de Interlagos sem a pintura:',e);stats.loaded=false;});
 const ready=()=>Promise.race([loaded,new Promise(done=>setTimeout(done,6000))]);

 // 0 by day; at dusk (.45) the floodlights are already on, weaker against the last light; 1 at night.
 let night=0,wet=0;const bounce=()=>{uniforms.muralBounce.value=(night>=.99?.3:night>0?1.8:2.7)*(1-.5*Math.min(1,wet*2.5));};
 function setNight(v){night=v;bounce();uniforms.muralNight.value=v>0?(v>=.99?1:.35):0;lens.visible=v>0;stats.night=v;}
 // Rain darkens the paint and the concrete a little and gives them a sheen.
 function setRain(w){wet=w;bounce();paint.roughness=.88-.4*w;stuff.roughness=.9-.4*w;paint.color.setScalar(1-.14*w);stuff.color.setScalar(1-.3*w);}
 return {root,obstacles:[obstacle],clearings,stats,ready,setNight,setRain};
}

// Matt paint (the panels' joints and the dust are in the picture). muralAt: metres along the picture and up it. The wall
// looks east, away from the sun: what lights it by day is the bright paving at its foot and the open sky before it, more
// than the scene's even ambient has (muralBounce: less at dusk, half under a rain sky, as even on one side as on the
// other). After dark each floodlight's pool climbs it, widening, warm at the foot and weaker toward the coping, no two
// quite the same; little else reaches it: the masts the night's one direct light stands for are over the pits, behind it.
function paintedMaterial(uniforms){
 const sky=new THREE.DataTexture(new Uint8Array([120,176,214,255]),1,1);sky.colorSpace=THREE.SRGBColorSpace;sky.needsUpdate=true;
 const m=new THREE.MeshStandardMaterial({name:'Mural_pintura',map:sky,roughness:.88,metalness:0});
 m.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,uniforms);
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute vec2 muralAt;varying vec2 vMural;').replace('#include <begin_vertex>','#include <begin_vertex>\nvMural=muralAt;');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec2 vMural;uniform float muralNight,muralBounce;\nfloat muralDice(float k){return fract(sin(k*78.233)*43758.5453);}')
   .replace('#include <lights_fragment_end>','#include <lights_fragment_end>\nreflectedLight.indirectDiffuse*=muralBounce;reflectedLight.directDiffuse*=1.0-.7*muralNight;').replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
if(muralNight>0.0){
 float k=floor((vMural.x-4.5)/9.0+.5),wash=.1,reach=1.7+.36*vMural.y;
 for(int i=-1;i<=1;i++){float j=k+float(i),d=(vMural.x-4.5-j*9.0-(muralDice(j)-.5)*1.2)/reach;wash+=exp(-d*d)*(.8+.4*muralDice(j+31.0));}
 wash*=smoothstep(-1.4,2.0,vMural.y)*mix(1.0,.3,smoothstep(1.4,8.2,vMural.y));
 totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.0,.88,.7)*wash*muralNight*.2;
}`);
 };
 m.customProgramCacheKey=()=>'interlagos-mural-v1';return m;
}

// Both pavings in one mesh of the lap's own old asphalt (track-surface.js apronMaterial): each vertex its patch, the
// earth over its edges, thicker in the corner under the barrier.
function paved(G,data,road,line){
 const {color:tone,dust}=road?.tone??{color:[.106,.1065,.1075],dust:[.2,.155,.11]},p=[],uv=[],col=[],idx=[];
 const lay=(rows,shade)=>rows.forEach((row,i)=>{
  const base=p.length/3-(i?row.length:0);
  row.forEach((q,k)=>{p.push(q[0],q[2],-q[1]);uv.push(q[0]/2,q[1]/2);const [patch,earth]=shade(i,k,row.length,q);for(let c=0;c<3;c++)col.push(tone[c]*patch*(1-earth)+dust[c]*.8*earth);
   if(i&&k){const a=base+k-1,b=a+row.length;idx.push(a,b,a+1,a+1,b,b+1);}});
 });
 const patch=(i,k)=>1.22+.14*Math.sin(i*.31+k*.2)*Math.sin(i*.083+2)+.2*(chance(i,k)-.5);
 lay(G.runoff,(i,k,n)=>{const end=Math.min(i,G.runoff.length-1-i),far=n-1-k;return [patch(i,k),Math.min(.85,(k===0?.25:0)+(far<1?.55*chance(i,40):far<2?.22*chance(i,41):0)+(end<3?.75-.2*end:0)+.16*chance(Math.floor(i/4),k+80)*chance(k,90))];});
 lay(G.terrace,(i,k,n)=>[patch(i+300,k),Math.min(.7,.12+.4*chance(i,k+60)*(k<2?1:.4))]);
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
 // (Facing up whichever way its rows run.)
 for(let i=0;i<idx.length;i+=3){const [a,b,c]=[idx[i]*3,idx[i+1]*3,idx[i+2]*3];if((p[b+2]-p[a+2])*(p[c]-p[a])-(p[b]-p[a])*(p[c+2]-p[a+2])<0)[idx[i+1],idx[i+2]]=[idx[i+2],idx[i+1]];}
 g.setIndex(idx);g.computeVertexNormals();
 return still(new THREE.Mesh(g,road?.apronMaterial?.()??new THREE.MeshStandardMaterial({name:'Asfalto_escape',vertexColors:true,roughness:.93})),'Mural_escape');
}
