import * as THREE from 'three';
// What flies off in a crash (user, 2026-12-26, with the dents of car-dents.js): torn pieces of the bodywork, the paint of
// the car that lost them on one side and bare steel on the other, strips of trim, broken lamps, crumbs of plastic and
// paint, a few sparks and a puff of dust. How many and how large goes by the blow. They leave the place that was hit with
// the car's own speed, tumble, slide to a stop, lie flat on the road and go after some seconds.
// Two instanced draws in all (large pieces, small ones), one program for both, compiled with the circuit; no draw at all
// while nothing lies about, and no sums for what lies still.
const LARGE=44,SMALL=150,G=9.81,LIFE=[7,11],SETTLED=.12,COOLDOWN=.22;
const SHEETS=4,STRIPS=2,CHIP=0,FLAKE=1,LUMP=2,SPARK=3;
const STEEL=new THREE.Color(.30,.31,.33),TRIM=[new THREE.Color(.018,.018,.02),new THREE.Color(.55,.56,.58)],GLASS=[new THREE.Color(.62,.70,.72),new THREE.Color(.80,.84,.86)],AMBER=new THREE.Color(.75,.22,.01),RED=new THREE.Color(.45,.012,.01),PLASTIC=new THREE.Color(.02,.02,.022),HOT=new THREE.Color(9,4.2,1.1);
const dice=seed=>()=>{seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};
// A sheet torn out of a panel, lying in x-z, a metre across: a ragged outline, two folds across it and a lip bent over.
function sheet(rand,out,shape){
 const nx=4,nz=3,p=[],a=rand()*3.14,b=a+.8+rand(),ca=Math.cos(a),sa=Math.sin(a),cb=Math.cos(b),sb=Math.sin(b),oa=(rand()-.5)*.3,ob=(rand()-.5)*.4,ka=(rand()<.5?-1:1)*(.35+rand()*.45),kb=(rand()<.5?-1:1)*(.3+rand()*.5),lip=.25+rand()*.35;
 for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){
  const edge=i===0||i===nx||j===0||j===nz,x=(i/nx-.5)*(edge?.72+rand()*.5:1)+(rand()-.5)*.10,z=(j/nz-.5)*(edge?.66+rand()*.55:1)*.8+(rand()-.5)*.10;
  p.push(x,Math.abs(x*ca+z*sa-oa)*ka+Math.abs(x*cb+z*sb-ob)*kb+Math.max(0,x-.22)*lip*2.2+(rand()-.5)*.03,z);
 }
 const skip=rand()<.5?0:nx-1;
 for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
  const v=j*(nx+1)+i,w=v+nx+1,corner=(i===0||i===nx-1)&&(j===0||j===nz-1);
  if(corner&&i===skip){facet(out,shape,p,v+(i?0:1),w,w+1);continue;}
  if((i+j)&1){facet(out,shape,p,v,w,v+1);facet(out,shape,p,v+1,w,w+1);}else{facet(out,shape,p,v,w,w+1);facet(out,shape,p,v,w+1,v+1);}
 }
}
// A strip of trim or bumper along x, a metre long and 8 cm wide, an angle in section, bent and twisted where it tore.
function strip(rand,out,shape){
 const n=7,p=[],bend=(rand()-.5)*.5,twist=(rand()-.5)*1.6,kink=.25+rand()*.5;
 for(let i=0;i<=n;i++){const t=i/n,x=t-.5,y=bend*(x*x*2-.2)+Math.max(0,t-kink)*bend*.9,z=Math.max(0,t-kink)*bend*.5,a=twist*t;for(const [h,w] of [[0,-.04],[.012,.035],[-.022,.045]]){p.push(x,y+h*Math.cos(a)+w*Math.sin(a),z+w*Math.cos(a)-h*Math.sin(a));}}
 for(let i=0;i<n;i++)for(const k of [0,1]){const v=i*3+k,w=v+3;facet(out,shape,p,v,v+1,w);facet(out,shape,p,v+1,w+1,w);}
}
function facet(out,shape,p,a,b,c){
 const A=[p[a*3],p[a*3+1],p[a*3+2]],B=[p[b*3],p[b*3+1],p[b*3+2]],C=[p[c*3],p[c*3+1],p[c*3+2]],u=B.map((v,i)=>v-A[i]),w=C.map((v,i)=>v-A[i]),n=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]],l=Math.hypot(...n)||1;
 for(const v of [A,B,C]){out.position.push(...v);out.normal.push(n[0]/l,n[1]/l,n[2]/l);out.shape.push(shape);}
}
const geometryOf=out=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(out.position,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(out.normal,3));g.setAttribute('pieceShape',new THREE.Float32BufferAttribute(out.shape,1));return g;};
function largeGeometry(){const rand=dice(99),out={position:[],normal:[],shape:[]};for(let i=0;i<SHEETS;i++)sheet(rand,out,i);for(let i=0;i<STRIPS;i++)strip(rand,out,SHEETS+i);return geometryOf(out);}
function smallGeometry(){
 const out={position:[],normal:[],shape:[]};
 // A bent sliver of a lamp's glass; a curled flake of paint and filler; the corner of a plastic housing; a spark's streak.
 {const p=[-.5,0,-.18,.42,.05,-.32,.5,.10,.22,-.10,.02,.40,.05,.12,0];facet(out,CHIP,p,0,4,1);facet(out,CHIP,p,1,4,2);facet(out,CHIP,p,2,4,3);facet(out,CHIP,p,3,4,0);}
 {const p=[-.5,.06,-.1,.1,-.05,-.4,.5,.12,.05,-.05,0,.38];facet(out,FLAKE,p,0,3,1);facet(out,FLAKE,p,1,3,2);}
 {const p=[0,0,0,.5,.04,0,.36,.30,.02,0,.42,0,.02,.30,.38,0,.02,.5,.42,0,.36];facet(out,LUMP,p,0,1,2);facet(out,LUMP,p,0,2,3);facet(out,LUMP,p,0,3,4);facet(out,LUMP,p,0,4,5);facet(out,LUMP,p,0,5,6);facet(out,LUMP,p,0,6,1);}
 {const p=[-.5,0,-.5,-.5,0,.5,.5,0,0,-.5,-.5,0,-.5,.5,0];facet(out,SPARK,p,0,1,2);facet(out,SPARK,p,3,4,2);}
 return geometryOf(out);
}
// One material for all of it: the instance's colour on the side that was painted and steel on the other (piece.y), plain
// on both sides for glass and plastic, glowing for a spark (piece.z). piece.x: which of the geometry's shapes this one is.
function material(){
 const m=new THREE.MeshStandardMaterial({name:'Destroco',color:0xffffff,metalness:.25,roughness:.42,side:THREE.DoubleSide});
 m.onBeforeCompile=shader=>{
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute float pieceShape;attribute vec3 piece;varying vec3 vPiece;').replace('#include <begin_vertex>','#include <begin_vertex>\nvPiece=piece;if(abs(pieceShape-piece.x)>.5)transformed=vec3(0.);');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vPiece;')
   .replace('#include <color_fragment>',`#include <color_fragment>\nif(vPiece.z>.5)diffuseColor.rgb=vec3(0.);else if(vPiece.y>.5&&!gl_FrontFacing)diffuseColor.rgb=vec3(${STEEL.r},${STEEL.g},${STEEL.b});`)
   .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nif(vPiece.y>.5){if(!gl_FrontFacing){metalnessFactor=.85;roughnessFactor=.5;}}else{metalnessFactor=0.;roughnessFactor=.16;}')
   .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n#if defined(USE_COLOR)||defined(USE_COLOR_ALPHA)\n if(vPiece.z>.5)totalEmissiveRadiance+=vColor.rgb*vPiece.z;\n#endif');
 };
 m.customProgramCacheKey=()=>'destroco-1';return m;
}
const Q=new THREE.Quaternion(),R=new THREE.Quaternion(),V=new THREE.Vector3(),W=new THREE.Vector3(),M=new THREE.Matrix4(),UP=new THREE.Vector3(0,1,0),rnd=(a,b)=>a+Math.random()*(b-a);
class Pool{
 constructor(name,geometry,material,capacity){
  const mesh=this.mesh=new THREE.InstancedMesh(geometry,material,capacity);mesh.name=name;mesh.frustumCulled=false;mesh.visible=false;mesh.receiveShadow=true;mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(capacity*3).fill(1),3);this.kind=new THREE.InstancedBufferAttribute(new Float32Array(capacity*3),3);geometry.setAttribute('piece',this.kind);
  this.items=Array.from({length:capacity},(_,i)=>({i,life:0,v:new THREE.Vector3(),at:new THREE.Vector3(),q:new THREE.Quaternion(),flat:new THREE.Quaternion(),w:new THREE.Vector3(),size:new THREE.Vector3(),still:false,ground:0,look:0,spark:false,lies:0}));this.cursor=0;this.clear();
 }
 clear(){for(const p of this.items){p.life=0;this.mesh.instanceMatrix.array.fill(0,p.i*16,p.i*16+16);}this.mesh.instanceMatrix.needsUpdate=true;this.mesh.visible=false;this.mesh.count=0;this.high=0;}
 take(shape,color,{painted=false,glow=0}={}){
  const p=this.items[this.cursor++%this.items.length],i=p.i;this.kind.setXYZ(i,shape,painted?1:0,glow);this.kind.needsUpdate=true;this.mesh.instanceColor.setXYZ(i,color.r,color.g,color.b);this.mesh.instanceColor.needsUpdate=true;
  if(i>=this.high){this.high=i+1;this.mesh.count=this.high;}this.mesh.visible=true;p.still=false;p.spark=glow>0;p.look=0;return p;
 }
 active(){let n=0;for(const p of this.items)if(p.life>0)n++;return n;}
}
const BLACK=new THREE.Color(.012,.012,.014);
export class CrashParts{
 constructor(scene){
  this.root=new THREE.Group();this.root.name='Destrocos_batida';scene.add(this.root);const m=material();this.large=new Pool('Destrocos_chapa',largeGeometry(),m,LARGE);this.small=new Pool('Destrocos_miudos',smallGeometry(),m,SMALL);this.root.add(this.large.mesh,this.small.mesh);
  this.total=0;this.clock=0;this.last=[];
  // puff(x, y, z, car, strength): the dust of the blow, out of the tyres' own smoke (main.js).
  this.puff=null;
 }
 // hit: speed (m/s) and the point (map x, y; height z over the ground, .55 when not given) of a blow; normal: from the
 // first car to the other; kind: a wall's, a post's (none: car against car). car: whose speed the pieces keep and whose
 // ground they fall on; paints: the colours of the cars in it (their linear THREE.Color), black when not given.
 burst(hit,car,paints=null){
  if(!(hit.speed>=3))return;const [x,y]=hit.point;
  // One crash is many steps of touching: the same place, again at once, only when it is much harder.
  for(const l of this.last)if(this.clock-l.at<COOLDOWN&&Math.hypot(l.x-x,l.y-y)<4&&hit.speed<l.speed*1.35)return;
  this.last=this.last.filter(l=>this.clock-l.at<COOLDOWN);this.last.push({x,y,at:this.clock,speed:hit.speed});
  const v=hit.speed,ground=car.sample(x,y).z,z=ground+(hit.z??.55),power=1.2+Math.min(9,v*.30),keep=.62,n=hit.normal,back=hit.kind&&n?-1:0,colors=paints?.length?paints:[BLACK],large=Math.min(9,Math.floor((v-3.5)*.42)),trims=v>11?2:v>6.5?1:0,crumbs=Math.min(40,Math.round(5+v*1.7)),sparks=v>5.5&&(hit.kind||v>8)?Math.min(26,Math.round(v*1.2)):0;
  const throwIt=(p,lift,fast)=>{
   // Mostly sideways from the blow and up, off the wall that stopped the car, with the speed the car had.
   const a=Math.random()*6.283,r=power*fast*(.35+Math.random()*.9);p.at.set(x+rnd(-.25,.25),z+rnd(-.2,.22),-(y+rnd(-.25,.25)));p.v.set(Math.cos(a)*r+car.vx*keep*rnd(.6,1.15),lift*(.5+Math.random())*(1+v*.05),-(Math.sin(a)*r+car.vy*keep*rnd(.6,1.15)));if(back){p.v.x+=n[0]*back*r*.8;p.v.z-=n[1]*back*r*.8;}
   p.q.set(rnd(-1,1),rnd(-1,1),rnd(-1,1),rnd(-1,1)).normalize();p.ground=ground;p.lies=0;this.total++;return p;};
  for(let i=0;i<large;i++){
   const color=colors[i%colors.length],p=throwIt(this.large.take(i%2?Math.floor(Math.random()*SHEETS):(this.large.cursor+i)%SHEETS,color,{painted:true}),2.0,.8),s=(i===0&&v>13?rnd(.34,.52):rnd(.07,.13+Math.min(.18,v*.011)));p.size.set(s*rnd(.8,1.3),s*rnd(.7,1.2),s*rnd(.55,1));p.w.set(rnd(-13,13),rnd(-7,7),rnd(-13,13));p.life=rnd(...LIFE);
  }
  for(let i=0;i<trims;i++){const p=throwIt(this.large.take(SHEETS+Math.floor(Math.random()*STRIPS),TRIM[Math.random()<.7?0:1]),1.7,.7),s=rnd(.28,.5+Math.min(.4,v*.02));p.size.set(s,s*.8,rnd(.5,1));p.w.set(rnd(-5,5),rnd(-9,9),rnd(-9,9));p.life=rnd(...LIFE);}
  for(let i=0;i<crumbs;i++){
   const k=Math.random(),lamp=i%9,color=k<.42?GLASS[i&1]:k<.52?(lamp<5?AMBER:RED):k<.78?colors[i%colors.length]:PLASTIC,shape=k<.52?CHIP:k<.78?FLAKE:LUMP,s=shape===LUMP?rnd(.025,.075):shape===CHIP?rnd(.014,.045):rnd(.012,.04),p=throwIt(this.small.take(shape,color,{painted:shape===FLAKE}),2.3,1.15);
   p.size.set(s,s*rnd(.6,1),s*rnd(.7,1.2));p.w.set(rnd(-22,22),rnd(-15,15),rnd(-22,22));p.life=rnd(LIFE[0]*.6,LIFE[1]*.8);
  }
  for(let i=0;i<sparks;i++){const p=throwIt(this.small.take(SPARK,HOT,{glow:rnd(.5,1.4)}),2.2,1.5);p.size.set(1,.007,.007);p.life=rnd(.18,.55);}
  if(this.puff&&v>4)for(let i=0,k=Math.min(7,2+Math.floor(v*.3));i<k;i++)this.puff(x+rnd(-.5,.5),y+rnd(-.5,.5),z-.25,car,Math.min(.85,.25+v*.03));
 }
 update(dt,car){this.clock+=dt;if(this.large.mesh.visible)this.move(this.large,dt,car);if(this.small.mesh.visible)this.move(this.small,dt,car);}
 move(pool,dt,car){
  const array=pool.mesh.instanceMatrix.array;let any=false,wrote=false;
  for(let i=0;i<pool.high;i++){
   const p=pool.items[i];if(p.life<=0)continue;p.life-=dt;if(p.life<=0){array.fill(0,i*16,i*16+16);wrote=true;continue;}any=true;
   if(p.still&&p.life>.5)continue;
   if(dt>0&&!p.still){
    if(p.spark){p.v.y-=G*.7*dt;p.at.addScaledVector(p.v,dt);if(p.at.y<p.ground+.02){p.at.y=p.ground+.02;p.v.y=Math.abs(p.v.y)*.45;}}
    else{
     const air=Math.exp(-dt*(p.size.x>.06?.35:.12));p.v.x*=air;p.v.z*=air;p.v.y-=G*dt;p.at.addScaledVector(p.v,dt);
     // The ground under it, asked now and then: near it and along the slide.
     p.look-=dt;if(p.look<=0&&p.at.y<p.ground+1.2){p.look=.09+Math.random()*.05;p.ground=car.sample(p.at.x,-p.at.z).z;}
     const height=p.ground+Math.min(.05,p.size.y*.10)+.006;
     if(p.at.y<=height){
      p.at.y=height;const fell=-p.v.y;p.v.y=fell>1.1?fell*rnd(.18,.36):0;
      // Steel over asphalt: it loses some 6 m/s each second, and each knock turns it another way.
      const s=Math.hypot(p.v.x,p.v.z),left=Math.max(0,s-(fell>1.1?s*.18:0)-6.2*dt)/(s||1);p.v.x*=left;p.v.z*=left;
      if(fell>1.1){p.w.multiplyScalar(.6);p.w.x+=rnd(-3,3);p.w.z+=rnd(-3,3);}
      else{
       // Down: it falls over on its flat side, whichever is nearer, and turns slowly while it slides.
       p.lies+=dt;p.w.multiplyScalar(Math.exp(-dt*9));W.set(0,1,0).applyQuaternion(p.q);V.copy(UP);if(W.y<0)V.negate();Q.setFromUnitVectors(W,V);R.copy(Q).multiply(p.q);p.q.slerp(R,1-Math.exp(-dt*12));
       if(s*left<.05&&p.lies>SETTLED+.3){p.still=true;}
      }
     }
     const l=p.w.length();if(l>.01){Q.setFromAxisAngle(V.copy(p.w).divideScalar(l),l*dt);p.q.premultiply(Q);}
    }
   }
   if(p.spark){const s=p.v.length();Q.setFromUnitVectors(V.set(1,0,0),W.copy(p.v).divideScalar(s||1));V.set(Math.min(.45,s*.028)*Math.min(1,p.life*6),p.size.y,p.size.z);M.compose(p.at,Q,V);}
   else{const k=p.life<.5?p.life*2:1;V.copy(p.size).multiplyScalar(k);M.compose(p.at,p.q,V);}
   M.toArray(array,i*16);wrote=true;
  }
  if(wrote)pool.mesh.instanceMatrix.needsUpdate=true;if(!any)pool.clear();
 }
 reset(){this.large.clear();this.small.clear();this.total=0;this.last=[];}
 info(){return {active:this.large.active()+this.small.active(),large:this.large.active(),total:this.total,capacity:LARGE+SMALL};}
}
