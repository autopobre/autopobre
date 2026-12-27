// The trees themselves: trunk, limbs and a crown of photographed branchlets (assets/texturas/folhagem_v1.webp,
// scripts/gerar_folhagem.py), a few forms of each species plausible round the Brazilian tracks. Pure geometry, no DOM and
// no renderer (testar_arvores_modelo.mjs); tree-field.js draws them, near as they are built here and far as pictures of them.
//
// A tree is built in proportions of its height (1 unit tall) and handed over in the unit the placement scales: x and z by
// the tree's width, y by its height (landscape.js composeTree), so a crown stays inside what fitCrown and fitStreet keep
// clear (CROWN_LIMIT, in widths from the trunk; TREE_SWAY adds what each tree's own shape does in the shader).
import * as THREE from 'three';

export const CROWN_LIMIT=Object.freeze({round:.6,tall:.40,palm:.5});
// Atlas cells: column and row of folhagem_v1.webp (4 x 3; the frond takes two).
const CELLS=[[0,0],[1,0],[2,0],[3,0],[0,1],[1,1],[2,1],[3,1],[0,2],[1,2],[2,2]],FROND=10;
export const LEAF_COLUMNS=4,LEAF_ROWS=3;
// The low version of a crown keeps KEEP of its cards, GROW times as large: the shader shrinks the others away and grows
// these as a tree recedes, so the change of mesh shows nothing.
export const KEEP=.4,GROW=1.5;
// (green: a royal palm's crownshaft and green coconuts, the palm's bark in their colour.)
export const BARK=Object.freeze({ridged:1,peeling:2,green:2.75,palm:3});
// aspect: width over height of the trees this species is planted as (its proportions are true at that aspect).
export const SPECIES=Object.freeze({
 sibipiruna:{kind:'round',aspect:.92,forms:3},folhosa:{kind:'round',aspect:.92,forms:3},ipe:{kind:'round',aspect:.92,forms:2},
 eucalipto:{kind:'tall',aspect:.52,forms:3},palmeira:{kind:'tall',aspect:.52,forms:2},arbusto:{kind:'round',aspect:1.6,forms:3},
 // Planted one by one where a circuit's own scenery asks for them (beira-mar.js, floripa-landmarks.js, drift-arena-stadium.js).
 coqueiro:{kind:'palm',aspect:1.0,forms:2},imperial:{kind:'palm',aspect:.66,forms:1}});
// Every form in a row: the index a tree carries (tree-field.js) and its picture's band in the far atlas.
export const FORMS=Object.freeze(Object.entries(SPECIES).flatMap(([species,s])=>Array.from({length:s.forms},(_,form)=>({species,form,kind:s.kind,aspect:s.aspect}))));
export const formIndex=(species,form)=>FORMS.findIndex(f=>f.species===species&&f.form===form%SPECIES[species].forms);

const TAU=Math.PI*2,mix=(a,b,t)=>a+(b-a)*t,sat=v=>Math.min(1,Math.max(0,v)),ease=(a,b,v)=>{const t=sat((v-a)/(b-a));return t*t*(3-2*t);};
const add=(a,b,k=1)=>[a[0]+b[0]*k,a[1]+b[1]*k,a[2]+b[2]*k],sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],unit=a=>{const l=Math.hypot(...a)||1;return [a[0]/l,a[1]/l,a[2]/l];},lerp=(a,b,t)=>a.map((v,k)=>mix(v,b[k],t));
function random(seed){let s=(Math.imul(seed,2654435761)>>>0)||1;return()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};}

class Builder{
 constructor(rand){this.rand=rand;this.position=[];this.normal=[];this.base=[];this.uv=[];this.data=[];this.woodHigh=[];this.woodLow=[];this.cards=[];}
 // data: bark (0: leaf, else BARK/3), own shade, how much the wind moves it, rank (cards) or 1.
 vertex(p,n,base,u,v,bark,shade,flex,rank){this.position.push(...p);this.normal.push(...n);this.base.push(...base);this.uv.push(u,v);this.data.push(bark/3,sat(shade),sat(flex),sat(rank));return this.position.length/3-1;}
 // A tapering tube along points with a radius at each; flare: root ridges at its foot.
 tube(points,radii,{sides=5,bark=BARK.ridged,around=1,along=1,flare=0,shade=()=>1,flex=()=>0,high=true,low=false}={}){
  let ref=null,run=0;const rings=[],turn=this.rand()*TAU;
  for(let i=0;i<points.length;i++){
   const t=unit(sub(points[Math.min(points.length-1,i+1)],points[Math.max(0,i-1)]));ref??=Math.abs(t[1])>.9?[1,0,0]:[0,1,0];
   const s=unit(cross(t,ref)),q=cross(s,t);ref=q;if(i)run+=Math.hypot(...sub(points[i],points[i-1]));const ring=[];
   for(let k=0;k<=sides;k++){
    const a=k/sides*TAU,c=Math.cos(a),d=Math.sin(a),n=[s[0]*c+q[0]*d,s[1]*c+q[1]*d,s[2]*c+q[2]*d];
    const root=flare?Math.exp(-points[i][1]/.028)*flare:0,r=radii[i]*(1+root*(.75+.7*Math.max(0,Math.cos(a*3+turn))+.4*Math.max(0,Math.cos(a*5+turn*2))));
    ring.push(this.vertex(add(points[i],n,r),n,points[i],k/sides*around,run*along,bark,shade(points[i]),flex(points[i]),1));
   }
   rings.push(ring);
  }
  for(let i=0;i<rings.length-1;i++)for(let k=0;k<sides;k++){const [a,b,c,d]=[rings[i][k],rings[i][k+1],rings[i+1][k],rings[i+1][k+1]];const tri=[a,c,b,b,c,d];if(high)this.woodHigh.push(...tri);if(low)this.woodLow.push(...tri);}
 }
 // A branchlet: its foot at `at`, growing along `axis`, its flat side turned toward `face`; bend: droop by its tip. Each its
 // own tone and a tilt of its light of its own, or a clump would be one smooth ball.
 card(at,axis,face,size,cell,look,{bend=.25,wide=1,flex=1}={}){
  axis=unit(axis);const side=unit(cross(axis,face)),[cx,cy]=CELLS[cell],m=.004,rows=[],flip=this.rand()<.5,tone=.84+.22*this.rand(),off=[0,1,2].map(()=>(this.rand()-.5)*.7);let p=at,d=axis;
  for(let i=0;i<3;i++){
   const v=i/2,row=[];if(i){d=unit(add(d,[0,-1,0],bend*.5));p=add(p,d,size/2);}
   for(const s of [-1,1]){
    // (The outer rows curl a little back, so a card is a shallow bowl, not a sheet.)
    const q=add(add(p,side,s*size*wide/2),face,-size*.07*(i===1?0:1)),u=(s>0)!==flip?1-m:m,L=look(q);
    row.push(this.vertex(q,unit(add(L.normal,off)),at,(cx+u)/LEAF_COLUMNS,1-(cy+1-mix(m,1-m,v))/LEAF_ROWS,0,L.shade*tone,flex*(.35+.65*v),0));
   }
   rows.push(row);
  }
  this.cards.push({rows,at,out:0});
 }
 // Ranks (which cards the low crown keeps), then the two index lists: wood, and the cards from the outside in, so the
 // outer leaves hide the inner ones before those are shaded.
 finish(centre,reach,{limit,aspect}){
  const n=this.cards.length,order=this.cards.map((_,i)=>i);for(let i=n-1;i>0;i--){const j=Math.floor(this.rand()*(i+1));[order[i],order[j]]=[order[j],order[i]];}
  // (A card that would leave the crown's limit once grown is not one the low crown keeps.)
  const wide=card=>Math.max(...card.rows.flat().map(v=>{const at=k=>this.base[v*3+k]+(this.position[v*3+k]-this.base[v*3+k])*GROW;return Math.hypot(at(0),at(2));}))>limit*aspect;
  const over=new Set(this.cards.map((c,i)=>wide(c)?i:-1));order.sort((a,b)=>over.has(a)-over.has(b));
  order.forEach((i,k)=>{const card=this.cards[i];card.rank=k/n;for(const v of card.rows.flat())this.data[v*4+3]=card.rank;const m=add(card.at,centre,-1);card.out=Math.hypot(m[0]/reach[0],m[1]/reach[1],m[2]/reach[2]);});
  const sorted=[...this.cards].sort((a,b)=>b.out-a.out),quad=(a,b)=>[a[0],a[1],b[0],b[0],a[1],b[1]];
  const high=[...this.woodHigh,...sorted.flatMap(c=>[...quad(c.rows[0],c.rows[1]),...quad(c.rows[1],c.rows[2])])],low=[...this.woodLow,...sorted.filter(c=>c.rank<KEEP).flatMap(c=>quad(c.rows[0],c.rows[2]))];
  // Into the placement's unit (x, z by the width), the whole crown inside its limit whatever the dice gave: with the low
  // crown's larger cards too.
  const count=this.position.length/3,P=new Float32Array(this.position),B=new Float32Array(this.base),N=new Int8Array(count*4),D=new Uint8Array(count*4);let r=0,h=0;
  for(let i=0;i<count;i++){const g=this.data[i*4]===0&&this.data[i*4+3]<KEEP?GROW:1,at=k=>B[i*3+k]+(P[i*3+k]-B[i*3+k])*g;r=Math.max(r,Math.hypot(at(0),at(2))/aspect);h=Math.max(h,at(1));}
  const k=Math.min(1,limit/r)/aspect;
  for(let i=0;i<count;i++){
   P[i*3]*=k;P[i*3+2]*=k;B[i*3]*=k;B[i*3+2]*=k;P[i*3+1]/=h;B[i*3+1]/=h;
   const q=unit([this.normal[i*3]*aspect,this.normal[i*3+1],this.normal[i*3+2]*aspect]);for(let j=0;j<3;j++)N[i*4+j]=Math.round(q[j]*127);
   for(let j=0;j<4;j++)D[i*4+j]=Math.round(this.data[i*4+j]*255);
  }
  const attributes={position:new THREE.BufferAttribute(P,3),normal:new THREE.BufferAttribute(N,4,true),treeBase:new THREE.BufferAttribute(B,3),treeUv:new THREE.BufferAttribute(new Float32Array(this.uv),2),treeData:new THREE.BufferAttribute(D,4,true)};
  const make=index=>{const g=new THREE.BufferGeometry();for(const [name,a] of Object.entries(attributes))g.setAttribute(name,a);g.setIndex(new THREE.BufferAttribute(new Uint16Array(index),1));g.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,.5,0),Math.hypot(.5,limit)+.02);return g;};
  return {high:make(high),low:make(low),radius:Math.min(r,limit),squeeze:k*aspect,cards:n,triangles:{high:high.length/3,low:low.length/3}};
 }
}

// How a point of the crown is lit: its normal (out of its own clump and out of the whole crown, so light rolls softly over
// both) and its own shade (deep inside, under a clump and under the crown darker, never black: leaves pass light on).
const crownLook=(clump,centre,reach)=>q=>{
 const a=[0,1,2].map(k=>(q[k]-clump.c[k])/clump.r[k]),b=[0,1,2].map(k=>(q[k]-centre[k])/reach[k]),deep=Math.hypot(...b),n=unit(add(add(unit(a).map(v=>v*.6),unit(b),.45),[0,.14,0]));
 const shade=mix(.36,1,ease(.3,1.0,deep))*mix(.74,1,ease(-1,.3,b[1]))*mix(.62,1,ease(-1.0,.45,a[1]))*mix(.62,1,ease(.3,.95,Math.hypot(...a)))*1.08;
 return {normal:n,shade:mix(.24,1,shade)};
};
// A clump's cards: some stand out of it along the way it grows (the outline), the others lie over its surface (the mass).
function leaves(b,clump,centre,reach,{cells,count,size,bend=.25,hang=0,spread=.62}){
 const look=crownLook(clump,centre,reach),R=b.rand;
 for(let i=0;i<count;i++){
  const u=mix(-.45,1,Math.pow(R(),.8)),a=R()*TAU,h=Math.sqrt(1-u*u),out=[Math.cos(a)*h,u,Math.sin(a)*h],depth=.15+.55*Math.sqrt(R());
  const at=[0,1,2].map(k=>clump.c[k]+out[k]*clump.r[k]*depth),s=size*(.78+R()*.5),lie=R()<spread;
  const tangent=unit(cross(out,[R()-.5,R()-.5,R()-.5])),axis=unit(add(add(out.map(v=>v*(lie?.55:1)),tangent,lie?.8:.3),[0,mix(.35,-.55,hang),0]));
  let face=lie?out:unit(cross(axis,tangent));face=unit(add(face,axis,-dot(face,axis)));
  b.card(at,axis,face,s,cells[Math.floor(R()*cells.length)],look,{bend:bend*(.6+R()*.8)});
 }
}
// A limb from p to q, rising first and then leaning out, wavering a little.
// taper: under 1 it thins early, a base swollen into the trunk; lowBase: its girth there in the low crown's straight cone.
function limb(b,p,q,r0,r1,{rise=.35,segments=3,sides=5,bark,shade,flex,low=false,waver=.012,taper=1,lowBase=r0}){
 const pts=[];for(let i=0;i<=segments;i++){const t=i/segments,w=waver*Math.sin(t*Math.PI);pts.push([mix(p[0],q[0],Math.pow(t,1+rise))+(b.rand()-.5)*2*w,mix(p[1],q[1],Math.pow(t,1/(1+rise))),mix(p[2],q[2],Math.pow(t,1+rise))+(b.rand()-.5)*2*w]);}
 const radii=pts.map((_,i)=>mix(r0,r1,Math.pow(i/segments,taper)));b.tube(pts,radii,{sides,bark,along:7,shade,flex});
 if(low)b.tube([pts[0],pts[segments]],[lowBase,r1],{sides:3,bark,along:7,shade,flex,high:false,low:true});
 return t=>{const i=Math.min(segments-1,Math.floor(t*segments));return lerp(pts[i],pts[i+1],t*segments-i);};
}
function trunk(b,points,radii,options){
 b.tube(points,radii,{sides:9,flare:.9,...options});
 b.tube([points[0],points[Math.floor(points.length/2)],points.at(-1)],[radii[0]*1.15,radii[Math.floor(points.length/2)],radii.at(-1)],{sides:4,...options,flare:0,high:false,low:true});
}

// A spreading crown on forked limbs: sibipiruna (flat, layered, high fork), a dense broad-leaved crown, an ipê in flower
// (open, more upright). clumps: how many limbs end in how many clumps of leaves, at what height and reach.
function broad(seed,o){
 const b=new Builder(random(seed)),R=b.rand,centre=[0,o.middle,0],reach=[o.spread,o.depth,o.spread],lean=[(R()-.5)*.08,(R()-.5)*.08];
 const inside=p=>mix(1,.42,ease(o.fork,o.middle+.05,p[1])),flex=p=>.12*ease(o.fork,1,p[1]),fork=[lean[0]*.6,o.fork,lean[1]*.6],options={bark:BARK.ridged,around:2,along:8,shade:inside,flex};
 // The trunk goes on into its leader past the fork, thinning, and the limbs leave it from inside, thick at their base: no
 // rim where one ends and the others start.
 trunk(b,[[0,-.003,0],[lean[0]*.05,.03,lean[1]*.05],[lean[0]*.25,o.fork*.45,lean[1]*.25],[lean[0]*.52,o.fork*.88,lean[1]*.52],add(fork,[0,.045,0]),add(fork,[0,.12,0])],[o.girth*1.12,o.girth,o.girth*.86,o.girth*.8,o.girth*.56,o.girth*.06],options);
 const clumps=[],turn=R()*TAU;
 for(let i=0;i<o.limbs;i++){
  // The limbs go round the trunk unevenly; now and then one is short: a gap in the outline.
  const a=turn+(i+(R()-.5)*.55)/o.limbs*TAU,far=o.spread*(.52+.32*R())*(R()<.18?.62:1),high=mix(o.low,o.high,R()),end=[fork[0]+Math.cos(a)*far,high,fork[2]+Math.sin(a)*far];
  const at=limb(b,add(fork,[Math.cos(a)*o.girth*.2,-.03-.025*R(),Math.sin(a)*o.girth*.2]),end,o.girth*.62,o.girth*.17,{rise:o.rise,segments:4,sides:5,bark:BARK.ridged,shade:inside,flex,low:true,taper:.75,lowBase:o.girth*.56});
  clumps.push({c:add(end,[0,.02,0]),r:[o.clump*(.9+.35*R()),o.clump*o.flat*(.85+.3*R()),o.clump*(.9+.35*R())]});
  for(let k=0;k<o.forks;k++){
   const t=.45+.3*k/Math.max(1,o.forks-1)+.12*R(),p=at(t),e=a+(k%2?1:-1)*(.45+.5*R()),d=o.spread*(.30+.28*R()),q=[p[0]+Math.cos(e)*d,mix(p[1],o.high+.06,.45+.4*R()),p[2]+Math.sin(e)*d];
   limb(b,p,q,o.girth*.22,o.girth*.08,{rise:.3,segments:2,sides:3,bark:BARK.ridged,shade:inside,flex});
   clumps.push({c:q,r:[o.clump*(.72+.4*R()),o.clump*o.flat*(.75+.35*R()),o.clump*(.72+.4*R())]});
  }
 }
 // The top of the crown on the leader.
 for(let i=0;i<o.tops;i++){const a=R()*TAU,d=o.spread*.42*Math.sqrt(R())*(i?1:.4),q=[fork[0]+Math.cos(a)*d,mix(o.high,1-o.clump*o.flat*1.35,.55+.45*R()),fork[2]+Math.sin(a)*d];limb(b,fork,q,o.girth*.42,o.girth*.1,{rise:.15,segments:3,sides:4,bark:BARK.ridged,shade:inside,flex,low:i===0});clumps.push({c:q,r:[o.clump*(.9+.3*R()),o.clump*o.flat*(.9+.3*R()),o.clump*(.9+.3*R())]});}
 const each=o.cards/clumps.length;for(const c of clumps)leaves(b,c,centre,reach,{cells:o.cells,count:Math.round(each*(.75+.5*R())),size:o.size,bend:o.bend});
 return b.finish(centre,reach,{limit:CROWN_LIMIT.round,aspect:SPECIES[o.species].aspect});
}
const BROAD={
 sibipiruna:[{fork:.27,middle:.66,spread:.385,depth:.33,limbs:5,forks:2,tops:3,low:.60,high:.76,clump:.145,flat:.62,rise:.5,girth:.036,cards:620,size:.150,bend:.35},
  {fork:.33,middle:.70,spread:.40,depth:.28,limbs:6,forks:2,tops:2,low:.66,high:.80,clump:.14,flat:.55,rise:.6,girth:.034,cards:620,size:.150,bend:.4},
  {fork:.20,middle:.62,spread:.375,depth:.37,limbs:4,forks:3,tops:3,low:.50,high:.74,clump:.145,flat:.68,rise:.4,girth:.038,cards:640,size:.152,bend:.3}],
 folhosa:[{fork:.21,middle:.60,spread:.38,depth:.39,limbs:6,forks:2,tops:4,low:.40,high:.72,clump:.15,flat:.9,rise:.35,girth:.040,cards:690,size:.135,bend:.2},
  {fork:.25,middle:.62,spread:.36,depth:.38,limbs:5,forks:2,tops:5,low:.44,high:.78,clump:.145,flat:1,rise:.25,girth:.036,cards:680,size:.135,bend:.2},
  {fork:.17,middle:.57,spread:.40,depth:.40,limbs:6,forks:2,tops:3,low:.34,high:.70,clump:.155,flat:.85,rise:.45,girth:.043,cards:720,size:.138,bend:.25}],
 ipe:[{fork:.32,middle:.68,spread:.34,depth:.32,limbs:5,forks:2,tops:3,low:.56,high:.80,clump:.13,flat:.85,rise:.2,girth:.028,cards:540,size:.128,bend:.1,cells:[6,6,7]},
  {fork:.26,middle:.64,spread:.375,depth:.34,limbs:5,forks:3,tops:2,low:.50,high:.78,clump:.13,flat:.75,rise:.3,girth:.030,cards:560,size:.128,bend:.1,cells:[6]}]};
// A eucalypt: a long pale trunk, its limbs climbing from halfway up, hanging sprays in separate tufts with sky between.
function eucalypt(seed,form){
 const b=new Builder(random(seed)),R=b.rand,bareTo=[.5,.42,.58][form],centre=[0,(bareTo+1)/2+.02,0],reach=[.17,(1-bareTo)/2+.04,.17],shade=p=>mix(1,.62,ease(bareTo,.8,p[1])),flex=p=>.3*p[1]*p[1];
 const sway=R()*TAU,axis=y=>[Math.cos(sway)*.022*Math.sin(y*4.2),y,Math.sin(sway)*.022*Math.sin(y*3.1+1)-Math.sin(sway)*.022*Math.sin(1)],ys=[-.003,.03,.14,.3,.46,.62,.78,.92];
 trunk(b,ys.map(axis),ys.map(y=>mix(.0165,.0035,Math.pow(Math.max(0,y),.9))),{bark:BARK.peeling,around:1,along:7,shade,flex,flare:.5});
 // Sprays along the outer part of every limb, hanging, denser at its end; no two limbs at one height or as long.
 const n=[15,18,13][form],each=[25,23,26][form];
 const spray=(at,dir,room,count,k)=>{const clump={c:at,r:[room,room*1.1,room]},look=crownLook(clump,centre,reach);
  for(let i=0;i<count;i++){const a=R()*TAU,out=unit([Math.cos(a),R()*1.1-.35,Math.sin(a)]),p=add(at,out,room*Math.sqrt(R())*.8),axis=unit(add(add(out,dir,.5),[0,-.75-.5*R(),0])),face=unit(cross(axis,[R()-.5,R()-.5,R()-.5]));b.card(p,axis,face,.078*k*(.75+R()*.55),4+Math.floor(R()*2),look,{bend:.5});}};
 for(let i=0;i<n;i++){
  const t=(i+R()*.7)/n,y=mix(bareTo,.88,t),a=i*2.4+R()*1.3,far=mix(.125,.04,Math.pow(t,1.4))*(R()<.2?.55:.75+.5*R()),p=axis(y),q=add(p,[Math.cos(a)*far,far*(.55+.7*R()),Math.sin(a)*far]);
  const at=limb(b,p,q,mix(.0062,.003,t),.0014,{rise:.3,segments:3,sides:3,bark:BARK.peeling,shade,flex,low:i%3===0,waver:.006}),dir=unit(sub(q,p)),room=.026+.020*R();
  spray(q,dir,room,Math.round(each*.55),1);spray(at(.72),dir,room*.85,Math.round(each*.3),.95);if(far>.07)spray(at(.45),dir,room*.7,Math.round(each*.15),.85);
 }
 spray(axis(.90),[0,1,0],.035,18,1);spray(axis(.94),[0,1,0],.022,8,.8);
 return b.finish(centre,reach,{limit:CROWN_LIMIT.tall,aspect:SPECIES.eucalipto.aspect});
}
// A palm: a slim ringed trunk and fronds arching out of its top, young ones up, old ones down. Jerivá (palmeira), coconut
// (coqueiro: long heavy fronds, a trunk that curves up, coconuts) and royal palm (imperial: a stout pale column, a smooth
// green shaft under the crown). reach: a frond's length; el: how the youngest and the oldest leave the trunk; wide: half a
// frond's width over its length; girth: [height, radius] up the trunk.
const PALMS={palmeira:[{lean:.035,reach:.205},{lean:.012,reach:.195}].map(o=>({...o,top:.8,fronds:21,el:[1.25,-.5],droop:[.9,1.5],wide:.23,girth:[[-.003,.0175],[.03,.0165],[.15,.0135],[.32,.012],[.5,.0115],[.68,.0105],[.805,.012]]})),
 coqueiro:[{lean:.055,reach:.40,fronds:25},{lean:-.03,reach:.365,fronds:22}].map(o=>({...o,top:.8,el:[1.2,-.62],droop:[1.0,1.75],wide:.185,nuts:6,girth:[[-.003,.024],[.03,.0205],[.12,.016],[.3,.0145],[.5,.0135],[.68,.0125],[.805,.0145]]})),
 imperial:[{lean:.006,reach:.25,fronds:18,top:.84,el:[1.15,-.28],droop:[.9,1.4],wide:.2,shaft:.13,girth:[[-.003,.0185],[.03,.0165],[.15,.0165],[.32,.0185],[.5,.0175],[.62,.0145],[.71,.0135]]}]};
function palm(species,seed,form){
 const o=PALMS[species][form],b=new Builder(random(seed)),R=b.rand,lean=o.lean*(R()<.5?-1:1),H=o.top,top=[lean,H,0],flex=p=>.35*p[1]*p[1],L=o.reach,ys=o.girth.map(g=>g[0]),along=species==='coqueiro'?6:4;
 trunk(b,ys.map(y=>[lean*Math.pow(Math.max(0,y)/H,1.7),y,0]),o.girth.map(g=>g[1]),{bark:BARK.palm,around:1,along,flex,flare:.35});
 if(o.shaft)b.tube([[lean*.8,H-o.shaft,0],[lean*.9,H-o.shaft*.8,0],[lean,H-o.shaft*.25,0],[lean,H+.01,0]],[.0125,.0165,.0125,.007],{sides:7,bark:BARK.green,around:1,along:.3,flex,low:true});
 for(let i=0;i<(o.nuts??0);i++){const a=i*2.2+R(),d=.016+.012*R(),p=[lean+Math.cos(a)*d,H-.012-.022*R(),Math.sin(a)*d];b.tube([p,add(p,[0,-.012,0]),add(p,[0,-.028,0])],[.004,.0125,.003],{sides:5,bark:R()<.7?BARK.green:BARK.palm,along:1,shade:()=>.75,flex});}
 const n=o.fronds,centre=[lean,H,0],reach=[L,.2,L],[cx,cy]=CELLS[FROND],fronds=[];
 for(let i=0;i<n;i++){
  const old=i/(n-1),a=i*2.399+R()*.3,el=mix(...o.el,Math.pow(old,.85))+(R()-.5)*.2,droop=mix(...o.droop,R()),len=L*(.88+.2*R()),half=len*o.wide,side=[-Math.sin(a),0,Math.cos(a)],twist=(R()-.5)*.6,rows=[];let p=add(top,[0,.012*(1-old),0]),e=el;
  for(let k=0;k<=5;k++){
   const t=k/5,d=[Math.cos(a)*Math.cos(e),Math.sin(e),Math.sin(a)*Math.cos(e)];if(k)p=add(p,d,len/5);e-=droop*.24*(.5+t);
   const up=unit(cross(side,d)),row=[],v=t;
   // The two halves hang from the rib like a tent; darker toward the heart of the crown.
   for(const s of [-1,0,1]){const w=add(side.map(c=>c*s*Math.cos(.55)),up,-Math.abs(s)*(.52+.25*t)-s*twist*.3),q=add(p,w,half),n0=unit(add(up,side,s*.5)),n2=unit(sub(q,centre));
    row.push(b.vertex(q,unit(add(n0.map(c=>c*(n0[1]<0?-1:1)),n2,.6)),top,(cx+mix(.005,1.99,v))/LEAF_COLUMNS,1-(cy+.5+s*.48)/LEAF_ROWS,0,mix(.5,1,ease(0,.45,t))*mix(.72,1,1-old*.8),.35+.65*t,1));}
   rows.push(row);
  }
  // (Rank 1: none goes and none grows in the low crown, only its trunk is coarser.)
  for(let k=0;k<5;k++)for(let s=0;s<2;s++){const [w,x,y,z]=[rows[k][s],rows[k][s+1],rows[k+1][s],rows[k+1][s+1]];fronds.push(w,x,y,y,x,z);}
 }
 b.woodHigh.push(...fronds);b.woodLow.push(...fronds);
 return b.finish(centre,reach,{limit:CROWN_LIMIT[SPECIES[species].kind],aspect:SPECIES[species].aspect});
}
// A shrub or a young tree of the wood's edge: several stems from the ground, leaves down to it.
function shrub(seed,form){
 const b=new Builder(random(seed)),R=b.rand,wide=[.72,.6,.82][form],centre=[0,.42,0],reach=[wide,.56,wide],shade=()=>.55,flex=p=>.15*p[1],n=[7,6,9][form],clumps=[];
 for(let i=0;i<n;i++){const a=(i+(R()-.5)*.6)/n*TAU,far=wide*(i%3===0?.18:.58)*(.8+.4*R()),h=mix(.62,.34,far/wide)*(.8+.45*R()),q=[Math.cos(a)*far,h,Math.sin(a)*far];
  limb(b,[Math.cos(a)*.03,-.02,Math.sin(a)*.03],q,.022,.007,{rise:.4,segments:2,sides:3,bark:BARK.ridged,shade,flex,low:i%3===0});clumps.push({c:q,r:[.27+.1*R(),.25+.1*R(),.27+.1*R()]});}
 for(const c of clumps)leaves(b,c,centre,reach,{cells:[[8,9],[9,2],[8,9,3]][form],count:Math.round(260/n),size:.27,bend:.25});
 return b.finish(centre,reach,{limit:CROWN_LIMIT.round,aspect:SPECIES.arbusto.aspect});
}
const CELLS_OF={sibipiruna:[0,1],folhosa:[2,3],ipe:[6]},SEEDS={sibipiruna:[211,83,307],folhosa:[41,163,97],ipe:[59,131],eucalipto:[17,149,71],palmeira:[29,103],arbusto:[7,67,191],coqueiro:[137,53],imperial:[89]};
export function buildTree(species,form){
 const seed=SEEDS[species][form];
 if(species==='eucalipto')return eucalypt(seed,form);if(PALMS[species])return palm(species,seed,form);if(species==='arbusto')return shrub(seed,form);
 const o=BROAD[species][form],cells=o.cells??(species==='folhosa'?[[2,2,3],[3],[2,3,3]][form]:CELLS_OF[species]);return broad(seed,{species,...o,cells});
}
let built=null;
// Every form built once, kept for every circuit.
export function treeModels(){return built??=FORMS.map(({species,form})=>({...buildTree(species,form),species,form}));}
