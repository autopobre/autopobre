import * as THREE from 'three';
import {TOWER,TANKS} from './interlagos-marks-data.js';
import {canvasTexture} from './pit-textures.js';
import {lightUniforms,nightLights,screenHalf} from './sea-water.js';
import {MarkBatch,bounce,lightRamp,lin,noise,shine} from './interlagos-footbridge.js';

// The neighbourhood's water tower beside the climb out of Junção: outside the autódromo, 133 m from the lap at s 3,698, and
// right ahead of the car from s 3,400 to 3,560, so whoever climbs to the main straight steers by it. A light blue concrete
// column 3.4 m across opens at the top, over a collar, into a wide shallow cone 19.6 m across: the bowl, closed by a
// slightly rising roof of bare concrete, black with damp, with a small blue drum and a mast in its middle. Places, sizes and
// levels from the city's laser survey (interlagos-marks-data.js TOWER, TANKS), the cone's 5 m from an aerial picture (the
// laser only saw the roof). At its foot, two steel tanks 33 m across, dark blue under paler sheet roofs, with their green
// pipes, and three lower concrete reservoirs 47 m across. No company's mark: the column carries two plain white waves.
// The paint's streaks, the roofs' sheets and the damp are a small sheet of near-white detail over the vertex colours.
// Three draws: the tower, the yard (tanks, pipes, wall: out of sight from most of the lap, so on its own), the red lights.
const COLLAR=TOWER.rim-5,R0=1.7,R1=1.88;
// Places on the detail sheet, in pixels: x, y, width, height. Each is a picture of its own; none repeats. Plain: a corner
// the round roof leaves free.
const SHEET=[1024,512],AREA={sheet:[0,0,512,512],shaft:[512,0,512,168],cone:[512,168,512,88],roof:[512,256,256,256],slab:[768,256,256,256],plain:[512,256,16,16]};
const at=(name,u,v)=>{const [x,y,w,h]=AREA[name],m=1.5;return [(x+m+u*(w-2*m))/SHEET[0],1-(y+m+(1-v)*(h-2*m))/SHEET[1]];};
function detailTexture(){return canvasTexture((ctx,W,H)=>{
 let s=3698;const r=()=>(s=s*16807%2147483647)/2147483647,area=(name,paint)=>{const [x,y,w,h]=AREA[name];ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();ctx.translate(x,y);paint(w,h);ctx.restore();};
 const blot=(w,h,n,size,colors,alpha)=>{for(let i=0;i<n;i++){const x=r()*w,y=r()*h,q=size*(.3+r()),c=colors[Math.floor(r()*colors.length)],g=ctx.createRadialGradient(x,y,0,x,y,q);g.addColorStop(0,`rgba(${c},${alpha*(.4+r())})`);g.addColorStop(1,`rgba(${c},0)`);ctx.fillStyle=g;ctx.fillRect(x-q,y-q,2*q,2*q);}};
 const run=(x,y,w,len,c,a)=>{const g=ctx.createLinearGradient(0,y,0,y+len);g.addColorStop(0,`rgba(${c},${a})`);g.addColorStop(1,`rgba(${c},0)`);ctx.fillStyle=g;ctx.fillRect(x,y,w,len);};
 ctx.fillStyle='#e6e6e6';ctx.fillRect(0,0,W,H);
 // The steel roof: sheets in courses of uneven lengths, each its own shade, seams, damp in the low places.
 area('sheet',(w,h)=>{for(let y=0;y<h;y+=26)for(let x=-r()*120;x<w;){const l=70+r()*90,k=Math.round(212+r()*34);ctx.fillStyle=`rgb(${k-4},${k},${k+2})`;ctx.fillRect(x,y,l,26);ctx.fillStyle='rgba(40,56,76,.38)';ctx.fillRect(x,y,l,1.3);ctx.fillRect(x,y,1.3,26);x+=l;}
  blot(w,h,60,60,['60,74,92','245,248,250','92,96,92'],.16);for(let i=0;i<26;i++){ctx.strokeStyle=`rgba(236,240,242,${.1+r()*.16})`;ctx.lineWidth=.8+r()*1.6;ctx.beginPath();let x=r()*w,y=r()*h;ctx.moveTo(x,y);for(let k=0;k<4;k++)ctx.lineTo(x+=(r()-.5)*70,y+=(r()-.5)*70);ctx.stroke();}});
 // The column, once round and foot to collar: cast rings, pale runs, black runs from the top, splashed earth at the foot.
 area('shaft',(w,h)=>{ctx.fillStyle='#ececec';ctx.fillRect(0,0,w,h);for(let y=0;y<h;y+=14){ctx.fillStyle=`rgba(30,50,66,${.05+r()*.07})`;ctx.fillRect(0,y,w,1);}blot(w,h,70,46,['70,86,96','255,255,255'],.12);
  for(let i=0;i<120;i++)run(r()*w,0,1+r()*4,h*(.1+r()*r()*.6),r()<.6?'66,78,82':'250,250,246',.06+r()*.17);for(let i=0;i<60;i++)run(r()*w,r()*h,1+r()*3,h*(.1+r()*.3),'60,72,74',.07+r()*.1);
  const g=ctx.createLinearGradient(0,h*.86,0,h);g.addColorStop(0,'rgba(120,104,82,0)');g.addColorStop(1,'rgba(110,92,70,.42)');ctx.fillStyle=g;ctx.fillRect(0,0,w,h);});
 // The cone from below, rim (top) to collar: the joints of its form boards, damp running in from the rim's drip.
 area('cone',(w,h)=>{ctx.fillStyle='#efefef';ctx.fillRect(0,0,w,h);for(let i=0;i<32;i++){ctx.fillStyle=`rgba(24,46,64,${.13+r()*.1})`;ctx.fillRect(Math.round(i*w/32),0,1.4,h);ctx.fillStyle=`rgba(${r()<.5?'30,56,76':'255,255,255'},${r()*.07})`;ctx.fillRect(i*w/32,0,w/32,h);}
  for(let i=0;i<110;i++)run(r()*w,0,1+r()*5,h*(.1+r()*r()*.6),'74,84,86',.06+r()*.2);ctx.fillStyle='rgba(40,46,46,.4)';ctx.fillRect(0,0,w,3);});
 // The bowl's roof, seen from above: black damp, bleached patches and pale lines running out from the drum.
 area('roof',(w,h)=>{ctx.fillStyle='#b9b7b2';ctx.fillRect(0,0,w,h);blot(w,h,170,30,['34,33,32','52,50,48','226,224,218'],.42);ctx.translate(w/2,h/2);for(let i=0;i<64;i++){const a=r()*6.283,a0=30+r()*30,a1=a0+20+r()*70;ctx.strokeStyle=r()<.6?`rgba(236,234,228,${.12+r()*.34})`:`rgba(28,27,26,${.1+r()*.3})`;ctx.lineWidth=1+r()*4;ctx.beginPath();ctx.moveTo(Math.cos(a)*a0,Math.sin(a)*a0);ctx.lineTo(Math.cos(a+.05)*a1,Math.sin(a+.05)*a1);ctx.stroke();}});
 // The reservoirs' concrete roof: felt and patches between expansion joints.
 area('slab',(w,h)=>{ctx.fillStyle='#d2d0cb';ctx.fillRect(0,0,w,h);blot(w,h,120,36,['70,70,68','40,40,40','240,238,232'],.2);for(let i=0;i<16;i++){ctx.fillStyle=`rgba(40,40,40,${.15+r()*.3})`;ctx.fillRect(r()*w,r()*h,4+r()*12,3+r()*9);}ctx.fillStyle='rgba(236,234,228,.7)';for(const k of [.2,.4,.6,.8])ctx.fillRect(0,h*k,w,1.6);ctx.fillStyle='rgba(30,30,30,.35)';for(const k of [.25,.5,.75])ctx.fillRect(w*k,0,1.2,h);});
 area('plain',(w,h)=>{ctx.fillStyle='#f6f6f6';ctx.fillRect(0,0,w,h);});
},...SHEET);}

// The yard's low light-blue wall, from the corner by the street round to the reservoirs (the 2020 aerial photo).
const WALL_LINE=[[-501.1,567.8],[-488,560.9],[-469.5,557.8],[-448.7,557.8],[-442.1,582.4],[-437.4,607.9],[-428.6,639.5],[-420.9,679.6],[-415.5,698.1],[-407.8,728.9]];
// Trees off the bowl's sky: the few spots between it and the climb (s 3,300 to 3,700) where a crown would cover it, in any
// level's planting.
const SIGHT=[[-308,618.7,2],[-340,596.2,3],[-357.5,584.3,5],[-397.2,577.4,5],[-420.7,559.1,3],[-415.3,554.9,3],[-367.2,575.6,2],[-440,583.6,3],[-450.5,561,5],[-466.4,563.9,4],[-461.3,539.7,3],[-442.8,556.6,3]];

export function createWaterTower(data,{mobile=false,lean=false,ground}={}){
 const root=new THREE.Group();root.name='Caixa_dagua_Interlagos';
 const N=lean?28:mobile?36:56,{x:X,y:Y}=TOWER,g=(x,y,or)=>ground?.(x,y)??or,foot=g(X,Y,TOWER.ground);
 const blue=lin('#b2ddf2'),shade=lin('#a6d5ee'),concrete=lin('#a5a29b'),grey=lin('#6d7072'),white=lin('#eef1f2');
 // Night: floods at the foot throw their light up the column and into the cone. Day: the bounce matters here,
 // whoever climbs sees the shaded side, and pale paint in the shade is not dark.
 const flood=(p,n)=>{const h=(p[2]-foot)/(COLLAR-foot),r=Math.hypot(p[0]-X,p[1]-Y);if(p[2]>TOWER.rim-.05)return p[2]>TOWER.rim+.4?.1:.04;return h<1?.2+.62*Math.exp(-h*6)+.16*h*h:Math.max(.1,(.86-.092*(r-1.7))*Math.max(.3,-n[2]+.25));};
 const tower=new MarkBatch((p,n)=>[flood(p,n),bounce(n)],at('plain',.5,.5)),yard=new MarkBatch((p,n)=>[.012,.7*bounce(n)],at('plain',.5,.5));
 // A surface of revolution about (cx, cy): profile [[r, z], ...] walked from the axis' foot outward, smooth round and, unless
 // sharp, along the profile; uv(k, u, x, y) its place on the detail sheet.
 function lathe(b,cx,cy,profile,col,uv,{n=N,sharp=false,turn=0}={}){
  const seg=profile.slice(1).map((q,i)=>{const dr=q[0]-profile[i][0],dz=q[1]-profile[i][1],l=Math.hypot(dr,dz)||1;return [dz/l,-dr/l];}),norm=profile.map((_,i)=>{const a=seg[Math.max(0,i-1)],c=seg[Math.min(seg.length-1,i)],l=Math.hypot(a[0]+c[0],a[1]+c[1])||1;return [(a[0]+c[0])/l,(a[1]+c[1])/l];});
  for(let k=0;k+1<profile.length;k++)for(let i=0;i<n;i++){
   const V=(j,q)=>{const a=turn+(i+j)/n*2*Math.PI,[r,z]=profile[k+q],m=sharp?seg[k]:norm[k+q],c=Math.cos(a),s=Math.sin(a);return {p:[cx+c*r,cy+s*r,z],n:[c*m[0],s*m[0],m[1]],t:uv(k+q,(i+j)/n,c*r,s*r)};};
   const A=V(0,0),B=V(1,0),C=V(1,1),D=V(0,1);
   if(profile[k][0]>1e-6)b.tri(A.p,B.p,C.p,col,[A.t,B.t,C.t],[A.n,B.n,C.n]);if(profile[k+1][0]>1e-6)b.tri(A.p,C.p,D.p,col,[A.t,C.t,D.t],[A.n,C.n,D.n]);
  }}
 // ---------- The tower. Its paint gone chalky in broad patches, and a little darker each way from the sun's side.
 const tone=(c,k=.1)=>p=>{const v=1-k/2+k*noise(Math.atan2(p[1]-Y,p[0]-X)*2.2+7,p[2]*.16)+.03*Math.sin(p[2]*.7);return [c[0]*v,c[1]*v,c[2]*v];};
 const H=COLLAR-foot,rows=lean?4:7;
 lathe(tower,X,Y,Array.from({length:rows+1},(_,i)=>[R1+(R0-R1)*i/rows,i?foot+H*i/rows:foot-1.2]),tone(blue),(k,u)=>at('shaft',u,k/rows));
 // The collar's lip, the cone (a little belly in it), the thin rim with its drip.
 const lip=TOWER.rim-5.05;lathe(tower,X,Y,[[R0,lip-.75],[2.02,lip-.3],[2.16,lip-.05],[2.16,lip+.22],[1.98,lip+.34]],tone(blue,.06),(k,u)=>at('shaft',u,.96+k*.008));
 const cone=[[1.95,lip+.3],[3.2,lip+1.02],[4.9,lip+1.98],[6.7,lip+3.02],[8.4,lip+4.05],[9.45,lip+4.76],[TOWER.r-.05,TOWER.rim-.22]];
 lathe(tower,X,Y,cone,tone(shade,.08),(k,u)=>at('cone',u,(cone[k][0]-1.95)/(TOWER.r-2)));
 lathe(tower,X,Y,[[TOWER.r-.05,TOWER.rim-.22],[TOWER.r,TOWER.rim-.18],[TOWER.r,TOWER.rim],[TOWER.r-.12,TOWER.rim+.04]],tone(lin('#b9c4c6'),.3),(k,u)=>at('cone',u,.93),{sharp:true});
 const top=(k,u,x,y)=>at('roof',.5+x/TOWER.r*.495,.5+y/TOWER.r*.495);
 lathe(tower,X,Y,[[TOWER.r-.12,TOWER.rim+.04],[6.2,TOWER.rim+.46],[2.35,TOWER.crown-1]],concrete,top);
 // The drum with its dark openings, its lid, the ring of posts round it.
 lathe(tower,X,Y,[[2.35,TOWER.crown-1.05],[2.35,TOWER.crown-.12],[2.52,TOWER.crown-.12],[2.52,TOWER.crown],[0,TOWER.crown+.12]],tone(blue,.12),(k,u)=>at('shaft',u,.5+k*.05),{n:lean?16:24,sharp:true});
 for(let i=0;i<6;i++){const a=.3+i*Math.PI/3,c=Math.cos(a),s=Math.sin(a),q=(d,z)=>[X+c*2.37-s*d,Y+s*2.37+c*d,TOWER.crown+z];tower.quad(q(-.2,-.75),q(.2,-.75),q(.2,-.3),q(-.2,-.3),lin('#10202c'),[c,s,0]);}
 if(!lean){const n=14,ring=(i,z)=>{const a=i/n*2*Math.PI;return [X+Math.cos(a)*5.1,Y+Math.sin(a)*5.1,TOWER.rim+.55+z];};for(let i=0;i<n;i++){tower.beam(ring(i,0),ring(i,1.05),.06,.06,grey);tower.beam(ring(i,1.03),ring(i+1,1.03),.035,.035,grey);}}
 // The mast: four stages, thinner and paler as it climbs, two short arms of aerials.
 {const z0=TOWER.crown+.05,z1=TOWER.mast,L=z1-z0,orange=lin('#b9793c');for(let i=0;i<4;i++)tower.post([X,Y,z0+L*i/4],[X,Y,z0+L*(i+1)/4],.15-.028*i,.122-.028*i,6,i%2?white:orange);
  for(const [h,d] of [[.45,.7],[.68,.5]])tower.beam([X-d,Y+d*.4,z0+L*h],[X+d,Y-d*.4,z0+L*h],.05,.05,grey);
  if(!lean)for(let i=0;i<3;i++){const a=.6+i*2.094,o=[X+Math.cos(a)*2.2,Y+Math.sin(a)*2.2,TOWER.crown];tower.beam(o,[X,Y,z0+L*.55],.03,.03,grey);}}
 // The foot: the raised band with its cable, the door, the pump's box.
 lathe(tower,X,Y,[[R1-.02,foot+4.45],[R1+.07,foot+4.5],[R1+.07,foot+4.72],[R1-.03,foot+4.78]],tone(lin('#76b2d4')),(k,u)=>at('shaft',u,.14),{sharp:true,n:lean?18:N});
 {const a=2.5,c=Math.cos(a),s=Math.sin(a),r=R1+.02,q=(d,z)=>[X+c*r-s*d,Y+s*r+c*d,foot+z];tower.quad(q(-.45,.1),q(.45,.1),q(.45,2.15),q(-.45,2.15),lin('#2d6e9c'),[c,s,0]);tower.beam([X-c*2.6,Y-s*2.6,foot-.2],[X-c*2.6,Y-s*2.6,foot+1.5],.9,.7,blue,{caps:true});}
 // Two white waves round the column under the collar: bands of their own, a finger off the paint, sharp at any distance.
 {const n=lean?40:64,mid=foot+H*.86;for(const [dz,w,ph] of [[.55,1.5,0],[-1.5,.6,.35]])for(let i=0;i<n;i++){const V=(j,q)=>{const a=(i+j)/n*4*Math.PI,z=mid+dz+.62*Math.sin(a+ph)+q*w*(.7+.3*Math.cos(a+ph)),r=R1+(R0-R1)*(z-foot)/H+.025,c=Math.cos(a/2),s=Math.sin(a/2);return {p:[X+c*r,Y+s*r,z],n:[c,s,0]};},A=V(0,-.5),B=V(1,-.5),C=V(1,.5),D=V(0,.5);tower.quad(A.p,B.p,C.p,D.p,white,A.n,null,[A.n,B.n,C.n,D.n]);}}

 // ---------- The yard.
 const steelWall=lin('#1d4f92'),steelRoof=lin('#7fabd3'),cast=lin('#9b9992'),mirror=(u,k)=>{const t=(u*k)%2;return t>1?2-t:t;};
 TANKS.forEach(([x,y,r,gz,roof],i)=>{
  const steel=r<20,n=steel?(lean?32:64):(lean?28:52),base=Math.min(gz,g(x+r,y,gz),g(x-r,y,gz),g(x,y+r,gz),g(x,y-r,gz))-.6,c=Math.cos(i*2.1+.5),s=Math.sin(i*2.1+.5),dark=lin(['#8a8780','#a5a39c','#4b4842'][i-2]??'#8a8780');
  const edge=roof-(steel?.42:.1);
  lathe(yard,x,y,[[r,base],[r,edge]],steel?p=>{const v=.82+.3*noise(p[0]*.18+p[1]*.18,p[2]*.5);return steelWall.map(q=>q*v);}:cast,(k,u)=>at('shaft',mirror(u,3),k?.94:.3),{n,sharp:true});
  // Each roof takes the sheet turned its own way.
  lathe(yard,x,y,[[r+.06,edge-.12],[r+.06,edge+.06],[r*.55,roof+(steel?.02:0)],[0,roof+(steel?.28:.06)]],steel?steelRoof:dark,(k,u,px,py)=>{const q=r+.1,a=(px*c-py*s)/q,b=(px*s+py*c)/q;return at(steel?'sheet':'slab',.5+a*.49,.5+b*.49);},{n});
  if(steel){
   yard.post([x,y,roof],[x,y,roof+1],.32,.32,8,lin('#3f79b8'),true);yard.post([x,y,roof+1],[x+.5,y+.3,roof+1.25],.3,.2,8,lin('#3f79b8'),true);
   // Its pipes: up out of the ground beside the wall and over into it, a vent near the edge, the ladder's yellow rails.
   const green=lin('#6fb58a'),yellow=lin('#d9a63a');
   for(const a of i?[-.35,-.2,.5]:[-.55,-.4,1.1]){const C=Math.cos(a),S=Math.sin(a),q=(d,z)=>[x+C*d,y+S*d,z],b=g(x+C*(r+4),y+S*(r+4),gz);yard.post(q(r+4.2,b-.3),q(r+3.9,b+1.4),.3,.3,8,green);yard.post(q(r+3.9,b+1.4),q(r+.5,edge-1.2),.3,.3,8,green);yard.post(q(r+.5,edge-1.2),q(r-.2,edge-1.1),.3,.3,8,green);}
   const a0=i?1.9:4.2;for(let k=0;k<6;k++){const p=(j,z)=>[x+Math.cos(a0+j*.09)*(r-.3),y+Math.sin(a0+j*.09)*(r-.3),roof+z];yard.beam(p(k,-.4),p(k,.9),.06,.06,yellow);if(k<5)yard.beam(p(k,.88),p(k+1,.88),.05,.05,yellow);}
  }
 });
 // The wall, stepped along the ground.
 for(let i=0;i+1<WALL_LINE.length;i++){const a=WALL_LINE[i],b=WALL_LINE[i+1],l=Math.hypot(b[0]-a[0],b[1]-a[1]),n=Math.max(1,Math.round(l/8)),o=[(b[1]-a[1])/l,-(b[0]-a[0])/l,0];
  for(let k=0;k<n;k++){const P=t=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t],p=P(k/n),q=P((k+1)/n),z0=Math.min(g(...p,64),g(...q,64))-.4,z1=Math.max(g(...p,64),g(...q,64))+1.7,h=.09,V=(e,w,z)=>[e[0]+o[0]*w,e[1]+o[1]*w,z],col=tone(lin('#86bcd9'),.16);
   for(const w of [-h,h])yard.quad(V(p,w,z0),V(q,w,z0),V(q,w,z1),V(p,w,z1),col,w<0?o.map(v=>-v):o,[at('shaft',.1,.02),at('shaft',.35,.02),at('shaft',.35,.3),at('shaft',.1,.3)]);yard.quad(V(p,-h,z1),V(q,-h,z1),V(q,h,z1),V(p,h,z1),col,[0,0,1]);}}

 // ---------- The draws.
 const map=detailTexture(),paint=new THREE.MeshStandardMaterial({name:'Caixa_dagua_pintura',map,vertexColors:true,roughness:.7,metalness:0,lightMap:lightRamp(1,.95,.86),lightMapIntensity:0});
 const parts=[tower.mesh('Caixa_dagua_torre',paint),yard.mesh('Caixa_dagua_tanques',paint)];root.add(...parts);
 // The obstruction lights: one at the mast's tip, slow; two steady on the bowl's edge.
 const red=[1,.06,.03],fixtures=[{p:[X,Y,TOWER.mast+.1],c:red,i:2.4,s:.24,on:.3,ph:.1,blink:[2.6,.6]},{p:[X+7,Y-6.9,TOWER.rim+.35],c:red,i:.8,s:.13,on:.3,ph:.4},{p:[X-7,Y+6.9,TOWER.rim+.35],c:red,i:.8,s:.13,on:.3,ph:.7}];
 const night=lightUniforms(),glow=nightLights(fixtures,night,{name:'Caixa_dagua_luzes',minPx:2.2,floor:.4,fogKeep:.5});root.add(glow.mesh);root.updateMatrixWorld(true);

 // The column for the cameras, and the discs no tree stands in: the plot's tanks, the tower's foot, the climb's sight of it.
 const post=new MarkBatch();post.post([X,Y,foot-1],[X,Y,TOWER.rim],R1,R1,8,white);const obstacle=post.mesh('Caixa_dagua_obstaculo',new THREE.MeshBasicMaterial(),{shadow:false});obstacle.updateMatrixWorld(true);
 const clearings=[{x:X,y:Y,r:9},...TANKS.map(([x,y,r])=>({x,y,r:r+1.5})),...SIGHT.map(([x,y,r])=>({x,y,r}))];
 const count=m=>m.geometry.attributes.position.count/3,triangles=parts.map(count);
 let hour=0,wet=0;const light=()=>shine(paint,hour,wet,.34*hour,.62);light();
 // On foot: round the column and the tanks, and not through the plot's wall. (No car gets here.)
 const solids=[{x:X,y:Y,r:R1,walk:true},...TANKS.map(([x,y,r,,roof])=>({x,y,z:roof-9,h:8.6,r,walk:true})),...WALL_LINE.slice(1).map((q,i)=>({x:WALL_LINE[i][0],y:WALL_LINE[i][1],x2:q[0],y2:q[1],r:.1}))];
 return {root,obstacles:[obstacle],solids,clearings,
  stats:{drawCalls:3,triangles:triangles[0]+triangles[1]+fixtures.length*2,tower:triangles[0],yard:triangles[1],height:+(TOWER.rim-foot).toFixed(1),foot:+foot.toFixed(2),textureMB:+(map.image.width*map.image.height*4*4/3/1048576).toFixed(1)},
  // 0 by day, .45 at dusk, 1 at night.
  setNight(level){hour=level;light();night.uNight.value=level;glow.mesh.visible=level>0;},
  setRain(wetness){wet=wetness;light();},
  update(dt){if(hour>0){night.uTime.value+=dt;night.uScreen.value=screenHalf(mobile);}}};
}
