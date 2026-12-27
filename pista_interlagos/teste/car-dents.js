import * as THREE from 'three';
// Bodywork that dents (user, 2026-12-26: "faz o carro amassar quando bater!!"). A car keeps a list of dents, each one a
// field over the car's own frame (x forward, y up, z to its right, the tyres on y=0) that says where any point of the car
// ends up: pushed in along the blow, dished and folded, a little proud at the rim. Every piece of the car goes through
// that same field, the skin, the stickers, the numbers, the lamps, the bumpers and what is behind them, so nothing floats
// over the metal or pokes through it. How the metal behaves:
//  - along the blow it is squeezed, never pushed through: a point `q` deep moves by D·A(q), all of D at the skin and
//    nothing where something hard stands behind (HARD: the roll cage, the engine, the wheels with their travel and
//    steering). So the skin tents over the cage's bars, the wheels stay clear and no part inside comes out;
//  - across it the dish is a polygon of flat facets with creases between them and two or three smaller ones about it,
//    folds down its flanks: what catches the light on bent sheet metal;
//  - a blow on the nose or the tail also shortens the panels that run along the car: the wings buckle outward and the
//    lid (LIDS) stands up in a tent.
// Where the triangles are bigger than the folds they are split first, only near the dent and by the length of each edge
// alone, so two panels that share an edge still meet. The geometry the car came with is never written: a dented mesh wears
// a copy (userData.intact: the one it goes back to), so what it shares with the other cars stays as it was.
// A dent is worked out per drawing of the car (the player's live model and its joined one, a rival's three levels) and
// within a time budget (BodyShop.update), nearest first: a start with six cars into each other costs a few ms a frame.
export const DENT=Object.freeze({scuff:1.6,from:2.6,deep:.28,cap:.30,seconds:.25,near:.45});
// How deep a blow at `speed` m/s goes: a scuff under 3 m/s, 4 cm at 5, 13 at 10, 25 at 20.
export const dentDepth=speed=>speed<=DENT.from?0:DENT.deep*(1-Math.exp(-(((speed-DENT.from)/10)**1.4)));
const clamp=(v,a,b)=>v<a?a:v>b?b:v,smooth=(a,b,v)=>{v=clamp((v-a)/(b-a),0,1);return v*v*(3-2*v);};
// A cheap repeatable random (mulberry32): the same seed folds the same way on every drawing of the car.
const dice=seed=>()=>{seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};
// What does not move, by name: the cage, the running engine, the wheels (and all that is in the cabin, never handed here).
export const HARD=/^Gaiola|^Pneu_|^Roda|^Motor_CONJUNTO|^Banco|^Piloto|^Capacete|^Macacao/;
export const hardMesh=o=>{const m=Array.isArray(o.material)?o.material[0]:o.material;if(HARD.test(m?.name??''))return true;for(let x=o;x;x=x.parent)if(HARD.test(x.name)||/^Roda_\w+_PIVO$/.test(x.name))return true;return false;};
const LENS=/^Lente_|^Seta_|^Lanterna_|^Vidro_farol|^Farol_lente_acesa|^Luz_de_freio/;
// Lit: out when broken.
const LIT=/^Luz_de_freio|^Lanterna_acesa|^Farol_lente_acesa/;
// Per body: the wheels (centre, radius and half width of the room they need), the lids that stand up in a tent (no higher
// than the pilot still sees the road over), the line above which the pillars and the cage make the cabin stiff and the
// roof's panel (from x to x, half its width), held all round by its frame.
export const BODIES={
 opala:{wheels:[[1.55,.316,.805],[-1.117,.316,.805]],radius:.316,half:.105,belt:.86,axis:.60,roof:[-.78,.50,.62],lids:[{x0:.98,x1:2.2,half:.73,y0:.70,y1:.80,peak:.42,rise:.54,end:1},{x0:-1.5,x1:-2.2,half:.70,y0:.78,y1:.86,peak:.5,rise:.34,end:-1}],engine:[[.95,.14,-.38],[1.93,.80,.38]],pilot:[[-.55,.45,-.66],[.05,1.0,-.12]]},
 fusca:{wheels:[[1.417,.27,.666],[-.983,.27,.666]],radius:.27,half:.10,belt:.80,axis:.52,roof:[-.80,.54,.47],lids:[{x0:.85,x1:1.9,half:.40,y0:.60,y1:.72,peak:.45,rise:.32,end:1}],engine:[[-1.62,.12,-.36],[-1.0,.62,.36]],pilot:[[-.30,.42,-.58],[.30,1.0,-.06]]},
};
// The points of what is hard, in the car's frame: the cage's tubes and the seats from their own meshes (sampled along the
// long triangles), the pilot's shoulders and arms (body.pilot), the wheels' room and the engine's box. x, y, z, margin.
export function hardPoints(root,body){
 const out=[],a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3(),seen=new Set(),put=(x,y,z,m)=>{const k=Math.round(x*40)*1e8+Math.round(y*40)*1e4+Math.round(z*40);if(!seen.has(k)){seen.add(k);out.push(x,y,z,m);}};
 root?.updateMatrixWorld(true);const inverse=root?new THREE.Matrix4().copy(root.matrixWorld).invert():null,m=new THREE.Matrix4();
 root?.traverse(o=>{
  if(!o.isMesh||!/^(Gaiola|Banco)/.test((Array.isArray(o.material)?o.material[0]:o.material).name))return;
  const g=o.geometry.userData.intact??o.geometry,p=g.attributes.position,ix=g.index;m.multiplyMatrices(inverse,o.matrixWorld);
  for(let t=0,n=ix?ix.count:p.count;t<n;t+=3){
   a.fromBufferAttribute(p,ix?ix.getX(t):t).applyMatrix4(m);b.fromBufferAttribute(p,ix?ix.getX(t+1):t+1).applyMatrix4(m);c.fromBufferAttribute(p,ix?ix.getX(t+2):t+2).applyMatrix4(m);
   for(const [s,e] of [[a,b],[b,c],[c,a]]){const n=Math.max(1,Math.ceil(s.distanceTo(e)/.03));for(let i=0;i<n;i++){const k=i/n;put(s.x+(e.x-s.x)*k,s.y+(e.y-s.y)*k,s.z+(e.z-s.z)*k,.022);}}
  }
 });
 for(const [x,y,z] of body.wheels)for(const side of [-1,1])for(let k=0;k<20;k++)for(const w of [-1,-.33,.33,1])for(const r of [1,.66,.33]){
  const angle=k/20*Math.PI*2,front=x>0?1.18:1,rr=(body.radius+.035)*r;put(x+Math.cos(angle)*rr*front,y+Math.sin(angle)*rr,side*z+w*(body.half+(x>0&&r===1?.02:0)),.02);}
 {const [[x0,y0,z0],[x1,y1,z1]]=body.pilot;for(let x=x0;x<=x1+.001;x+=.05)for(let y=y0;y<=y1+.001;y+=.05)for(const z of [z0,z1])put(x,y,z,.03);}
 const [lo,hi]=body.engine;for(let x=lo[0];x<=hi[0]+.001;x+=.05)for(let y=lo[1];y<=hi[1]+.001;y+=.05)for(const z of [lo[2],(lo[2]+hi[2])/2,hi[2]])put(x,y,z,.03);
 for(const x of [lo[0],hi[0]])for(let y=lo[1];y<=hi[1]+.001;y+=.05)for(let z=lo[2];z<=hi[2]+.001;z+=.05)put(x,y,z,.03);
 return new Float32Array(out);
}
// The body's outline as a cloud of points (one each 10 cm): where a blow meets the skin, and how far in it already is.
export function skinPoints(parts){
 const cells=new Map(),out=[];
 for(const {geometry,matrix,hard} of parts){
  if(hard===true)continue;const p=geometry.attributes.position,e=matrix.elements;
  for(let i=0;i<p.count;i++){if(hard?.[i])continue;const x=p.getX(i),y=p.getY(i),z=p.getZ(i),X=e[0]*x+e[4]*y+e[8]*z+e[12],Y=e[1]*x+e[5]*y+e[9]*z+e[13],Z=e[2]*x+e[6]*y+e[10]*z+e[14],k=Math.round(X*10)+100+(Math.round(Y*10)+20)*200+(Math.round(Z*10)+50)*20000;if(!cells.has(k)){cells.set(k,1);out.push(X,Y,Z);}}
 }
 return new Float32Array(out);
}
// ---------------------------------------------------------------------------------------------------------------- the field
const N=52,CH=4;
// Smooth noise over the dent's plane, from a small table of its own dice.
function noise2(rand){const t=new Float32Array(256);for(let i=0;i<256;i++)t[i]=rand()*2-1;return(x,y)=>{const i=Math.floor(x),j=Math.floor(y),f=x-i,g=y-j,u=f*f*(3-2*f),v=g*g*(3-2*g),h=(a,b)=>t[(a*37+b*101)&255];return(h(i,j)*(1-u)+h(i+1,j)*u)*(1-v)+(h(i,j+1)*(1-u)+h(i+1,j+1)*u)*v;};}
// A polygon's dish: 1 on its floor, 0 past its edge, flat facets between, its creases rounded over `round`.
function dish(rand,cu,cv,ru,rv,sides,floor){
 const turn=rand()*6.283,planes=[];for(let k=0;k<sides;k++){const a=turn+(k+(rand()-.5)*.62)/sides*6.283,r=.78+rand()*.34;planes.push(Math.cos(a)/(ru*r),Math.sin(a)/(rv*r));}
 return(a,b)=>{a-=cu;b-=cv;let d=0;for(let k=0;k<planes.length;k+=2){const v=a*planes[k]+b*planes[k+1];if(v>d)d=v;}const t=(d-floor)/(1-floor);return t<=0?1:t>=1?0:1-t;};
}
// What a blow does to the car, baked over the plane across it: per cell how far the skin goes (metres), how deep behind it
// the squeeze ends, the dish (0..1) and how sharply the metal is folded there.
export class DentField{
 constructor({point,normal,depth,kind='wall',seed=1,speed=0,slide=0,patch=0},body,hard){
  Object.assign(this,{point:[...point],normal:[...normal],depth,kind,seed,speed,slide,patch,body,hard,baked:false,lo:null,hi:null});
 }
 // The table itself, worked out when it is first wanted (the simulation's step only notes the blow): at one go, or while
 // `more()` gives time (form: true when it is done).
 bake(){this.form();return this;}
 form(more=null){
  if(this.baked)return true;const job=this.job??=this.baking();
  do if(job.next().done){this.job=null;return this.baked=true;}while(!more||more());return false;
 }
 *baking(){
  const {point,normal,depth,kind,seed,speed,slide,patch,body,hard}=this;
  const n=this.n=[...normal],flat=Math.abs(n[1])>.62,rand=dice(seed);
  // u across the blow (along the car when it is hit on its side), v up it.
  let v=flat?[1,0,0]:[0,1,0];const dot=v[0]*n[0]+v[1]*n[1]+v[2]*n[2];v=v.map((x,i)=>x-dot*n[i]);const l=Math.hypot(...v);v=v.map(x=>x/l);const u=[v[1]*n[2]-v[2]*n[1],v[2]*n[0]-v[0]*n[2],v[0]*n[1]-v[1]*n[0]];
  this.u=u;this.v=v;this.flat=flat;
  const D=depth,sideways=Math.abs(n[2]),big=clamp(D/.16,.35,1.25);
  // How wide: a wall lies flat on the car, a post cuts a tall notch, another car's corner a bump at bumper height.
  const [ru,rv]=kind==='post'?[.20+.35*D,.62]:kind==='car'?[.24+.22*big,.20+.17*big]:kind==='ground'?[.42+.3*big,.34+.2*big]:[Math.max(.30+.24*big+Math.min(.35,slide*.02)*sideways,Math.min(.96,patch*1.18)),.24+.22*big],whole=kind==='wall'?smooth(.42,.70,patch):0;
  this.ru=ru;this.rv=rv;const Wu=this.Wu=ru*1.32+.04,Wv=this.Wv=rv*1.32+.04;this.ku=(N-1)/(2*Wu);this.kv=(N-1)/(2*Wv);
  const C=this.C=1.25*D+.07,far=this.far=C+D;
  const noise=noise2(rand),post=kind==='post',main=dish(rand,0,0,ru,rv,post?6:5+Math.floor(rand()*2),post?.12:.2+.26*whole),more=[];
  for(let k=0,m=post?2:3;k<m;k++){const a=rand()*6.283,s=.34+rand()*.24;more.push([dish(rand,Math.cos(a)*ru*.5,Math.sin(a)*rv*.5,ru*s,rv*s,4+Math.floor(rand()*2),.06),.24+rand()*.26]);}
  // The folds: long straight pleats across the dent, a hand apart, sharp on top.
  const lean=rand()*3.1416,wave=.10+rand()*.05+.05*big,cs=Math.cos(lean),sn=Math.sin(lean),lean2=lean+1.1+rand()*.9,cs2=Math.cos(lean2),sn2=Math.sin(lean2),phase=rand(),phase2=rand(),tip=(rand()<.5?-1:1)*(.22+rand()*.28),tip2=(rand()-.5)*.5;
  const T=this.T=new Float32Array(N*N*CH),reach=new Float32Array(N*N).fill(far),H=new Float32Array(N*N);
  for(let j=0,k=0;j<N;j++){if(!(j&7))yield;for(let i=0;i<N;i++,k++){
   const a=i/this.ku-Wu,b=j/this.kv-Wv,wa=a+.035*noise(a*6+9,b*6),wb=b+.035*noise(a*6,b*6+31);
   let h=main(wa,wb)*(1+tip*wa/ru+tip2*wb/rv);const edge=h*(1-h)*4;h=h*(1.12-.12*h);
   for(const [f,w] of more){const x=f(wa,wb);h+=w*x*(.25+.75*Math.min(1,h*1.6));}
   const s=(wa*cs+wb*sn)/wave+phase,t=(wa*cs2+wb*sn2)/(wave*1.35)+phase2,pleat=1-Math.abs(2*(s-Math.floor(s))-1),pleat2=1-Math.abs(2*(t-Math.floor(t))-1);
   h=(h-(.22*pleat+.15*pleat2)*(.45*h+.6*edge)-.05*noise(a*17,b*17)*h)/1.16;
   // The rim: the metal round a dent stands a little proud.
   const out=Math.hypot(a/ru,b/rv);h-=.055*smooth(.62,.95,out)*(1-smooth(.95,1.28,out));
   H[k]=h*(1-smooth(1.05,1.3,Math.max(Math.abs(a)/Wu*1.3,Math.abs(b)/Wv*1.3)));
  }}
  // What stands behind: the nearest hard thing over each cell, spread by its own thickness and by what the smoothing into slopes takes back.
  if(hard){
   const [px,py,pz]=point,su=Math.max(2,Math.round(.036*this.ku)),sv=Math.max(2,Math.round(.036*this.kv));
   for(let k=0;k<hard.length;k+=4){
    if(!(k&4095))yield;const x=hard[k]-px,y=hard[k+1]-py,z=hard[k+2]-pz,q=x*n[0]+y*n[1]+z*n[2]-hard[k+3];if(q>far||q<-.35)continue;
    const i=Math.round((x*u[0]+y*u[1]+z*u[2]+Wu)*this.ku),j=Math.round((x*v[0]+y*v[1]+z*v[2]+Wv)*this.kv);if(i<-su||j<-sv||i>=N+su||j>=N+sv)continue;
    const r=Math.max(0,q);for(let jj=Math.max(0,j-sv);jj<=Math.min(N-1,j+sv);jj++)for(let ii=Math.max(0,i-su);ii<=Math.min(N-1,i+su);ii++){const c=jj*N+ii;if(r<reach[c])reach[c]=r;}
   }
   const row=new Float32Array(N);yield;
   for(let pass=0;pass<2;pass++){
    for(let j=0;j<N;j++){for(let i=0;i<N;i++)row[i]=(reach[j*N+Math.max(0,i-1)]+2*reach[j*N+i]+reach[j*N+Math.min(N-1,i+1)])/4;reach.set(row,j*N);}
    for(let i=0;i<N;i++){for(let j=0;j<N;j++)row[j]=(reach[Math.max(0,j-1)*N+i]+2*reach[j*N+i]+reach[Math.min(N-1,j+1)*N+i])/4;for(let j=0;j<N;j++)reach[j*N+i]=row[j];}
   }
  }
  yield;let most=0;for(let k=0;k<N*N;k++){const r=Math.max(.02,reach[k]),d=Math.min(D*H[k],.70*reach[k]);T[k*CH]=d;T[k*CH+1]=r;T[k*CH+2]=Math.max(0,H[k]);if(d>most)most=d;}
  for(let j=1;j<N-1;j++)for(let i=1;i<N-1;i++){const k=j*N+i,d=T[k*CH],bu=(T[(k-1)*CH]+T[(k+1)*CH]-2*d)*this.ku**2,bv=(T[(k-N)*CH]+T[(k+N)*CH]-2*d)*this.kv**2;T[k*CH+3]=clamp((Math.abs(bu)+Math.abs(bv)-13)/26,0,1);}
  this.most=most;
  // Panels that run along the blow: the wings' folds and the lids' tents (nose and tail only).
  const lengthwise=Math.abs(n[0])>.45&&!flat?smooth(.45,.85,Math.abs(n[0])):0;
  this.buckle=lengthwise*Math.min(.045,.30*D);this.pleat=.105+rand()*.04;this.phase=rand();this.lid=null;
  for(const lid of body.lids)if(lengthwise&&Math.sign(-n[0])===lid.end&&D>.05){const L=Math.abs(lid.x1-lid.x0),tent=lid.rise*Math.sqrt(2*Math.min(D,.2)*L*lid.peak*(1-lid.peak))*lengthwise;this.lid={...lid,tent:tent*(kind==='post'?.8:1)*(.85+rand()*.3),lean:(rand()-.5)*.3,peak:lid.peak+(rand()-.5)*.1};}
  // The box of the car it can touch.
  const lo=this.lo=[Infinity,Infinity,Infinity],hi=this.hi=[-Infinity,-Infinity,-Infinity],q0=-.12,q1=far*(this.buckle?1.5:1)+.02;
  for(const a of [-Wu,Wu])for(const b of [-Wv,Wv])for(const q of [q0,q1])for(let k=0;k<3;k++){const x=point[k]+a*u[k]+b*v[k]+q*n[k];if(x<lo[k])lo[k]=x;if(x>hi[k])hi[k]=x;}
  if(this.lid){lo[0]=Math.min(lo[0],lid0(this.lid));hi[0]=Math.max(hi[0],lid1(this.lid));lo[1]=Math.min(lo[1],this.lid.y0);hi[1]=Math.max(hi[1],this.lid.y1+.3);lo[2]=Math.min(lo[2],-this.lid.half);hi[2]=Math.max(hi[2],this.lid.half);}
  // Along the slide the paint is scraped.
  this.rub=clamp(.22+slide/11+speed*.014,0,1);
  [this.px,this.py,this.pz]=point;[this.nx,this.ny,this.nz]=n;[this.ux,this.uy,this.uz]=u;[this.vx,this.vy,this.vz]=v;this.belt=body.belt;this.axis=body.axis;[this.r0,this.r1,this.rz]=body.roof;
  this.x=this.y=this.z=this.in=this.touch=this.fold=0;
 }
 // Where the point ends up: this.x, y, z; this.in how far the squeeze moved it, this.touch how much it met the wall,
 // this.fold how sharply the metal is folded there. (Run some tens of thousands of times a dent: numbers of its own only.)
 move(x,y,z){
  const nx=this.nx,ny=this.ny,nz=this.nz,rx=x-this.px,ry=y-this.py,rz=z-this.pz,q=rx*nx+ry*ny+rz*nz,far=this.far;
  let X=x,Y=y,Z=z,into=0,touch=0,fold=0;
  if(q>-.35&&q<far*1.5){
   const fi=(rx*this.ux+rz*this.uz+ry*this.uy+this.Wu)*this.ku,fj=(rx*this.vx+ry*this.vy+rz*this.vz+this.Wv)*this.kv;
   if(fi>0&&fj>0&&fi<N-1&&fj<N-1){
    const T=this.T,i=fi|0,j=fj|0,f=fi-i,g=fj-j,k=(j*N+i)*CH,k2=k+N*CH,w0=(1-f)*(1-g),w1=f*(1-g),w2=(1-f)*g,w3=f*g,h=T[k+2]*w0+T[k+CH+2]*w1+T[k2+2]*w2+T[k2+CH+2]*w3;
    if(h>0||T[k]!==0){
     let d=T[k]*w0+T[k+CH]*w1+T[k2]*w2+T[k2+CH]*w3;const r=T[k+1]*w0+T[k+CH+1]*w1+T[k2+1]*w2+T[k2+CH+1]*w3,t=q<=0?0:q/r,belt=this.belt;
     // Above the belt the pillars and the cage hold; a mirror out there does not.
     if(this.flat){if(y>1){const k=Math.max((x-this.r1)/.24+1,(this.r0-x)/.24+1,((z<0?-z:z)-this.rz)/.18+1);d*=k<=0?.62:k>=1?.21:.62*(1-.66*k*k);}}
     else if(y>belt)d*=1-.92*smooth(belt,belt+.12,y)*(1-smooth(.80,.86,z<0?-z:z));
     if(t<1){const A=(1-t)*(1-.28*t);d*=A;X+=nx*d;Y+=ny*d;Z+=nz*d;into=d;touch=h*A*A;fold=(T[k+3]*w0+T[k+CH+3]*w1+T[k2+3]*w2+T[k2+CH+3]*w3)*A;}
     if(q>0&&this.buckle>0&&h>0&&y<belt+.1){
      const w=q/(far*1.5);let ey=(y-this.axis)*1.3,ez=z;const l=Math.sqrt(ey*ey+ez*ez)||1;ey/=l;ez/=l;
      const s=q/this.pleat+this.phase+.5*Math.sin(y*7+this.phase*9)+.3*Math.sin(z*5),o=1-Math.abs(2*(s-Math.floor(s))-1),m=this.buckle*4*w*(1-w)*Math.sqrt(h)*o*(1-smooth(belt-.14,belt-.05,y)*(1-smooth(.70,.80,z<0?-z:z)))*(1-smooth(belt-.02,belt+.1,y));
      Y+=ey*m;Z+=ez*m;if(m>.012)fold=Math.max(fold,(m-.012)*18*Math.abs(2*o-1));
     }
    }
   }
  }
  const lid=this.lid;
  if(lid!==null&&y>lid.y0){
   const s=(x-lid.x0)/(lid.x1-lid.x0),c=(z<0?-z:z)/lid.half;
   if(s>0&&s<1&&c<1){
    // Two straight halves with a fold between them that wanders a little across the car.
    const peak=lid.peak+lid.lean*(z/lid.half)*.4+.05*Math.sin(z*9+this.phase*6),k=s<peak?s/peak:(1-s)/(1-peak),c2=c*c;
    const up=lid.tent*k*(1-.12*k)*(1-c2*c2)*(1-.25*Math.abs(Math.sin(z*4.2+this.phase*5)))*smooth(lid.y0,lid.y1,y);Y+=up;if(up>.004&&k>.93)fold=Math.max(fold,smooth(.93,1,k)*.75);
   }
  }
  this.x=X;this.y=Y;this.z=Z;this.in=into;this.touch=touch;this.fold=fold;return X!==x||Y!==y||Z!==z;
 }
}
const lid0=l=>Math.min(l.x0,l.x1),lid1=l=>Math.max(l.x0,l.x1);
// ------------------------------------------------------------------------------------------------------- one mesh, dented
// Scratch shared by every mesh: which vertices were met, the triangles in reach and the hash of the edges split.
let stamp=new Int32Array(1<<16),stampAt=0,met=new Int32Array(1<<16),moves=new Uint8Array(1<<16),S=new Float32Array(9<<16),reached=new Int32Array(1<<16),stack=new Int32Array(1<<12);
const DEEP=11,HASH=1<<16,hashA=new Int32Array(HASH),hashB=new Int32Array(HASH),hashV=new Int32Array(HASH);
const grown=(a,n)=>{if(a.length>=n)return a;const out=new a.constructor(Math.max(n,a.length*2));out.set(a);return out;};
const reserve=n=>{if(stamp.length>=n)return;stamp=grown(stamp,n);met=grown(met,n);moves=grown(moves,n);S=grown(S,stamp.length*9);};
// The first n numbers of one array into another, a slice at a time (a joined car's paint: a quarter of a million of them,
// in memory fresh from the system).
function* pour(to,from,n){for(let i=0;i<n;i+=1<<16){if(i)yield;to.set(from.subarray(i,Math.min(n,i+(1<<16))),i);}}
const floats=a=>a&&!a.isInterleavedBufferAttribute&&a.array instanceof Float32Array;
// Kept triangles of a lens past this much of a blow are gone: the glass is broken out of the lamp.
export const BROKEN=.05;
export class DentPart{
 // matrix: from the mesh's frame to the car's with every hinge shut; tol: how far a triangle's side may cut
 // across the bent metal before it is split in two (m), down to sides of `edge`; rough: behind the skin, it keeps the light it had; hard: per vertex, what never moves (the joined car's meshes mix both); lift: how far a sticker stays off the skin.
 constructor(mesh,matrix,{tol=.0017,edge=.028,hard=null,lens=0,lift=0,rough=false}={}){
  this.mesh=mesh;this.intact=mesh.geometry.userData.intact??mesh.geometry;this.matrix=matrix.clone();this.inverse=matrix.clone().invert();
  this.plain=isIdentity(matrix);Object.assign(this,{tol,edge,hard,lens,lift,rough,applied:0,geometry:null,dirty:false,from:Infinity,to:-1,tFrom:Infinity,tTo:-1,sent:0,sentT:0,vertices:this.intact.attributes.position.count,triangles:(this.intact.index?.count??this.intact.attributes.position.count)/3|0});
  this.lo=this.hi=null;
 }
 // The copy this mesh wears once dented, with room to grow, in slices.
 *copying(moreV,moreT){
  const src=this.geometry??this.intact,n=this.vertices,room=n+moreV+Math.max(900,moreV),g=new THREE.BufferGeometry();
  for(const [name,a] of Object.entries(src.attributes)){
   if(name==='tangent')continue;yield;
   const size=a.itemSize,Type=name==='position'||name==='normal'?Float32Array:a.array.constructor,out=new Type(room*size);
   if(a.isInterleavedBufferAttribute||Type!==a.array.constructor)for(let i=0;i<n;i++){if(!(i&4095))yield;for(let k=0;k<size;k++)out[i*size+k]=a.getComponent(i,k);}else yield* pour(out,a.array,n*size);
   const b=new THREE.BufferAttribute(out,size,Type===Float32Array?false:a.normalized);b.setUsage(THREE.DynamicDrawUsage);g.setAttribute(name,b);
  }
  if(!g.attributes.carHurt){const b=new THREE.BufferAttribute(new Uint8Array(room*4),4,true);b.setUsage(THREE.DynamicDrawUsage);g.setAttribute('carHurt',b);}
  yield;const t=this.triangles,Index=room>65535?Uint32Array:Uint16Array,ids=new Index((t+moreT+Math.max(1200,moreT))*3),from=src.index?.array;
  if(from)yield* pour(ids,from,t*3);else for(let i=0;i<t*3;i++)ids[i]=i;
  g.setIndex(new THREE.BufferAttribute(ids,1));g.index.setUsage(THREE.DynamicDrawUsage);
  for(const r of this.intact.groups)g.addGroup(r.start,r.count,r.materialIndex);
  g.boundingSphere=(this.intact.boundingSphere??(this.intact.computeBoundingSphere(),this.intact.boundingSphere)).clone();g.boundingSphere.radius+=.2;g.boundingBox=null;
  g.userData={...this.intact.userData,intact:this.intact};g.name=this.intact.name;
  if(this.geometry)this.retired=[...(this.retired??[]),this.geometry];this.geometry=g;this.changed=true;
  if(this.hard&&this.hard.length<room){const h=new Uint8Array(room);h.set(this.hard);this.hard=h;}
 }
 // One dent, worked into the copy (shown by commit); true when it reached this mesh. At one go here; in slices by work,
 // which stops wherever the time given it is up (more).
 apply(field){const job=this.work(field,()=>true);let step;do step=job.next();while(!step.done);return step.value;}
 *work(field,more){
  this.applied++;if(!this.lo){const g=this.intact;if(!g.boundingBox)g.computeBoundingBox();this.lo=g.boundingBox.min.toArray();this.hi=g.boundingBox.max.toArray();if(!more())yield;}
  const e=this.matrix.elements,m=this.inverse.elements,{plain}=this;
  // The dent's box in this mesh's own frame.
  let lx=Infinity,ly=Infinity,lz=Infinity,hx=-Infinity,hy=-Infinity,hz=-Infinity;
  if(plain){[lx,ly,lz]=field.lo;[hx,hy,hz]=field.hi;}
  else for(let c=0;c<8;c++){const x=c&1?field.hi[0]:field.lo[0],y=c&2?field.hi[1]:field.lo[1],z=c&4?field.hi[2]:field.lo[2],X=m[0]*x+m[4]*y+m[8]*z+m[12],Y=m[1]*x+m[5]*y+m[9]*z+m[13],Z=m[2]*x+m[6]*y+m[10]*z+m[14];if(X<lx)lx=X;if(X>hx)hx=X;if(Y<ly)ly=Y;if(Y>hy)hy=Y;if(Z<lz)lz=Z;if(Z>hz)hz=Z;}
  if(lx>this.hi[0]+.1||hx<this.lo[0]-.1||ly>this.hi[1]+.1||hy<this.lo[1]-.1||lz>this.hi[2]+.1||hz<this.lo[2]-.1)return false;
  let g=this.geometry??this.intact;if(!floats(g.attributes.position)||!g.index){for(const _ of this.copying(0,0))if(!more())yield;g=this.geometry;}
  let P=g.attributes.position.array,I=g.index.array,hard=this.hard;const tris=this.triangles;let count=0;reached=grown(reached,tris);
  // The triangles in it.
  for(let t=0,k=0;t<tris;t++,k+=3){
   if(!(t&8191)&&!more())yield;
   const a=I[k]*3,b=I[k+1]*3,c=I[k+2]*3,ax=P[a],bx=P[b],cx=P[c];if(ax<lx&&bx<lx&&cx<lx||ax>hx&&bx>hx&&cx>hx)continue;
   const az=P[a+2],bz=P[b+2],cz=P[c+2];if(az<lz&&bz<lz&&cz<lz||az>hz&&bz>hz&&cz>hz)continue;
   const ay=P[a+1],by=P[b+1],cy=P[c+1];if(ay<ly&&by<ly&&cy<ly||ay>hy&&by>hy&&cy>hy)continue;
   if(hard!==null&&hard[I[k]])continue;reached[count++]=t;
  }
  if(!count)return false;
  // Each of their corners through the field, once: S holds where it was and where it goes (car's frame) and how it was hit.
  if(++stampAt>2e9){stamp.fill(0);stampAt=1;}reserve(this.vertices);let n=0;
  const put=(v,x,y,z)=>{const s=v*9,moved=field.move(x,y,z);stamp[v]=stampAt;met[n++]=v;S[s]=x;S[s+1]=y;S[s+2]=z;S[s+3]=field.x;S[s+4]=field.y;S[s+5]=field.z;S[s+6]=field.in;S[s+7]=field.touch;S[s+8]=field.fold;moves[v]=moved?1:0;return moved;};
  const visit=v=>{if(stamp[v]===stampAt)return;const k=v*3,x=P[k],y=P[k+1],z=P[k+2];if(plain)put(v,x,y,z);else put(v,e[0]*x+e[4]*y+e[8]*z+e[12],e[1]*x+e[5]*y+e[9]*z+e[13],e[2]*x+e[6]*y+e[10]*z+e[14]);};
  // (The deeper the dent the larger its facets: it may be drawn with larger triangles.)
  const {edge}=this,tol=this.tol*(1+Math.max(0,field.most-.10)*4),tol2=tol*tol,edge2=edge*edge;
  // Whether the straight side between two corners would cut across the bent metal by more than `tol`: by its ends' places
  // alone, so the next panel, which shares it, decides the same.
  const bends=(i,j)=>{
   const a=i*9,b=j*9,dx=S[b]-S[a],dy=S[b+1]-S[a+1],dz=S[b+2]-S[a+2],L=dx*dx+dy*dy+dz*dz;if(L<=edge2||L<.012&&!moves[i]&&!moves[j])return false;
   for(let k=L>.03?.25:.5;k<1;k+=.25){const o=1-k;field.move(S[a]*o+S[b]*k,S[a+1]*o+S[b+1]*k,S[a+2]*o+S[b+2]*k);const x=field.x-S[a+3]*o-S[b+3]*k,y=field.y-S[a+4]*o-S[b+4]*k,z=field.z-S[a+5]*o-S[b+5]*k;if(x*x+y*y+z*z>tol2)return true;if(L<=.03)break;}return false;};
  let kept=0;
  for(let i=0;i<count;i++){if(!(i&255)&&!more())yield;const t=reached[i],k=t*3,a=I[k],b=I[k+1],c=I[k+2];visit(a);visit(b);visit(c);if(moves[a]||moves[b]||moves[c]||bends(a,b)||bends(b,c)||bends(c,a))reached[kept++]=t;}
  if(!(count=kept))return false;
  if(!this.geometry)for(const _ of this.copying(Math.max(700,count>>2),Math.max(1200,count>>1)))if(!more())yield;
  const grouped=this.intact.groups.length>0;let room,roomT,extra;
  const look=()=>{g=this.geometry;P=g.attributes.position.array;I=g.index.array;room=g.attributes.position.count;roomT=I.length/3;hard=this.hard;reserve(room);extra=Object.entries(g.attributes).filter(([k])=>k!=='position').map(([name,a])=>[name,a.array,a.itemSize]);};look();
  let nv=this.vertices,nt=this.triangles;const firstV=nv,firstT=nt;hashA.fill(-1);let used=0;
  // The vertex in the middle of a side that bends, or -1.
  const middle=(i,j,last)=>{
   const p=i*9,q=j*9,dx=S[q]-S[p],dy=S[q+1]-S[p+1],dz=S[q+2]-S[p+2];if(dx*dx+dy*dy+dz*dz<=edge2)return -1;
   const a=i<j?i:j,b=i<j?j:i;let h=(Math.imul(a,73856093)^Math.imul(b,19349663))>>>0&HASH-1;while(hashA[h]>=0){if(hashA[h]===a&&hashB[h]===b)return hashV[h];h=h+1&HASH-1;}
   if(last)return -1;let v=-1;
   if(bends(a,b)){
    v=nv++;const A=a*3,B=b*3,V=v*3;P[V]=(P[A]+P[B])/2;P[V+1]=(P[A+1]+P[B+1])/2;P[V+2]=(P[A+2]+P[B+2])/2;
    for(const [name,s,size] of extra){
     if(name==='normal'){let x=s[A]+s[B],y=s[A+1]+s[B+1],z=s[A+2]+s[B+2];const l=Math.sqrt(x*x+y*y+z*z)||1;s[V]=x/l;s[V+1]=y/l;s[V+2]=z/l;}
     else if(name==='skinIndex')for(let k=0;k<size;k++)s[v*size+k]=s[a*size+k];
     else for(let k=0;k<size;k++)s[v*size+k]=(s[a*size+k]+s[b*size+k])/2;
    }
    put(v,(S[a*9]+S[b*9])/2,(S[a*9+1]+S[b*9+1])/2,(S[a*9+2]+S[b*9+2])/2);
   }
   if(used<HASH*.85){hashA[h]=a;hashB[h]=b;hashV[h]=v;used++;}return v;};
  let turn=0;if(!grouped)for(let q=0;q<count;q++){
   let slot=reached[q],depth=0;stack[depth++]=I[slot*3];stack[depth++]=I[slot*3+1];stack[depth++]=I[slot*3+2];stack[depth++]=0;
   while(depth){
    if(!(++turn&127)&&!more())yield;
    // (room for what this one may add, three corners and a triangle: a larger copy, in slices like the first)
    if(nv+3>room||nt>=roomT){this.vertices=nv;this.triangles=nt;for(const _ of this.copying(Math.max(1500,nv>>4),Math.max(2500,nt>>4)))if(!more())yield;look();}
    // (a sliver whose one long side just does not bend while the lines beside it do would be halved for ever: DEEP)
    const by=stack[--depth],c=stack[--depth],b=stack[--depth],a=stack[--depth],end=by>=DEEP,x=middle(a,b,end),y=middle(b,c,end),z=middle(c,a,end);if(depth+16>stack.length)stack=grown(stack,stack.length*2);
    if(x<0&&y<0&&z<0){if(slot<0)slot=nt++;I[slot*3]=a;I[slot*3+1]=b;I[slot*3+2]=c;slot=-1;continue;}
    const push=(i,j,k)=>{stack[depth++]=i;stack[depth++]=j;stack[depth++]=k;stack[depth++]=by+1;};
    if(x>=0&&y>=0&&z>=0){push(a,x,z);push(x,b,y);push(z,y,c);push(x,y,z);}
    else if(x>=0&&y>=0){push(x,b,y);push(a,x,y);push(a,y,c);}
    else if(y>=0&&z>=0){push(z,y,c);push(a,b,y);push(a,y,z);}
    else if(z>=0&&x>=0){push(a,x,z);push(x,b,c);push(x,c,z);}
    else if(x>=0){push(a,x,c);push(x,b,c);}
    else if(y>=0){push(a,b,y);push(a,y,c);}
    else{push(a,b,z);push(z,b,c);}
   }
  }
  this.vertices=nv;this.triangles=nt;
  // Every corner where it goes, with the bent metal's own normal and what the paint there has been through.
  const Q=this.rough?null:g.attributes.normal?.array,W=g.attributes.carHurt.array,{lift}=this,E=.011,bx0=field.nx,by0=field.ny,bz0=field.nz,shown=smooth(.02,.1,field.most)*255,rubbed=field.rub*255;let vlo=firstV,vhi=-1,moved=0;
  for(let i=0;i<n;i++){
   if(!(i&255)&&!more())yield;
   const v=met[i];if(!moves[v])continue;const k=v*3,s=v*9,x=S[s],y=S[s+1],z=S[s+2];let X=S[s+3],Y=S[s+4],Z=S[s+5];const inward=S[s+6],touch=S[s+7],fold=S[s+8];moved++;if(v<firstV){if(v<vlo)vlo=v;if(v>vhi)vhi=v;}
   if(Q){
    const qx=Q[k],qy=Q[k+1],qz=Q[k+2];let nx=qx,ny=qy,nz=qz;if(!plain){nx=m[0]*qx+m[1]*qy+m[2]*qz;ny=m[4]*qx+m[5]*qy+m[6]*qz;nz=m[8]*qx+m[9]*qy+m[10]*qz;const l=1/(Math.sqrt(nx*nx+ny*ny+nz*nz)||1);nx*=l;ny*=l;nz*=l;}
    // Two directions along the surface, carried through the field: their cross product is the normal, so a crease of the
    // car's own and the seam between two panels stay as they were.
    let tx,ty,tz;if(ny<.8&&ny>-.8){const l=1/Math.sqrt(nx*nx+nz*nz);tx=nz*l;ty=0;tz=-nx*l;}else{const l=1/Math.sqrt(ny*ny+nz*nz);tx=0;ty=-nz*l;tz=ny*l;}
    const sx=ny*tz-nz*ty,sy=nz*tx-nx*tz,sz=nx*ty-ny*tx;
    field.move(x+tx*E,y+ty*E,z+tz*E);const ax=field.x-X,ay=field.y-Y,az=field.z-Z;field.move(x+sx*E,y+sy*E,z+sz*E);const bx=field.x-X,by=field.y-Y,bz=field.z-Z;
    let cx=ay*bz-az*by,cy=az*bx-ax*bz,cz=ax*by-ay*bx;const l=Math.sqrt(cx*cx+cy*cy+cz*cz);
    if(l>1e-9){cx/=l;cy/=l;cz/=l;if(lift){const w=lift*Math.min(1,fold+Math.sqrt((X-x)*(X-x)+(Y-y)*(Y-y)+(Z-z)*(Z-z))*14);X+=cx*w;Y+=cy*w;Z+=cz*w;}
     if(plain){Q[k]=cx;Q[k+1]=cy;Q[k+2]=cz;}else{const ox=e[0]*cx+e[1]*cy+e[2]*cz,oy=e[4]*cx+e[5]*cy+e[6]*cz,oz=e[8]*cx+e[9]*cy+e[10]*cz,ol=1/(Math.sqrt(ox*ox+oy*oy+oz*oz)||1);Q[k]=ox*ol;Q[k+1]=oy*ol;Q[k+2]=oz*ol;}}
    // What met the wall is scraped, what folded sharply shows metal: only a face turned to the blow.
    const face=clamp(-(nx*bx0+ny*by0+nz*bz0)*2,0,1),h=v*4,rub=smooth(.42,.9,touch)*rubbed*face,bare=(fold<1?fold:1)*shown,crush=clamp(inward*9+fold*.4,0,1)*255;
    if(rub>W[h])W[h]=rub;if(bare>W[h+1])W[h+1]=bare;if(crush>W[h+2])W[h+2]=crush;
   }
   if(plain){P[k]=X;P[k+1]=Y;P[k+2]=Z;}else{P[k]=m[0]*X+m[4]*Y+m[8]*Z+m[12];P[k+1]=m[1]*X+m[5]*Y+m[9]*Z+m[13];P[k+2]=m[2]*X+m[6]*Y+m[10]*Z+m[14];}
  }
  let last=-1,first=firstT;for(let i=0;i<count;i++){const t=reached[i];if(t<first)first=t;if(t>last)last=t;}
  if(this.lens)this.shatter(field,count,firstT);
  if(!moved)return false;
  this.dirty=true;this.from=Math.min(this.from,vlo);this.to=Math.max(this.to,vhi);this.tFrom=Math.min(this.tFrom,first);this.tTo=Math.max(this.tTo,last);
  return true;
 }
 // A lamp's glass where the blow went deep: gone, a few shards left standing at its rim; its light (lens 2), out.
 shatter(field,count,from){
  const I=this.geometry.index.array,P=this.geometry.attributes.position.array,W=this.geometry.attributes.carHurt.array;
  const look=t=>{const k=t*3,a=I[k],b=I[k+1],c=I[k+2];if(Math.min(W[a*4+2],W[b*4+2],W[c*4+2])<BROKEN*9*255)return;const s=Math.sin((P[a*3]+P[b*3]+P[c*3])*61+(P[a*3+1]+P[b*3+1])*47+(P[a*3+2]+P[c*3+2])*83+field.seed)*43758.5;if(this.lens===2||s-Math.floor(s)<.86)I[k+1]=I[k+2]=I[k];};
  for(let i=0;i<count;i++)look(reached[i]);for(let t=from;t<this.triangles;t++)look(t);
 }
 // The work done so far, on the mesh: only what changed goes up to the video card.
 commit(){
  if(!this.dirty)return;const g=this.geometry;this.dirty=false;
  if(this.changed){this.changed=false;this.mesh.geometry=g;for(const old of this.retired??[])old.dispose();this.retired=null;}
  else{
   for(const [name,a] of Object.entries(g.attributes)){
    if(this.to>=this.from&&(name==='position'||name==='normal'||name==='carHurt')){a.addUpdateRange(this.from*a.itemSize,(this.to-this.from+1)*a.itemSize);a.needsUpdate=true;}
    if(this.vertices>this.sent){a.addUpdateRange(this.sent*a.itemSize,(this.vertices-this.sent)*a.itemSize);a.needsUpdate=true;}
   }
   if(this.tTo>=this.tFrom)g.index.addUpdateRange(this.tFrom*3,(this.tTo-this.tFrom+1)*3);if(this.triangles>this.sentT)g.index.addUpdateRange(this.sentT*3,(this.triangles-this.sentT)*3);g.index.needsUpdate=true;
  }
  this.sent=this.vertices;this.sentT=this.triangles;this.from=this.tFrom=Infinity;this.to=this.tTo=-1;g.setDrawRange(0,this.triangles*3);
 }
 // As it came: the first geometry back on the mesh, the copy let go.
 restore(){
  if(this.geometry){if(this.mesh.geometry===this.geometry||this.mesh.geometry.userData.intact===this.intact)this.mesh.geometry=this.intact;this.geometry.dispose();for(const old of this.retired??[])old.dispose();}
  this.geometry=this.retired=null;this.applied=0;this.dirty=this.changed=false;this.from=this.tFrom=Infinity;this.to=this.tTo=-1;this.sent=this.sentT=0;this.vertices=this.intact.attributes.position.count;this.triangles=(this.intact.index?.count??this.vertices)/3|0;
 }
}
// The glare of the lit headlamps (headlights.js: a quad each, turned to the eye in the shader): it goes where its lamp went,
// and is out with it.
class GlarePart{
 constructor(mesh,matrix){Object.assign(this,{mesh,intact:mesh.geometry.userData.intact??mesh.geometry,matrix:matrix.clone(),inverse:matrix.clone().invert(),applied:0,geometry:null,dirty:false,lens:2,triangles:0});this.at=new THREE.Vector3();}
 apply(field){this.work(field).next();}
 *work(field){
  this.applied++;const {at}=this,p=(this.geometry??this.intact).attributes.lampCentre;
  for(let i=0;i<p.count;i++){
   at.fromBufferAttribute((this.geometry??this.intact).attributes.lampCentre,i).applyMatrix4(this.matrix);if(!field.move(at.x,at.y,at.z))continue;
   if(!this.geometry){this.geometry=this.intact.clone();this.geometry.userData={...this.intact.userData,intact:this.intact};}
   const {lampCentre,corner}=this.geometry.attributes;at.set(field.x,field.y,field.z).applyMatrix4(this.inverse);lampCentre.setXYZ(i,at.x,at.y,at.z);if(field.in>BROKEN)corner.setXY(i,0,0);this.dirty=true;
  }
 }
 commit(){if(!this.dirty)return;this.dirty=false;this.mesh.geometry=this.geometry;for(const k of ['lampCentre','corner'])this.geometry.attributes[k].needsUpdate=true;}
 restore(){if(this.geometry){this.mesh.geometry=this.intact;this.geometry.dispose();}this.geometry=null;this.applied=0;this.dirty=false;}
}
const isIdentity=m=>m.elements.every((v,i)=>Math.abs(v-(i%5===0?1:0))<1e-7);
// A clone of a dented car (the ghost's, a rival's, the car screen's) starts from the metal as it was.
export function straightened(root){root.traverse(o=>{if(o.isMesh&&o.geometry?.userData.intact)o.geometry=o.geometry.userData.intact;});return root;}
// ------------------------------------------------------------------------------------------------------ one drawing of a car
// `root`'s meshes as parts to dent, in the frame of `frame` (an ancestor of root, or root itself), hinges as when shut.
const local=new THREE.Matrix4(),chain=new THREE.Matrix4(),restQ=new THREE.Quaternion();
export function frameMatrix(o,frame,out=new THREE.Matrix4()){
 out.identity();
 for(let x=o;x&&x!==frame;x=x.parent){const r=x.userData?.repouso;if(Array.isArray(r)&&r.length===4)local.compose(x.position,restQ.fromArray(r),x.scale);else local.compose(x.position,x.quaternion,x.scale);out.premultiply(local);}
 return out;
}
export function dentParts(root,frame=root,{coarse=1,skip=null}={}){
 const parts=[];
 (function walk(o){
  if(skip?.(o))return;
  if(o.isMesh&&!o.isInstancedMesh&&o.geometry?.attributes.position&&!o.morphTargetInfluences){
   const name=(Array.isArray(o.material)?o.material[0]:o.material)?.name??'';
   if(o.geometry.attributes.lampCentre)parts.push(new GlarePart(o,frameMatrix(o,frame,chain)));
   else if(!hardMesh(o))parts.push(new DentPart(o,frameMatrix(o,frame,chain),partOptions(name,coarse)));
  }
  for(const c of o.children)walk(c);
 })(root);return parts;
}
// The skin and what is glued to it bend finely; what is behind it, coarsely.
const FINE=/^(Pintura_(?!.*interna)|Paralama_|Faixa_|Branco|Adesivo_|Decal_|Logo_|Jesus_|Numero_|Stickers_|OldStock_|Marca_|Raio_|Invent_|Pilotos_|Lente_|Seta_|Lanterna_|Refletor_|Aros_|Placa_|Cromado|Policarbonato|Rival_)/,GLUED=/^(Adesivo_|Decal_|Logo_|Jesus_|Numero_|Stickers_|OldStock_|Marca_|Raio_|Invent_|Pilotos_|Faixa_|Branco)/;
// (a lamp's glass wants its paint's book, carHurt, whatever it is: shatter)
export const partOptions=(name,coarse=1)=>({...(FINE.test(name)||LIT.test(name)||LENS.test(name)?{tol:.0024*coarse,edge:.032*coarse}:{tol:.010*coarse,edge:.09*coarse,rough:true}),lens:LIT.test(name)?2:LENS.test(name)?1:0,lift:GLUED.test(name)?Math.min(.011,.006*coarse):0});
export class DentView{
 constructor(parts){this.parts=parts;this.done=0;this.fields=[];this.job=null;this.more=null;this.still=()=>this.more();}
 // Works towards the car's whole list while `more()` gives time; shows it all at once when it is through. True when up to
 // date. (One job at a time, whoever's: the scratch arrays are its own until it ends.)
 // Only the piece in hand, to its end: true when the scratch is free for another drawing.
 finish(more){this.more=more;while(this.job){if(this.job.next().done)this.job=null;else return false;}return true;}
 step(fields,more=()=>true){
  if(this.fields!==fields||fields.length<this.done){this.restore();this.fields=fields;}
  if(this.done===fields.length&&!this.job)return true;this.more=more;
  for(;;){
   if(this.job){if(this.job.next().done)this.job=null;else return false;}
   let next=null;for(const p of this.parts)if(p.applied<fields.length){next=p;break;}
   if(!next)break;this.job=next.work(fields[next.applied],this.still);
  }
  for(const p of this.parts)p.commit();this.done=fields.length;return true;
 }
 restore(){this.job=null;for(const p of this.parts)p.restore();this.done=0;}
}
// ----------------------------------------------------------------------------------------------------------- one car's dents
export class Bodywork{
 constructor({body=BODIES.opala,hard=null,skin=null,seed=1,limit=26}={}){Object.assign(this,{body,hard,base:skin,seed,limit});this.skin=skin?skin.slice():null;this.fields=[];this.count=0;this.settled=this.pressed=0;this.last=null;}
 // blow: {point, normal (into the car), speed, slide, kind} in the car's frame; now in seconds. The dent it leaves, or null.
 add({point,normal,speed,slide=0,kind='wall'},now=0){
  if(!(speed>=DENT.scuff)||normal[1]>.72)return null;
  let depth=dentDepth(speed);const last=this.last;
  // One blow lasts several steps of the simulation, and a car against a wall touches it again right after.
  if(last&&now-last.now<DENT.seconds&&Math.hypot(point[0]-last.at[0],point[1]-last.at[1],point[2]-last.at[2])<DENT.near){if(speed<last.speed*1.2)return null;depth-=dentDepth(last.speed);}
  if(depth<.006&&this.fields.length>=this.limit*.6||depth<.05&&this.fields.length>=this.limit||this.fields.length>=this.limit*1.5)return null;
  this.settle();const at=this.meet(point,normal,kind,depth);
  depth=Math.max(.005,depth*(1-clamp(at.crushed/DENT.cap,0,1)));
  // A wall that meets the whole side of the car at once spreads the same blow over it: wider, shallower.
  if(at.patch>.5)depth*=Math.pow(.5/Math.min(.82,at.patch),.2);
  const field=new DentField({point:at.point,normal,depth,kind,patch:at.patch,seed:(this.seed*7919+ ++this.count*104729)|0,speed,slide},this.body,this.hard);
  this.fields.push(field);this.last={now,at:[...point],speed};return field;
 }
 // The dents noted since are worked out and pressed into the outline: before the next blow lands on it, and before any
 // drawing takes them (pressed: how far into the outline the one in hand has gone, when the time ran out).
 settle(more=null){
  const s=this.skin;
  for(;this.settled<this.fields.length;this.settled++){
   const f=this.fields[this.settled];if(!f.form(more))return false;
   if(s)for(let i=this.pressed;i<s.length;i+=3){if(more&&i%1536===0&&!more()){this.pressed=i;return false;}if(f.move(s[i],s[i+1],s[i+2])){s[i]=f.x;s[i+1]=f.y;s[i+2]=f.z;}}
   this.pressed=0;
  }
  return true;
 }
 // Where on the skin as it is now the blow lands: what stands proudest towards it near the point the simulation gave. A
 // wall is flat: it lands on all that stands within the dent's own depth of that, its middle there (patch: how far to
 // each side), at the height of a rail.
 meet(point,n,kind,depth=0){
  const s=this.skin,b=this.base,out={point:[...point],crushed:0,patch:0};if(!s)return out;
  const wall=kind==='wall'&&Math.abs(n[1])<.5,bias=kind==='post'?1.6:.32;let best=Infinity,at=-1;
  for(let i=0;i<s.length;i+=3){const x=s[i]-point[0],y=s[i+1]-point[1],z=s[i+2]-point[2],q=x*n[0]+y*n[1]+z*n[2],r2=x*x+y*y+z*z-q*q;if(r2>.6||q<-.6||q>.6)continue;const cost=q+bias*r2;if(cost<best){best=cost;at=i;}}
  if(at<0)return out;
  let q=(s[at]-point[0])*n[0]+(s[at+1]-point[1])*n[1]+(s[at+2]-point[2])*n[2];const keep=kind==='post'?1:.5;
  for(let k=0;k<3;k++)out.point[k]=(point[k]+n[k]*q)*keep+s[at+k]*(1-keep);
  if(wall){
   // u: along the wall, level.
   const l=Math.hypot(n[0],n[2])||1,ux=n[2]/l,uz=-n[0]/l,c=out.point,qa=(c[0]-point[0])*n[0]+(c[1]-point[1])*n[1]+(c[2]-point[2])*n[2];let w=0,m=0,m2=0;
   for(let i=0;i<s.length;i+=3){if(s[i+1]<.25||s[i+1]>.92)continue;const x=s[i]-c[0],z=s[i+2]-c[2],d=(s[i]-point[0])*n[0]+(s[i+1]-point[1])*n[1]+(s[i+2]-point[2])*n[2]-qa,k=1-Math.abs(d)/(.05+.7*depth);if(k<=0)continue;const a=x*ux+z*uz;if(a>1.6||a<-1.6)continue;w+=k;m+=k*a;m2+=k*a*a;}
   if(w>0){m/=w;const shift=clamp(m,-1,1);out.point[0]+=ux*shift;out.point[2]+=uz*shift;out.patch=Math.sqrt(Math.max(0,m2/w-m*m))*1.35;}
  }
  let crushed=0,w=0,peak=0;for(let i=0;i<s.length;i+=3){const d=Math.hypot(s[i]-out.point[0],s[i+1]-out.point[1],s[i+2]-out.point[2]);if(d<.2){const k=1-d/.2,moved=Math.hypot(s[i]-b[i],s[i+1]-b[i+1],s[i+2]-b[i+2]);crushed+=k*moved;w+=k;if(moved>peak)peak=moved;}}
  out.crushed=w?(crushed/w+peak)/2:0;return out;
 }
 // Straightened: everything, or what lies within `reach` of a point of the car (a new list either way: every view starts
 // over from it).
 repair(point=null,reach=.9){
  const kept=point?this.fields.filter(f=>Math.hypot(f.point[0]-point[0],f.point[1]-point[1],f.point[2]-point[2])>reach):[];if(kept.length===this.fields.length)return 0;
  const gone=this.fields.length-kept.length;this.fields=kept;this.last=null;this.settled=this.pressed=0;if(this.base)this.skin.set(this.base);this.settle();
  return gone;
 }
 get deepest(){this.settle();return Math.max(0,...this.fields.map(f=>f.most));}
}
// ------------------------------------------------------------------------------------------------------------- every car
// The cars that can dent and what draws each. add() gives a car (its physics body as the key) its list; views() is asked
// for what draws it now, nearest to the eye first: [{key, parts(), hidden}], key an object that changes when the drawing
// does (the paint key loads another model: the dents go on to the new one). hit() from the simulation, update() once a
// frame, before it is drawn, with the milliseconds it may take: what is seen first, `first`'s car (the player's) before the
// others; the drawings that are not on now (hidden) after all of those, in half the time.
export class BodyShop{
 constructor(){this.cars=new Map();this.enabled=true;this.stats={hits:0,dents:0,milliseconds:0,worst:0,spent:0};}
 add(car,{body,hard,skin,seed=1,limit,views}){this.forget(car);const entry={work:new Bodywork({body,hard,skin,seed,limit}),views,drawn:new Map()};this.cars.set(car,entry);return entry.work;}
 of(car){return this.cars.get(car)?.work??null;}
 // A blow in the car's own frame (physics.js noteBlow; car-to-car: carBlow below).
 hit(car,blow,now){if(!this.enabled)return null;const entry=this.cars.get(car);if(!entry)return null;const field=entry.work.add(blow,now);this.stats.hits++;if(field)this.stats.dents++;return field;}
 update(budget=3,first=null){
  const start=performance.now(),more=()=>performance.now()-start<budget,less=()=>performance.now()-start<budget*.5,one=this.cars.get(first);
  let busy=!!this.working?.job&&!this.working.finish(more);
  for(let pass=0;pass<2&&!busy;pass++){
   busy=!!one&&!this.shape(one,pass,pass?less:more);
   if(!busy)for(const entry of this.cars.values())if(entry!==one&&!this.shape(entry,pass,pass?less:more)){busy=true;break;}
  }
  const spent=performance.now()-start;if(spent>.05){this.stats.milliseconds=spent;this.stats.spent+=spent;this.stats.worst=Math.max(this.stats.worst,spent);}this.busy=busy;return !busy;
 }
 // One car's drawings, the seen ones (pass 0) or the others: false when the time ran out before they were done.
 shape(entry,pass,more){
  const {work,drawn}=entry,fields=work.fields;if(!fields.length&&!drawn.size)return true;
  if(work.settled<fields.length&&!work.settle(more))return false;
  const list=entry.views();
  if(!pass){for(const [key,view] of drawn)if(!list.some(v=>v.key===key)){view.restore();drawn.delete(key);}
   if(!fields.length){this.straight(entry);return true;}}
  for(const {key,parts,hidden} of list){
   if(!!hidden!==!!pass)continue;let view=drawn.get(key);if(!view){if(!more())return false;view=new DentView(parts());drawn.set(key,view);}
   if(view.done===fields.length&&view.fields===fields&&!view.job)continue;this.working=view;if(!view.step(fields,more))return false;
  }
  return true;
 }
 // All straight again: one car, or every one (a race begun anew, the damage turned off).
 repair(car,point=null,reach){const entry=this.cars.get(car);if(!entry)return 0;const gone=entry.work.repair(point,reach);if(gone&&!entry.work.fields.length)this.straight(entry);return gone;}
 straight(entry){for(const view of entry.drawn.values())view.restore();entry.drawn.clear();}
 reset(){for(const entry of this.cars.values()){entry.work.repair();entry.work.count=0;this.straight(entry);}}
 forget(car){const entry=this.cars.get(car);if(!entry)return;this.straight(entry);this.cars.delete(car);}
 clear(){for(const car of [...this.cars.keys()])this.forget(car);this.working=null;}
}
// Two cars' blow (race-field.js contacts: point and normal on the ground plane, from a to b, speed) in the frame of one of
// them; sign: 1 for a (the normal points out of it), -1 for b. A bumper meets the other car's flank below its middle.
export function carBlow(hit,car,sign,out={speed:0,slide:0,kind:'car',point:[0,0,0],normal:[0,0,0]}){
 const c=Math.cos(car.heading),s=Math.sin(car.heading),dx=hit.point[0]-car.x,dy=hit.point[1]-car.y,nx=-hit.normal[0]*sign,ny=-hit.normal[1]*sign;
 out.speed=hit.speed*.62;out.slide=hit.slide??0;out.kind='car';out.point[0]=dx*c+dy*s;out.point[1]=.5;out.point[2]=dx*s-dy*c;out.normal[0]=nx*c+ny*s;out.normal[1]=0;out.normal[2]=nx*s-ny*c;return out;
}
