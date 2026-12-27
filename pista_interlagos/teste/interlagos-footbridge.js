import * as THREE from 'three';
import {BRIDGE} from './interlagos-marks-data.js';
import {canvasTexture} from './pit-textures.js';
import {chainLinkMaterial} from './interlagos-pit.js';
import {SPONSORS,drawIcon} from './sponsors.js';
import {lightUniforms,nightLights,screenHalf} from './sea-water.js';

// The footbridge over the end of the main straight and the pit exit road (s = 289), between the outside stands and the pit
// building: the first thing over the cars after a start. Its shape is the city's laser survey (interlagos-marks-data.js
// BRIDGE): a cage of steel frames 3.2 m apart, 3.2 m wide and 2.7 m high, on a deck that rises 40 cm and then falls 2.5 m
// to the pit side, with a flight of stairs, a landing and a second flight at each end, all on the bridge's own axis. The
// 2020 aerial photo gives the red-brown deck and frames and the white cap of the panel that closes the whole north face,
// the one the cars see (dark blue with white names in the later pictures); the south face is open mesh. The side frames
// carry it (28 m over the straight), so only 11 cm hang under the deck: 8 m of air at every point of the asphalt.
// The piers stand where a car never goes: past the run-off on the west, on the pit wall's platform between the straight and
// the pit exit, and behind the pit exit's outer wall. The game's pit building ends 6 m short of the real one: a short
// gallery takes the deck to its roof terrace, at the same level.
// Four draws: steel, deck and concrete; the banners; the mesh (the pit wall's own, interlagos-pit.js); the lamps' glow.
const HALF=BRIDGE.width/2,GUARD=2.68,DECK=.04,CHORD=.11;
export const FRAMES=Object.freeze({from:8.4,to:56.7,bays:15});
// The stairs, [metres along the axis, deck z] at each end of a flight (null: down to the ground), from the survey.
const STAIRS={oeste:[[8.4,null],[4.6,68.25],[1.3,68.2],[-3.9,'chao']],leste:[[56.7,null],[62.7,64.95],[65.1,64.9],[71,'chao']]};
// Pier rows: metres along the axis; on: what they stand on.
export const PIERS=Object.freeze([{a:9,on:'chao',h:.9},{a:36.5,on:'muro',h:.12},{a:50.26,on:'chao',h:.5}]);

export const lin=(hex,k=1)=>{const c=new THREE.Color(hex);return [c.r*k,c.g*k,c.b*k];};
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const unit=a=>{const l=Math.hypot(a[0],a[1],a[2])||1;return [a[0]/l,a[1]/l,a[2]/l];},lerp=(a,b,u)=>a+(b-a)*u,add=(a,b,k=1)=>[a[0]+b[0]*k,a[1]+b[1]*k,a[2]+b[2]*k];
// Value noise for the weathering: never a tile.
const hash=(i,j)=>{const h=Math.sin(i*127.1+j*311.7)*43758.5453;return h-Math.floor(h);};
export function noise(x,y){const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j,su=u*u*(3-2*u),sv=v*v*(3-2*v);return lerp(lerp(hash(i,j),hash(i+1,j),su),lerp(hash(i,j+1),hash(i+1,j+1),su),sv);}
// The light on a landmark that no lamp of the scene gives: how much of it each vertex takes, by night (uv1.x: its floods and
// lamps) and by day (uv1.y: the sunlit ground's bounce, on what looks down or sideways), through a ramp worn as the material's
// light map, so it falls on the paint as light does. shine() picks the one the hour asks for (the light map's own transform
// turns the ramp) and its strength.
export function lightRamp(r,g,b){const n=32,d=new Uint8Array(n*4);for(let i=0;i<n;i++)d.set([255*r*i/(n-1),255*g*i/(n-1),255*b*i/(n-1),255],i*4);const t=new THREE.DataTexture(d,n,1);t.minFilter=t.magFilter=THREE.LinearFilter;t.channel=1;t.matrixAutoUpdate=false;t.needsUpdate=true;return t;}
export const bounce=n=>.45*(1-n[2]);
// level: 0 by day, .45 at dusk, 1 at night. Under cloud the ground gives almost nothing back.
export function shine(material,level,wetness,night,day){const d=level>0?0:1;material.lightMap.matrix.set(1-d,d,0,0,0,.5,0,0,1);material.lightMapIntensity=Math.PI*(d?day*(1-.85*Math.min(1,wetness*1.6)):night);}

// Triangles gathered in track coordinates (x east, y north, z up), one mesh a material. lit(p, normal): the night light
// there, or [by night, by day]; plain: where on the sheet what has no place of its own takes its colour.
export class MarkBatch{
 constructor(lit=null,plain=[0,0]){this.lit=lit;this.plain=plain;this.p=[];this.n=[];this.c=[];this.t=[];this.l=[];}
 get triangles(){return this.p.length/9;}
 vertex(p,n,col,uv){const k=typeof col==='function'?col(p):col;this.p.push(p[0],p[2],-p[1]);this.n.push(n[0],n[2],-n[1]);this.c.push(k[0],k[1],k[2]);this.t.push(...(uv??this.plain));const l=this.lit?.(p,n)??0;this.l.push(Math.min(1,l[0]??l),Math.min(1,l[1]??0));}
 tri(a,b,c,col,uv,ns){const n=cross(sub(b,a),sub(c,a)),l=Math.hypot(...n);if(l<1e-9)return;const f=[n[0]/l,n[1]/l,n[2]/l];[a,b,c].forEach((p,i)=>this.vertex(p,ns?ns[i]:f,col,uv?.[i]));}
 // a-b-c-d turned to face `out`.
 quad(a,b,c,d,col,out,uv,ns){
  if(out&&dot(cross(sub(c,a),sub(d,b)),out)<0){[b,d]=[d,b];if(uv)uv=[uv[0],uv[3],uv[2],uv[1]];if(ns)ns=[ns[0],ns[3],ns[2],ns[1]];}
  this.tri(a,b,c,col,uv&&[uv[0],uv[1],uv[2]],ns&&[ns[0],ns[1],ns[2]]);this.tri(a,c,d,col,uv&&[uv[0],uv[2],uv[3]],ns&&[ns[0],ns[2],ns[3]]);
 }
 // A straight member of section w (level) by h from p to q.
 beam(p,q,w,h,col,{caps=false,side=null}={}){
  const d=unit(sub(q,p)),e=side??unit(Math.abs(d[2])>.95?[1,0,0]:cross(d,[0,0,1])),s=unit(sub(e,d.map(v=>v*dot(e,d)))),u=cross(s,d),at=(o,i,j)=>add(add(o,s,i*w/2),u,j*h/2);
  for(const [i0,j0,i1,j1,o] of [[-1,-1,1,-1,u.map(v=>-v)],[1,-1,1,1,s],[1,1,-1,1,u],[-1,1,-1,-1,s.map(v=>-v)]])this.quad(at(p,i0,j0),at(q,i0,j0),at(q,i1,j1),at(p,i1,j1),col,o);
  if(caps)for(const [o,n] of [[p,d.map(v=>-v)],[q,d]])this.quad(at(o,-1,-1),at(o,1,-1),at(o,1,1),at(o,-1,1),col,n);
 }
 // An n-sided round member from p (radius r0) to q (r1), smooth.
 post(p,q,r0,r1,n,col,top=false){
  const d=unit(sub(q,p)),e=unit(Math.abs(d[2])>.95?[1,0,0]:cross(d,[0,0,1])),e1=unit(sub(e,d.map(v=>v*dot(e,d)))),e2=cross(d,e1),dir=i=>{const a=i*2*Math.PI/n;return add(e1.map(v=>v*Math.cos(a)),e2,Math.sin(a));};
  for(let i=0;i<n;i++){const a=dir(i),b=dir(i+1);this.quad(add(p,a,r0),add(p,b,r0),add(q,b,r1),add(q,a,r1),col,add(a,b),null,[a,b,b,a]);if(top)this.tri(q,add(q,a,r1),add(q,b,r1),col);}
 }
 geometry({colors=true}={}){
  const g=new THREE.BufferGeometry(),set=(k,a,n)=>g.setAttribute(k,new THREE.Float32BufferAttribute(a,n));
  set('position',this.p,3);set('normal',this.n,3);set('uv',this.t,2);if(colors)set('color',this.c,3);if(this.lit)set('uv1',this.l,2);g.computeBoundingSphere();return g;
 }
 mesh(name,material,{shadow=true,colors=true}={}){const m=new THREE.Mesh(this.geometry({colors}),material);m.name=name;m.castShadow=shadow;m.receiveShadow=true;m.matrixAutoUpdate=false;return m;}
}

// The deck's height along the axis, from the survey (past its last clean station it keeps its fall).
const TABLE=BRIDGE.deck.filter(d=>d[0]>=10&&d[0]<=54);
export function deckHeight(a){
 const T=TABLE;let i=0;while(i<T.length-2&&T[i+1][0]<=a)i++;
 return lerp(T[i][1],T[i+1][1],(a-T[i][0])/(T[i+1][0]-T[i][0]));
}
// Axis coordinates (metres along, metres to the north of the middle, height) to the track's.
export const bridgePoint=(a,c,z)=>{const k=c+BRIDGE.across;return [BRIDGE.x+BRIDGE.ux*a-BRIDGE.uy*k,BRIDGE.y+BRIDGE.uy*a+BRIDGE.ux*k,z];};

// ---------- The banners: one canvas, the north face's whole length over a strip for the south's.
const FONT='"Arial Black","Arial Bold",Arial,sans-serif',NORTH_BAYS=14,SOUTH=[4,10],SOUTH_H=1.42;
const BAY=(FRAMES.to-FRAMES.from)/FRAMES.bays,SHEET=[4096,384],NORTH_ROW=256;
function bannerTexture(k){return canvasTexture((ctx,w,h)=>{
 ctx.scale(w/SHEET[0],h/SHEET[1]);const W=SHEET[0],H=NORTH_ROW,rand=(s=>()=>(s=s*16807%2147483647)/2147483647)(289);
 const fit=(text,x,y,max,px,style='900')=>{ctx.font=`${style} ${px}px ${FONT}`;const t=ctx.measureText(text).width||1;if(t>max)ctx.font=`${style} ${px*max/t}px ${FONT}`;ctx.fillText(text,x,y);};
 // North: the dark blue of the real one, the game's name over the straight, three of its sponsors in white.
 const g=ctx.createLinearGradient(0,0,0,H);g.addColorStop(0,'#13294b');g.addColorStop(1,'#0c1a33');ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
 ctx.textAlign='center';ctx.textBaseline='middle';const m=W/(BAY*NORTH_BAYS),X=a=>(FRAMES.from+BAY*NORTH_BAYS-a)*m;
 // (the title's middle over the asphalt as the cars come at it)
 const cx=X(28.4),half=10.6*m;
 ctx.save();ctx.beginPath();ctx.moveTo(cx-half-60,0);ctx.lineTo(cx+half,0);ctx.lineTo(cx+half+60,H);ctx.lineTo(cx-half,H);ctx.closePath();ctx.clip();
 const r=ctx.createLinearGradient(0,0,0,H);r.addColorStop(0,'#c81c24');r.addColorStop(1,'#96121a');ctx.fillStyle=r;ctx.fillRect(0,0,W,H);
 // Chequers fading in at both ends of the title.
 for(let i=0;i<7;i++)for(let j=0;j<8;j++)if((i+j)%2)for(const s of [-1,1]){ctx.fillStyle=`rgba(12,16,24,${.85*(1-i/7)})`;const q=32,x=cx+s*(half+60-i*q-q/2)-(j-4)*-7.5;ctx.fillRect(x-q/2,j*q,q,q);}
 ctx.restore();
 ctx.fillStyle='#f0c419';for(const s of [0,1]){const x=s?cx+half:cx-half-60;ctx.beginPath();ctx.moveTo(x-9,0);ctx.lineTo(x+9,0);ctx.lineTo(x+69,H);ctx.lineTo(x+51,H);ctx.fill();}
 ctx.save();ctx.lineJoin='round';ctx.fillStyle='#ffffff';ctx.shadowColor='rgba(0,0,0,.55)';ctx.shadowOffsetX=5;ctx.shadowOffsetY=6;
 fit('AUTO-POBRE',cx-half*.27,H*.53,half*1.02,172,'italic 900');ctx.fillStyle='#f7cf2b';fit('RACING',cx+half*.58,H*.53,half*.6,172,'italic 900');ctx.restore();
 // Each on two lines: its name, and the rest under it in the brand's own colour.
 const word=(s,big,small,from,to)=>{const a=X(from),b=X(to),mid=(a+b)/2+58;drawIcon(ctx,s.icon,a+60,H*.48,60,'#f2f4f6','#e8702a');ctx.fillStyle='#f2f4f6';fit(big,mid,H*.38,b-a-150,92);ctx.fillStyle='#f0904e';fit(small,mid,H*.72,b-a-190,62);};
 word(SPONSORS.posto99,'POSTO 99','ADITIVADA',53,47);word(SPONSORS.tia,'LANCHONETE','DA TIA',46.4,40.1);word(SPONSORS.retifica,'RETÍFICA','DO ZÉ',16.6,9.3);
 ctx.fillStyle='#f0c419';ctx.fillRect(0,H-9,W,9);
 // One sheet a frame, laced along its edges: seams, eyelets, the dirt the rain washes down from the cap.
 for(let k=1;k<NORTH_BAYS;k++){ctx.fillStyle='rgba(0,0,0,.34)';ctx.fillRect(k*W/NORTH_BAYS-1.5,0,3,H);ctx.fillStyle='rgba(255,255,255,.12)';ctx.fillRect(k*W/NORTH_BAYS+1.5,0,1.5,H);}
 for(let x=20;x<W;x+=52)for(const y of [11,H-19]){ctx.fillStyle='rgba(0,0,0,.5)';ctx.beginPath();ctx.arc(x,y,3.4,0,7);ctx.fill();}
 for(let i=0;i<150;i++){const x=rand()*W,len=30+rand()*170,s=ctx.createLinearGradient(0,0,0,len);s.addColorStop(0,`rgba(${rand()<.5?'205,200,188':'20,18,16'},${.05+rand()*.1})`);s.addColorStop(1,'rgba(90,86,80,0)');ctx.fillStyle=s;ctx.fillRect(x,0,3+rand()*16,len);}
 // South: read by whoever has already gone by.
 const y0=H+4,h2=SHEET[1]-y0,w2=SOUTH_H?Math.round((SOUTH[1]-SOUTH[0])*BAY/SOUTH_H*h2):W;
 ctx.fillStyle='#f0c419';ctx.fillRect(0,y0-4,w2+8,h2+4);ctx.fillStyle='#16181b';ctx.fillRect(0,y0,w2,7);ctx.fillRect(0,y0+h2-7,w2,7);
 for(let i=0;i<4;i++)for(let j=0;j<6;j++)if((i+j)%2)for(const s of [0,1])ctx.fillRect(s?w2-18-i*18:i*18,y0+7+j*18,18,18);
 fit('LEU ISTO? ENTÃO PASSOU DA FREADA',w2/2,y0+h2*.53,w2-190,72);
},SHEET[0]*k,SHEET[1]*k);}

export function createFootbridge(data,{mobile=false,lean=false,ground}={}){
 const root=new THREE.Group();root.name='Passarela_Interlagos';
 const F=bridgePoint,{from,to,bays}=FRAMES,station=k=>from+k*BAY,Z=deckHeight,g=(x,y)=>ground?.(x,y)??data.samples[0][3];
 const east=[BRIDGE.ux,BRIDGE.uy,0],north=[-BRIDGE.uy,BRIDGE.ux,0],south=[BRIDGE.uy,-BRIDGE.ux,0],up=[0,0,1],down=[0,0,-1];
 // The lamps' light at night: under the roof beams of every other frame, and over the north banner on short arms.
 const lamps=[],arms=[];for(let k=1;k<bays;k+=2)lamps.push(F(station(k),0,Z(station(k))+GUARD-.1));for(let k=0;k<NORTH_BAYS;k+=2)arms.push(station(k)+BAY);
 const lit=p=>{let l=0;for(const q of lamps){const d2=(p[0]-q[0])**2+(p[1]-q[1])**2+(p[2]-q[2])**2;l+=.9/(1+d2*.35);}return l;};
 const steel=new MarkBatch((p,n)=>[lit(p),bounce(n)]),banner=new MarkBatch((p,n)=>{const a=(p[0]-BRIDGE.x)*BRIDGE.ux+(p[1]-BRIDGE.y)*BRIDGE.uy,h=Z(a)+GUARD-p[2];let l=.16;for(const q of arms)l+=.75*Math.exp(-((a-q)**2)/5.5)/(1+h*h*.22);return [l,bounce(n)];}),mesh=new MarkBatch();
 // ---------- Paint: oxide red gone chalky, rust from the joints down; galvanized rails; grey piers; stained concrete.
 const worn=(hex,rust=.5)=>{const base=lin(hex),r=lin('#5b2d18');return p=>{const n=noise(p[0]*.7+p[2]*1.9,p[1]*.7-p[2]*.8),k=Math.max(0,n-.55)*1.6*rust,t=.86+.26*noise(p[0]*.21,p[1]*.21+p[2]);return [0,1,2].map(i=>lerp(base[i],r[i],k)*t);};};
 const red=worn('#7d4334'),deckTop=worn('#80503f',.35),deckUnder=worn('#584038',.7),grey=worn('#5c6469',.55),cap=worn('#d9dad6',.12),rail=worn('#9aa0a2',.25),concrete=worn('#a3a099',.1),dark=lin('#23262a'),back=worn('#8f9294',.1);
 // ---------- The deck and the side frames.
 const up0=GUARD,rise=k=>Z(station(k));
 for(let k=0;k<bays;k++){
  const a=station(k),b=station(k+1),za=rise(k),zb=rise(k+1),P=(q,c,h)=>F(q?b:a,c,(q?zb:za)+h);
  steel.quad(P(0,-HALF,0),P(1,-HALF,0),P(1,HALF,0),P(0,HALF,0),deckTop,up);steel.quad(P(0,-HALF,-DECK),P(1,-HALF,-DECK),P(1,HALF,-DECK),P(0,HALF,-DECK),deckUnder,down);
  // Chords, handrail, one diagonal a bay leaning toward the middle of the span.
  for(const s of [-1,1]){const c=s*HALF;
   steel.beam(P(0,c,-CHORD/2),P(1,c,-CHORD/2),.14,CHORD,red);steel.beam(P(0,c,up0),P(1,c,up0),.13,.15,red);
   if(s<0||!lean){const f=k<4||k>8&&k<11;steel.beam(P(0,c,f?up0:0),P(1,c,f?0:up0),.07,.09,red);}
   steel.beam(P(0,c-s*.09,1.08),P(1,c-s*.09,1.08),.05,.05,rail);
  }
  steel.beam(P(0,0,up0),P(1,0,up0),.07,.07,red);
  // Under the deck: a cross beam in the middle of the bay and two stringers, all within the chords' depth.
  if(!lean){const m=(a+b)/2,zm=(za+zb)/2-DECK-.025;steel.beam(F(m,-HALF,zm),F(m,HALF,zm),.1,.05,red);}
  for(const c of [-.55,.55])steel.beam(P(0,c,-DECK-.035),P(1,c,-DECK-.035),.09,.07,red);
 }
 for(let k=0;k<=bays;k++){const a=station(k),z=rise(k);
  for(const s of [-1,1]){steel.beam(F(a,s*HALF,z-CHORD),F(a,s*HALF,z+up0),.12,.12,red,{side:east});steel.quad(F(a-.17,s*(HALF+.075),z-CHORD+.01),F(a+.17,s*(HALF+.075),z-CHORD+.01),F(a+.17,s*(HALF+.075),z+.2),F(a-.17,s*(HALF+.075),z+.2),grey,s<0?south:north);}
  steel.beam(F(a,-HALF,z+up0),F(a,HALF,z+up0),.1,.12,red);steel.beam(F(a,-HALF,z-DECK-.035),F(a,HALF,z-DECK-.035),.12,.07,red);
  // (the frames' knees, where the roof beam meets the uprights)
  if(!lean)for(const s of [-1,1])steel.beam(F(a,s*HALF,z+up0-.42),F(a,s*(HALF-.42),z+up0),.06,.06,red);
 }
 // ---------- North: the banner, closed from under the deck to the top but for the last bay (the way to the pit building's
 // terrace), its grey back, a white cap along its top. South: mesh, with the short banner tied to it.
 const nz=.1,low=-CHORD,high=up0+.14,uv=(a,h)=>[(station(NORTH_BAYS)-a)/(BAY*NORTH_BAYS),1-NORTH_ROW/SHEET[1]*(1-(h-low)/(high-low))];
 const face=(b,a0,a1,h0,h1,c,col,out,map)=>b.quad(F(a0,c,Z(a0)+h0),F(a1,c,Z(a1)+h0),F(a1,c,Z(a1)+h1),F(a0,c,Z(a0)+h1),col,out,map&&[map(a0,h0),map(a1,h0),map(a1,h1),map(a0,h1)]);
 const white=[1,1,1];
 for(let k=0;k<NORTH_BAYS;k++){
  const a=station(k),b=station(k+1);
  for(let i=0;i<2;i++)for(let j=0;j<2;j++)face(banner,lerp(a,b,i/2),lerp(a,b,(i+1)/2),lerp(low,high,j/2),lerp(low,high,(j+1)/2),HALF+nz,white,north,uv);
  face(steel,a,b,low,high,HALF+nz-.03,back,south);
  steel.beam(F(a,HALF+nz-.015,Z(a)+high+.04),F(b,HALF+nz-.015,Z(b)+high+.04),.26,.1,cap);
 }
 for(const a of [from,station(NORTH_BAYS)])steel.quad(F(a,HALF+nz-.03,Z(a)+low),F(a,HALF+nz,Z(a)+low),F(a,HALF+nz,Z(a)+high),F(a,HALF+nz-.03,Z(a)+high),cap,a===from?east.map(v=>-v):east);
 {const v0=(SHEET[1]-NORTH_ROW-4)/SHEET[1],a0=station(SOUTH[0]),a1=station(SOUTH[1]),w=Math.round((SOUTH[1]-SOUTH[0])*BAY/SOUTH_H*(SHEET[1]-NORTH_ROW-4))/SHEET[0],h0=.62,uvS=(a,h)=>[(a-a0)/(a1-a0)*w,(h-h0)/SOUTH_H*v0];
  for(let k=SOUTH[0];k<SOUTH[1];k++){const a=station(k),b=station(k+1);face(banner,a,b,h0,h0+SOUTH_H,-HALF-.1,white,south,uvS);face(steel,a,b,h0,h0+SOUTH_H,-HALF-.085,back,north);}}
 const wire=(a0,z0,a1,z1,c,h0,h1)=>{const l=Math.hypot(a1-a0,z1-z0);mesh.quad(F(a0,c,z0+h0),F(a1,c,z1+h0),F(a1,c,z1+h1),F(a0,c,z0+h1),white,null,[[a0,h0],[a0+l,h0],[a0+l,h1],[a0,h1]]);};
 for(let k=0;k<bays;k++){const a=station(k),b=station(k+1);wire(a,Z(a),b,Z(b),-HALF+.02,.05,up0);}
 // ---------- Stairs: a flight, a landing and a flight at each end; open steel treads between two stringers, rails and mesh.
 const foot={};
 for(const [name,list] of Object.entries(STAIRS)){
  const pts=list.map(([a,z])=>{const q=F(a,0,0);return [a,z===null?Z(a):z==='chao'?g(q[0],q[1])+.02:z];}),w=HALF-.12;foot[name]=pts.at(-1);
  for(let i=0;i+1<pts.length;i++){
   const [a0,z0]=pts[i],[a1,z1]=pts[i+1],dir=Math.sign(a1-a0),out=east.map(v=>v*dir);
   if(Math.abs(z1-z0)<.2){steel.quad(F(a0,-w,z0),F(a1,-w,z1),F(a1,w,z1),F(a0,w,z0),deckTop,up);steel.quad(F(a0,-w,z0-.06),F(a1,-w,z1-.06),F(a1,w,z1-.06),F(a0,w,z0-.06),deckUnder,down);}
   else{const n=Math.ceil((z0-z1)/.178),run=(a1-a0)/n,dz=(z0-z1)/n;
    for(let j=0;j<n;j++){const a=a0+run*j,z=z0-dz*(j+1);if(j<n-1)steel.quad(F(a-dir*.03,-w,z),F(a+run,-w,z),F(a+run,w,z),F(a-dir*.03,w,z),deckTop,up);if(!lean)steel.quad(F(a,-w,z),F(a,w,z),F(a,w,z+dz*.95),F(a,-w,z+dz*.95),deckUnder,out);}
    steel.quad(F(a0,-w,z0-.24),F(a1,-w,z1-.1),F(a1,w,z1-.1),F(a0,w,z0-.24),deckUnder,down);}
   for(const s of [-1,1]){const c=s*w;
    steel.beam(F(a0,c,z0-.1),F(a1,c,z1-.1),.07,.28,red);steel.beam(F(a0,c,z0+1.12),F(a1,c,z1+1.12),.06,.06,red);steel.beam(F(a0,c,z0+.6),F(a1,c,z1+.6),.04,.04,rail);
    const n=Math.max(1,Math.round(Math.abs(a1-a0)/1.5));for(let j=0;j<=n;j++)if(j||!i){const a=lerp(a0,a1,j/n),z=lerp(z0,z1,j/n);steel.beam(F(a,c,z-.05),F(a,c,z+1.12),.06,.06,red,{side:east});}
    wire(a0,z0,a1,z1,c-s*.02,.08,1.1);}
  }
  // The landing's own legs.
  for(const a of [pts[1][0],pts[2][0]])for(const s of [-1,1]){const q=F(a,s*(w-.1),0),b=g(q[0],q[1])-.3;steel.beam([q[0],q[1],b],[q[0],q[1],pts[1][1]-.06],.15,.15,grey,{side:east});}
  for(const s of [-1,1])steel.beam(F(pts[1][0],s*(w-.1),pts[1][1]-1.7),F(pts[2][0],s*(w-.1),pts[2][1]-.3),.06,.06,grey);
 }
 // ---------- Piers: two steel columns braced as a portal on a concrete base.
 const wallTop=(x,y)=>{let best=null,m=9;for(const w of data.pit?.walls??[])if(w.name==='Muro_boxes')for(const p of w.points){const d=(p[0]-x)**2+(p[1]-y)**2;if(d<m){m=d;best=p[2]+w.height;}}return best;};
 const piers=[];
 for(const {a,on,h} of PIERS){
  const z=Z(a)-CHORD,mid=F(a,0,0),plate=on==='muro'?wallTop(mid[0],mid[1]):null,feet=[];
  for(const s of [-1,1]){const c=s*(HALF-.12),q=F(a,c,0),base=plate??g(q[0],q[1]);feet.push([q[0],q[1],base]);
   const block=on==='muro'?.36:.5;steel.beam([q[0],q[1],base-.5],[q[0],q[1],base+h],block*2*.8,block*2*.8,concrete,{side:east,caps:true});
   steel.beam([q[0],q[1],base+h-.05],[q[0],q[1],z],.26,.3,grey,{side:east});steel.beam([q[0],q[1],base+h],[q[0],q[1],base+h+.05],.5,.5,grey,{side:east,caps:true});}
  steel.beam(F(a,-HALF,z-.14),F(a,HALF,z-.14),.26,.28,grey,{caps:true});
  const lo=Math.max(feet[0][2],feet[1][2])+h,n=2;for(let i=0;i<n;i++){const z0=lerp(lo+.5,z-.3,i/n),z1=lerp(lo+.5,z-.3,(i+1)/n),c=HALF-.12;steel.beam(F(a,-c,z0),F(a,c,z1),.07,.07,grey);steel.beam(F(a,c,z0),F(a,-c,z1),.07,.07,grey);if(i)steel.beam(F(a,-c,z0),F(a,c,z0),.09,.09,grey);}
  piers.push({a,on,x:mid[0],y:mid[1],feet:feet.map(f=>f.map(v=>+v.toFixed(2))),top:+z.toFixed(2)});
 }
 // ---------- The gallery to the pit building's terrace, from the last bay to the garage row's end wall.
 let gallery=null;
 if(data.pit){const p=data.pit,c=Object.fromEntries(p.columns.map((k,i)=>[k,i])),e=p.samples.reduce((b,q)=>Math.abs(q[c.s]-p.garages[1])<Math.abs(b[c.s]-p.garages[1])?q:b),a=lerp(station(NORTH_BAYS),to,.5),floor=e[c.z]+8.2;
  // The end wall runs along the station's own left vector: where the gallery's middle line meets it.
  const o=F(a,0,0),t=[e[c.tx],e[c.ty]],r=((e[c.x]-o[0])*t[0]+(e[c.y]-o[1])*t[1])/(north[0]*t[0]+north[1]*t[1]);
  if(r>HALF+.5&&r<14){const w=1.05,z0=Z(a),l=r-HALF+.12,Q=(u,v,h)=>add(F(a+v,HALF+u*l,lerp(z0,floor+.02,u)),[0,0,h]);
   steel.quad(Q(0,-w,0),Q(1,-w,0),Q(1,w,0),Q(0,w,0),deckTop,up);steel.quad(Q(0,-w,-.2),Q(1,-w,-.2),Q(1,w,-.2),Q(0,w,-.2),deckUnder,down);
   for(const s of [-1,1]){steel.beam(Q(0,s*w,-.1),Q(1,s*w,-.1),.1,.22,red);steel.beam(Q(0,s*w,1.12),Q(1,s*w,1.12),.06,.06,red);for(let j=0;j<=4;j++)steel.beam(Q(j/4,s*w,-.1),Q(j/4,s*w,1.12),.06,.06,red,{side:north});
    mesh.quad(Q(0,s*w,.05),Q(1,s*w,.05),Q(1,s*w,1.1),Q(0,s*w,1.1),white,null,[[0,.05],[l,.05],[l,1.1],[0,1.1]]);}
   gallery={a:+a.toFixed(2),length:+l.toFixed(2),floor:+floor.toFixed(2)};}}
 // ---------- Lamps: bulkheads under the roof beams, spotlights on arms over the north banner.
 const fixtures=[];
 for(const q of lamps){steel.beam(add(q,east,-.28),add(q,east,.28),.13,.07,dark,{caps:true});steel.quad(...[[-.24,-.05],[.24,-.05],[.24,.05],[-.24,.05]].map(([i,j])=>add(add(q,east,i),north,j).map((v,n)=>n===2?v-.04:v)),lin('#e9e6da'),down);fixtures.push({p:add(q,up,-.1),c:[1,.86,.62],i:.55,s:.13,on:.3,ph:hash(q[0],1)});}
 for(const a of arms){const z=Z(a)+high+.1,o=F(a,HALF+.1,z),e=F(a,HALF+1.15,z+.42);steel.beam(o,e,.05,.05,grey);steel.beam(add(e,east,-.2),add(e,east,.2),.2,.12,dark,{caps:true});fixtures.push({p:add(e,[0,0,-.08]),c:[1,.95,.84],i:.7,s:.12,on:.3,ph:hash(a,2)});}

 // ---------- The four draws.
 const steelMaterial=new THREE.MeshStandardMaterial({name:'Passarela_aco',vertexColors:true,roughness:.74,metalness:.12,lightMap:lightRamp(1,.86,.64),lightMapIntensity:0});
 const map=bannerTexture(lean||mobile?.5:1),bannerMaterial=new THREE.MeshStandardMaterial({name:'Passarela_lona',map,roughness:.62,metalness:0,lightMap:lightRamp(1,.95,.85),lightMapIntensity:0});
 const link=chainLinkMaterial();
 const parts=[steel.mesh('Passarela_estrutura',steelMaterial),banner.mesh('Passarela_faixas',bannerMaterial,{shadow:false,colors:false}),mesh.mesh('Passarela_alambrado',link,{shadow:false,colors:false})];
 parts[2].renderOrder=1;parts[2].onBeforeRender=renderer=>link.userData.onPass(renderer);root.add(...parts);
 const night=lightUniforms(),glow=nightLights(fixtures,night,{name:'Passarela_lampadas',minPx:1.4,floor:.3,fogKeep:.5});root.add(glow.mesh);root.updateMatrixWorld(true);
 // The cage as a plain hull, for the cameras.
 const hull=new MarkBatch();for(let k=0;k<bays;k+=3){const a=station(k),b=station(Math.min(bays,k+3)),c=HALF+.25,P=(q,s,h)=>F(q,s*c,Z(q)+h);
  for(const s of [-1,1])hull.quad(P(a,s,-.3),P(b,s,-.3),P(b,s,2.9),P(a,s,2.9),white,s<0?south:north);hull.quad(P(a,-1,-.3),P(b,-1,-.3),P(b,1,-.3),P(a,1,-.3),white,down);hull.quad(P(a,-1,2.9),P(b,-1,2.9),P(b,1,2.9),P(a,1,2.9),white,up);}
 const obstacle=hull.mesh('Passarela_obstaculo',new THREE.MeshBasicMaterial(),{shadow:false});obstacle.updateMatrixWorld(true);
 // No tree under it nor in its stairs' way.
 const clearings=[];for(let a=-6;a<=74;a+=8){const q=F(a,0,0);clearings.push({x:q[0],y:q[1],r:5});}
 // What a car or a person meets: the piers' footings, the landings' legs and the low end of each flight (a hand of steps he
 // would have to climb: the stairs are not for walking up).
 const solids=piers.flatMap(p=>p.feet.map(([x,y,z])=>({x,y,z,r:.4})));
 for(const list of Object.values(STAIRS)){const [,[l0],[l1,z1],[end]]=list,w=HALF-.12,q0=F(end,0,0),z0=g(q0[0],q0[1]);
  for(const a of [l0,l1])for(const s of [-1,1]){const q=F(a,s*(w-.1),0);solids.push({x:q[0],y:q[1],z:g(q[0],q[1]),r:.12});}
  for(let k=0;k<6;k++){const u=k/5,a=lerp(end,l1,u*Math.min(1,2/(z1-z0)));for(const c of [-1,0,1]){const q=F(a,c*(w-.35),0);solids.push({x:q[0],y:q[1],z:g(q[0],q[1]),r:.45});}}}
 const triangles=parts.reduce((s,m)=>s+m.geometry.attributes.position.count/3,0)+fixtures.length*2;
 let hour=0,wet=0;const light=()=>{shine(steelMaterial,hour,wet,.55*hour,.3);shine(bannerMaterial,hour,wet,.7*hour*hour,.5);};light();
 return {root,obstacles:[obstacle],solids,clearings,
  stats:{drawCalls:4,triangles,length:+(to-from).toFixed(1),deck:[+rise(0).toFixed(2),+rise(bays).toFixed(2)],piers,gallery,foot,textureMB:+(map.image.width*map.image.height*4*4/3/1048576).toFixed(1)},
  // 0 by day, .45 at dusk, 1 at night.
  setNight(level){hour=level;light();night.uNight.value=level;glow.mesh.visible=level>0;},
  setRain(wetness){wet=wetness;light();},
  update(dt){if(hour>0){night.uTime.value+=dt;night.uScreen.value=screenHalf(mobile);}}};
}
