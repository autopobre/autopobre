// The circuit's trees on screen (landscape.js plants them; tree-models.js builds them). Near the player's camera each tree
// is the built one, trunk, limbs and leaves; farther off, in every mirror, reflection and shadow, and wherever the level is
// a light one, it is a card with a picture of that same tree (six triangles, cut to its outline), taken here at loading from sixteen sides
// (eight round it, from the ground and from above) with its colour, normals and cut-out, so the card is lit by the sun, the
// headlights and the sky as the tree is, and changing one for the other hardly shows.
import * as THREE from 'three';
import {treeModels,formIndex,FORMS,SPECIES,KEEP,GROW} from './tree-models.js';

// high, near: how far (m, through the chase lens) a tree keeps all its leaves and stays a built one at all; atlas: the
// pictures' size (1: 128 texels across a crown); blend: the normals of two sides mixed as their colours are (else the
// nearer side's); grain: leaves drawn over a picture seen larger than it is; relief: the leaves' own normals.
export const TREE_QUALITY=Object.freeze({
 basico:{high:0,near:30,atlas:.75,blend:false,grain:true,relief:false},
 leve:{high:14,near:36,atlas:1,blend:true,grain:true,relief:false},
 completo:{high:45,near:78,atlas:1.25,blend:true,relief:true},
 denso:{high:58,near:100,atlas:1.25,blend:true,relief:true}});
// The trees' quality from the circuit's scenery level.
export const treeQuality=({lean=false,mobile=false,lod=130}={})=>lean?'basico':mobile?'leve':lod>=200?'denso':'completo';
const SIDES=8,LOW=4*Math.PI/180,HIGH=40*Math.PI/180,SPLIT=20*Math.PI/180,INSET=.94,LENS=Math.tan(29*Math.PI/180),LENS_MAX=4.2;
const BLOCK=600,CELL=40,TAU=Math.PI*2,fract=v=>v-Math.floor(v),clamp01=v=>Math.min(1,Math.max(0,v));
// The wind's bend at a crown's top, as a share of the tree's height.
const WIND=.011;
const RIDGED=1;

// --- Textures: loaded once (landscape.js loadTerrainTextures), kept for every circuit.
let device=null,loading=null;const sheets={leaf:{value:null},relief:{value:null},bark:{value:null}};
export function prepareTrees(renderer){
 device=renderer;
 return loading??=(async()=>{
  const loader=new THREE.TextureLoader(),[leaf,relief,bark]=await Promise.all(['folhagem_v1.webp','folhagem_nor_v1.webp','casca_v1.jpg'].map(f=>loader.loadAsync('./assets/texturas/'+f)));
  leaf.colorSpace=THREE.SRGBColorSpace;leaf.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());relief.anisotropy=2;
  // Three barks side by side in the file, each a layer of its own here, so they tile.
  const n=bark.image.height,canvas=document.createElement('canvas'),layers=Math.round(bark.image.width/n);canvas.width=bark.image.width;canvas.height=n;
  const pen=canvas.getContext('2d',{willReadFrequently:true});pen.drawImage(bark.image,0,0);const data=new Uint8Array(n*n*4*layers);
  for(let i=0;i<layers;i++)data.set(pen.getImageData(i*n,0,n,n).data,i*n*n*4);
  const array=new THREE.DataArrayTexture(data,n,n,layers);array.colorSpace=THREE.SRGBColorSpace;array.wrapS=array.wrapT=THREE.RepeatWrapping;array.minFilter=THREE.LinearMipmapLinearFilter;array.magFilter=THREE.LinearFilter;array.generateMipmaps=true;array.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());array.needsUpdate=true;bark.dispose();
  sheets.leaf.value=leaf;sheets.relief.value=relief;sheets.bark.value=array;
 })();
}

// The leaves a picture seen larger than it is lacks: leaves lying one over another, each its own size, way and tone, thicker
// and lighter in some masses than in others (cells of one size over the whole crown read as pebbles), that repeat every
// CELLS leaves. One read of it, and its own mipmaps fade it to nothing where the picture is small enough by itself. (Worked
// out for every pixel instead, it was half of what the cards cost on a weak GPU.) MEAN: its middle grey.
const GRAIN={cells:36,size:256,mean:.5,map:{value:null}};
export function leafScatter({cells,size}=GRAIN){
 const data=new Float32Array(size*size).fill(.18),px=size/cells,rand=(s=>()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;})(4711),jig=(i,j,n,k)=>fract(Math.sin((i%n)*127.1+(j%n)*311.7+k*74.7)*43758.5453);
 const field=(x,y,n,k)=>{const u=x*n,v=y*n,i=Math.floor(u),j=Math.floor(v),p=(u-i)**2*(3-2*(u-i)),q=(v-j)**2*(3-2*(v-j));return (jig(i,j,n,k)*(1-p)+jig(i+1,j,n,k)*p)*(1-q)+(jig(i,j+1,n,k)*(1-p)+jig(i+1,j+1,n,k)*p)*q;};
 for(let k=Math.round(cells*cells*1.9);k>0;k--){
  const x=rand(),y=rand(),mass=field(x,y,4,1)*.5+field(x,y,9,2)*.5,turn=field(x,y,8,3)*Math.PI*4+(rand()-.5)*1.6,c=Math.cos(turn),d=Math.sin(turn),long=px*(.55+.75*rand()**2+.25*mass),wide=long*(.34+.22*rand()),tone=clamp01(.3+.35*(mass-.3)+.55*(rand()-.3)*(.4+mass));
  if(rand()>.35+mass*1.1)continue;const r=Math.ceil(long),X=Math.floor(x*size),Y=Math.floor(y*size);
  for(let v=-r;v<=r;v++)for(let u=-r;u<=r;u++){const a=(u*c+v*d)/long,b=(v*c-u*d)/wide,q=a*a+b*b;if(q>=1)continue;const at=((Y+v+size)%size)*size+(X+u+size)%size;data[at]+=(tone*(1-.25*Math.max(0,b))-data[at])*Math.min(1,(1-q)*2.5);}
 }
 return Uint8Array.from(data,v=>Math.round(clamp01(v)*255));
}
export function leafGrain(){
 if(GRAIN.map.value)return GRAIN.map.value;
 const {size}=GRAIN,data=leafScatter();GRAIN.mean=data.reduce((s,v)=>s+v,0)/255/data.length;
 const t=new THREE.DataTexture(data,size,size,THREE.RedFormat);t.name='Arvores_graos';t.wrapS=t.wrapT=THREE.RepeatWrapping;t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;t.generateMipmaps=true;t.needsUpdate=true;return GRAIN.map.value=t;
}

// --- The pictures of the trees.
// Where each form's pictures go in the atlas (2048 texels wide at scale 1): the wide crowns a row each, sixteen pictures
// across (eight sides from the ground, eight from above); the slim ones two to a row; the shrubs in lower rows.
export function farLayout(scale=1){
 const S=v=>Math.round(v*scale),width=S(2048),cells=[];let y=0,slim=0;
 for(const f of FORMS){
  const tall=f.kind==='tall',w=S(tall?64:128),h=S(tall?200:f.species==='arbusto'?96:128);
  if(tall){cells.push({x:slim%2*width/2,y:null,w,h,row:Math.floor(slim/2)});slim++;}else{cells.push({x:0,y,w,h});y+=h;}
 }
 for(const c of cells)if(c.y===null)c.y=y+c.row*c.h;
 return {width,height:Math.max(...cells.map(c=>c.y+c.h)),cells};
}
const side=(k,high)=>{const a=k/SIDES*TAU,e=high?HIGH:LOW;return {c:Math.cos(a),s:Math.sin(a),se:Math.sin(e),ce:Math.cos(e)};};
// The card's four rows (-1 its foot, 1 its top): it follows the tree's outline, narrow at the trunk, since on a weak GPU
// the empty half of a rectangle costs about as much as the leaves.
const ROWS=[-1,-.3,.3,1];
// Half the width and height each form fills, seen from the ground and from above, round its middle (true proportions), and
// how much of that width its outline takes at each row (all eight sides together).
function farBounds(model,aspect){
 const p=model.high.attributes.position,middle=.48,half=[0,0,0,0];
 for(let i=0;i<p.count;i++){const x=p.getX(i)*aspect,y=p.getY(i)-middle,z=p.getZ(i)*aspect,r=Math.hypot(x,z);
  for(const [j,e] of [[0,LOW],[2,HIGH]]){half[j]=Math.max(half[j],r);half[j+1]=Math.max(half[j+1],Math.abs(y)*Math.cos(e)+r*Math.sin(e));}}
 const index=model.high.index.array,wide=[],u=new Float32Array(p.count),v=new Float32Array(p.count),band=t=>t<ROWS[1]?0:t<ROWS[2]?1:2;
 for(let j=0;j<2;j++){
  const most=[0,0,0];
  for(let k=0;k<SIDES;k++){
   const {c,s,se,ce}=side(k,j);
   for(let i=0;i<p.count;i++){const x=p.getX(i)*aspect,y=p.getY(i)-middle,z=p.getZ(i)*aspect;u[i]=(x*s-z*c)/half[j*2];v[i]=(y*ce-se*(x*c+z*s))/half[j*2+1];const b=band(v[i]);most[b]=Math.max(most[b],Math.abs(u[i]));}
   // (An edge from one band to another counts in both where it crosses.)
   for(let i=0;i<index.length;i++){
    const a=index[i],b=index[i%3===2?i-2:i+1],A=band(v[a]),B=band(v[b]);if(A>=B)continue;
    for(let q=A+1;q<=B;q++){const at=Math.abs(u[a]+(u[b]-u[a])*(ROWS[q]-v[a])/(v[b]-v[a]));most[q-1]=Math.max(most[q-1],at);most[q]=Math.max(most[q],at);}
   }
  }
  // (A little over, for the picture's smaller mipmaps.)
  wide.push([most[0],Math.max(most[0],most[1]),Math.max(most[1],most[2]),most[2]].map(w=>Math.min(1,w*1.05+.03)));
 }
 return {middle,half,wide};
}
const OVER=4;let pictures=null;
// again: the same pictures drawn once more into the same target (a video context lost and back: retakePictures).
function takePictures(renderer,scale,again=false){
 if(pictures?.scale===scale&&!again)return pictures;
 if(!again)pictures?.target.dispose();const started=performance.now(),models=treeModels(),layout=farLayout(scale),{width,height,cells}=layout,options={count:2,type:THREE.UnsignedByteType,depthBuffer:false,generateMipmaps:false};
 const target=again?pictures.target:new THREE.WebGLRenderTarget(width,height,options);
 for(const t of target.textures){t.generateMipmaps=false;t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;t.name='Arvores_retratos';}
 const cellsOut=[],halves=[],bodies=[],wides=[],bounds=models.map((m,i)=>farBounds(m,FORMS[i].aspect));
 cells.forEach((c,i)=>{cellsOut.push(new THREE.Vector4(c.x/width,c.y/height,c.w/width,c.h/height));halves.push(new THREE.Vector4(...bounds[i].half));bodies.push(new THREE.Vector2(bounds[i].middle,FORMS[i].aspect));for(const w of bounds[i].wide)wides.push(new THREE.Vector4(...w));});
 // Each form drawn OVER times as large, two rows of eight, then averaged down (premultiplied by its coverage, so the
 // smaller mipmaps stay exact and no background colour bleeds into the leaves' edges).
 const cw=Math.max(...cells.map(c=>c.w)),ch=Math.max(...cells.map(c=>c.h)),big=new THREE.WebGLRenderTarget(cw*OVER*SIDES,ch*OVER*2,{count:2,type:THREE.UnsignedByteType,depthBuffer:true,generateMipmaps:false,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter});
 const eye=new THREE.OrthographicCamera(),scene=new THREE.Scene(),views=new THREE.InstancedBufferGeometry(),mesh=new THREE.Mesh(views,new THREE.RawShaderMaterial({glslVersion:THREE.GLSL3,side:THREE.DoubleSide,uniforms:{leafMap:sheets.leaf,leafRelief:sheets.relief,barkMap:sheets.bark,body:{value:null},span:{value:new THREE.Vector4()}},
  vertexShader:`precision highp float;
in vec3 position;in vec4 normal,treeData,view;in vec2 treeUv;in vec4 slot;uniform vec2 body;out vec2 vUv;out vec3 vN;out vec3 vData;
void main(){
 vec3 m=vec3(position.x*body.y,position.y-body.x,position.z*body.y),D=vec3(view.w*view.x,view.z,view.w*view.y),U=vec3(-view.z*view.x,view.w,-view.z*view.y),R=vec3(view.y,0.0,-view.x);
 vUv=treeUv;vN=normalize(normal.xyz/vec3(body.y,1.0,body.y));vData=treeData.xyz;
 gl_Position=vec4(slot.xy+vec2(dot(m,R),dot(m,U))*slot.zw,-dot(m,D)*.5,1.0);
}`,
  fragmentShader:`precision highp float;precision highp sampler2DArray;
uniform sampler2D leafMap,leafRelief;uniform sampler2DArray barkMap;in vec2 vUv;in vec3 vN;in vec3 vData;layout(location=0) out vec4 colour;layout(location=1) out vec4 shape;
${LEAF_TONE}${BARK_TONE}
void main(){
 vec3 c;float leaf=0.0;
 if(vData.x<.1){
  vec4 t=texture(leafMap,vUv);float lod=log2(max(1.0,length(fwidth(vUv*vec2(2048.0,1536.0)))));
  if(t.a*(1.0+lod*.25)<.5)discard;c=leafTone(t.rgb,texture(leafRelief,vUv).b);leaf=1.0;
 }else c=barkTone(texture(barkMap,vec3(vUv,vData.x*3.0-.5)).rgb,vData.x*3.0);
 colour=vec4(sqrt(c*vData.y),1.0);shape=vec4(normalize(vN)*.5+.5,leaf);
}`}));
 mesh.frustumCulled=false;scene.add(mesh);
 const quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.RawShaderMaterial({glslVersion:THREE.GLSL3,depthTest:false,depthWrite:false,uniforms:{a:{value:big.textures[0]},b:{value:big.textures[1]},from:{value:new THREE.Vector4()},texel:{value:new THREE.Vector2(1/big.width,1/big.height)}},
  vertexShader:'precision highp float;in vec3 position;in vec2 uv;uniform vec4 from;out vec2 vUv;void main(){vUv=from.xy+uv*from.zw;gl_Position=vec4(position.xy,0.0,1.0);}',
  // (OVER 4: four taps between texels average sixteen.)
  fragmentShader:'precision highp float;uniform sampler2D a,b;uniform vec2 texel;in vec2 vUv;layout(location=0) out vec4 colour;layout(location=1) out vec4 shape;vec4 mean(sampler2D m){return .25*(texture(m,vUv+texel*vec2(1.0,1.0))+texture(m,vUv+texel*vec2(-1.0,1.0))+texture(m,vUv+texel*vec2(1.0,-1.0))+texture(m,vUv-texel));}void main(){colour=mean(a);shape=mean(b);}'}));
 quad.frustumCulled=false;const flat=new THREE.Scene();flat.add(quad);
 const before={target:renderer.getRenderTarget(),clear:renderer.getClearColor(new THREE.Color()),alpha:renderer.getClearAlpha(),auto:renderer.autoClear,shadows:renderer.shadowMap.autoUpdate};
 renderer.shadowMap.autoUpdate=false;renderer.setClearColor(0,0);renderer.autoClear=false;
 const viewData=new Float32Array(SIDES*2*4);for(let j=0;j<2;j++)for(let k=0;k<SIDES;k++){const v=side(k,j);viewData.set([v.c,v.s,v.se,v.ce],(j*SIDES+k)*4);}
 renderer.setRenderTarget(target);renderer.clear();
 models.forEach((model,i)=>{
  const c=cells[i],slots=new Float32Array(SIDES*2*4),{half}=bounds[i],geometry=new THREE.InstancedBufferGeometry();
  // Slots in the big picture (clip space): the ground row below, the one from above over it.
  for(let j=0;j<2;j++)for(let k=0;k<SIDES;k++)slots.set([(k+.5)*c.w*OVER/big.width*2-1,(j+.5)*c.h*OVER/big.height*2-1,c.w*OVER/big.width*INSET/half[j*2],c.h*OVER/big.height*INSET/half[j*2+1]],(j*SIDES+k)*4);
  for(const [name,a] of Object.entries(model.high.attributes))geometry.setAttribute(name,a);geometry.setIndex(model.high.index);geometry.instanceCount=SIDES*2;
  geometry.setAttribute('view',new THREE.InstancedBufferAttribute(viewData,4));geometry.setAttribute('slot',new THREE.InstancedBufferAttribute(slots,4));
  mesh.geometry=geometry;mesh.material.uniforms.body.value=bodies[i];mesh.material.uniformsNeedUpdate=true;
  renderer.setRenderTarget(big);renderer.clear();renderer.render(scene,eye);
  if(i===models.length-1)for(const t of target.textures)t.generateMipmaps=true;
  // The ground row, then the one from above to its right.
  for(let j=0;j<2;j++){
   const from=quad.material.uniforms.from.value;from.set(0,j*c.h*OVER/big.height,SIDES*c.w*OVER/big.width,c.h*OVER/big.height);quad.material.uniformsNeedUpdate=true;
   target.viewport.set(c.x+j*SIDES*c.w,c.y,SIDES*c.w,c.h);target.scissor.copy(target.viewport);target.scissorTest=true;renderer.setRenderTarget(target);renderer.render(flat,eye);
  }
  geometry.dispose();
 });
 renderer.setRenderTarget(before.target);renderer.setClearColor(before.clear,before.alpha);renderer.autoClear=before.auto;renderer.shadowMap.autoUpdate=before.shadows;
 big.dispose();mesh.material.dispose();quad.material.dispose();quad.geometry.dispose();
 return pictures={scale,target,layout,cells:cellsOut,halves,bodies,wides,ms:performance.now()-started};
}
export function retakePictures(){if(pictures&&device)takePictures(device,pictures.scale,true);}

// --- Shaders. What both the built trees and the cards share: how leaves take the light.
const TREE_LIGHT=`
float treeLeaf=0.0,treeOpen=1.0;
float treeNoise(){return fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));}
// Leaves: the light wraps round a crown (its surface is a thousand small ones), goes through them (yellower, most of all
// with the sun behind the tree) and glints a little on their wax. Bark: as any wood.
void RE_Direct_Tree(const in IncidentLight directLight,const in vec3 geometryPosition,const in vec3 geometryNormal,const in vec3 geometryViewDir,const in vec3 geometryClearcoatNormal,const in LambertMaterial material,inout ReflectedLight reflectedLight){
 float nl=dot(geometryNormal,directLight.direction),wrapped=clamp((nl+.28)/1.28,0.0,1.0),behind=max(dot(-geometryViewDir,directLight.direction),0.0);
 vec3 lit=material.diffuseColor*mix(max(nl,0.0),wrapped,treeLeaf);
 behind*=behind;lit+=material.diffuseColor*vec3(1.22,1.12,.45)*(treeLeaf*treeOpen*(.10+.85*behind*behind)*clamp(.62-.5*nl,0.0,1.0));
 #ifdef TREE_RELIEF
  // (Where a trunk turns from the sun its own roundness says so, not each ridge: the dark side would sparkle.)
  lit*=mix(smoothstep(.0,.3,dot(normalize(vNormal),directLight.direction)),1.0,treeLeaf);
  float gloss=max(dot(geometryNormal,normalize(directLight.direction+geometryViewDir)),0.0);gloss*=gloss;gloss*=gloss;gloss*=gloss;lit+=treeLeaf*treeOpen*.035*gloss*gloss*max(nl,0.0);
 #endif
 reflectedLight.directDiffuse+=lit*directLight.color*RECIPROCAL_PI;
}
#undef RE_Direct
#define RE_Direct RE_Direct_Tree
// The sky's light goes through leaves too: a crown's shade is green, not black.
void RE_IndirectDiffuse_Tree(const in vec3 irradiance,const in vec3 geometryPosition,const in vec3 geometryNormal,const in vec3 geometryViewDir,const in vec3 geometryClearcoatNormal,const in LambertMaterial material,inout ReflectedLight reflectedLight){
 reflectedLight.indirectDiffuse+=irradiance*RECIPROCAL_PI*material.diffuseColor*mix(vec3(1.0),vec3(1.3,1.32,1.1),treeLeaf);
}
#undef RE_IndirectDiffuse
#define RE_IndirectDiffuse RE_IndirectDiffuse_Tree`;
// The photographed greens are studio-bright and even: a crown's are deeper and a little greyer, and the gaps between the
// leaves of a spray dark (open: the spray's own light and shade, folhagem_nor_v1.webp).
const LEAF_TONE='vec3 leafTone(vec3 c,float open){float l=dot(c,vec3(.2126,.7152,.0722));return mix(vec3(l),c,.84)*mix(.2,1.06,open);}';
// (Green: a royal palm's shaft, coconuts. A palm's trunk is paler than a tree's.)
const BARK_TONE='vec3 barkTone(vec3 c,float kind){float l=dot(c,vec3(.2126,.7152,.0722));return kind>2.6&&kind<2.9?vec3(.105,.17,.045)*(.55+1.3*l):mix(vec3(l),c,.7)*(kind>2.9?.95:.68)+vec3(.066,.061,.054);}';
// The cut-out: with multisampling the edge is spread over a pixel and its samples (treeSoft: alpha to coverage), without
// it a plain cut.
const TREE_CUT=`uniform float treeSoft;
// How much of a pixel is left of a tree changing to (or from) its card: grain by grain, or by the pixel's samples.
float treeStay(float keep,float grain){return mix(step(grain,keep),clamp(keep*1.5-.25+(grain-.5)*.5,0.0,1.0),treeSoft);}`;
// The wind on a tree standing at root, h m tall: it leans and comes back, each one at its own moment, a gust crossing the
// wood now and then.
const TREE_WIND=`
uniform float landTime;
vec3 treeBend(vec3 root,float seed,float h){
 float gust=.55+.45*sin(landTime*.31-dot(root.xz,vec2(.021,.013))),phase=landTime*(.9+.5*seed)+seed*40.0;
 return vec3(.86,0.0,.5)*(h*${WIND}*gust*(.45+.55*sin(phase)))+vec3(-.5,0.0,.86)*(h*${(WIND*.4).toFixed(5)}*sin(phase*1.37+1.0));
}`;
const lambert=(name,build,options={})=>{const m=new THREE.MeshLambertMaterial({name,side:THREE.DoubleSide,alphaToCoverage:true,...options});m.onBeforeCompile=build;return m;};

function nearMaterial(uniforms,quality){
 const material=lambert('Arvores_perto',shader=>{
  Object.assign(shader.uniforms,uniforms,{leafMap:sheets.leaf,leafRelief:sheets.relief,barkMap:sheets.bark});
  shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
attribute vec3 treeBase;attribute vec2 treeUv;attribute vec4 treeData;uniform vec3 treeEye;uniform float treeNear,treeHigh;
varying vec2 vTreeUv;varying vec4 vTree;varying vec3 vTint;
${TREE_WIND}`).replace('#include <begin_vertex>',`
vec3 transformed=position;
#ifdef USE_INSTANCING
 vec3 treeRoot=instanceMatrix[3].xyz;float treeSeed=fract(sin(dot(treeRoot.xz,vec2(12.9898,78.233)))*43758.5453),treeFar=distance(treeEye,treeRoot);
 vTreeUv=treeUv;vTree=vec4(treeData.x*3.0,treeData.y,smoothstep(treeNear*.89,treeNear*.98,treeFar),treeSeed);vTint=instanceColor.rgb;
 if(treeData.x<.1&&treeData.w<.999){
  // Fewer, larger sprays as it recedes: the ones the low crown keeps grow while the others go, each in its turn.
  float t=smoothstep(treeHigh*.5,treeHigh,treeFar),rank=treeData.w,grow;
  if(rank<${KEEP.toFixed(3)})grow=mix(1.0,${GROW.toFixed(3)},t);else{float turn=(1.0-(rank-${KEEP.toFixed(3)})/${(1-KEEP).toFixed(3)})*.7;grow=1.0-smoothstep(turn,turn+.3,t);}
  // Giving way to its card, already drawn behind them, the sprays go one by one too (no grain over the picture).
  float leave=fract(rank*7.31)*.65;grow*=1.0-smoothstep(leave,leave+.35,vTree.z);vTree.z=0.0;
  transformed=treeBase+(position-treeBase)*grow;
 }
 // Its boughs stir on their own, the leaves at their tips faster.
 float stir=landTime*1.7+dot(treeBase,vec3(17.0,11.0,13.0))+treeSeed*50.0;
 transformed+=vec3(sin(stir),.5*sin(stir*1.31+2.0),cos(stir*.87))*(treeData.z*.0045)+vec3(sin(stir*3.7+position.x*60.0),0.0,cos(stir*3.1+position.z*60.0))*(treeData.z*.0014);
 vec3 bend=treeBend(treeRoot,treeSeed,length(instanceMatrix[1].xyz))*(transformed.y*transformed.y);
 transformed.x+=dot(bend,instanceMatrix[0].xyz)/dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz);transformed.z+=dot(bend,instanceMatrix[2].xyz)/dot(instanceMatrix[2].xyz,instanceMatrix[2].xyz);
#endif`);
  shader.fragmentShader=shader.fragmentShader.replace('#include <lights_lambert_pars_fragment>',`#include <lights_lambert_pars_fragment>
uniform sampler2D leafMap,leafRelief;uniform sampler2DArray barkMap;varying vec2 vTreeUv;varying vec4 vTree;varying vec3 vTint;vec3 treeSkin=vec3(0.0);
${TREE_CUT}${LEAF_TONE}${BARK_TONE}${TREE_LIGHT}`).replace('#include <map_fragment>',`
// (Trunks and fronds go in patches of their own grain: without multisampling the screen's would hatch them.)
// (The leaves are read before any branch: a plain read is much cheaper than one with its derivatives given.)
vec4 leafTexel=texture2D(leafMap,vTreeUv);vec3 leafShape=texture2D(leafRelief,vTreeUv).rgb;
float treeLeft=1.0;if(vTree.z>0.0){treeLeft=treeStay(1.0-vTree.z,mix(fract(sin(dot(floor(vTreeUv*(vTree.x<.5?96.0:9.0)),vec2(12.9898,78.233)))*43758.5453),treeNoise(),treeSoft));if(treeLeft<.04)discard;}
vec2 treePx=vTreeUv*vec2(2048.0,1536.0),treeDx=dFdx(vTreeUv),treeDy=dFdy(vTreeUv);
if(vTree.x<.5){
 // (The smaller mipmaps would thin the leaves out: their coverage is given back.)
 float leafLod=max(0.0,.5*log2(max(dot(treeDx,treeDx),dot(treeDy,treeDy))*3.2e6));
 float a=leafTexel.a*(1.0+leafLod*.28),edge=max(fwidth(a),.02);
 // (A spray seen edge-on would be a thin blade, its leaves smeared along it: it fades out.)
 vec3 facet=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));a*=smoothstep(.08,.46,abs(dot(facet,normalize(vViewPosition))));
 a=mix(step(.5,a),clamp((a-.5)/edge+.5,0.0,1.0),treeSoft)*treeLeft;if(a<.04)discard;
 treeSkin=leafShape;treeLeaf=1.0;treeOpen=treeSkin.b;
 diffuseColor=vec4(leafTone(leafTexel.rgb,treeOpen)*vTint*vTree.y,a);
}else{
 vec3 bark=textureGrad(barkMap,vec3(vTreeUv,vTree.x-.5),treeDx,treeDy).rgb;
 diffuseColor=vec4(barkTone(bark,vTree.x)*(vTree.y*(.8+.4*fract(vTree.w*53.1))),treeLeft);
}`).replace('#include <color_fragment>','').replace('#include <normal_fragment_begin>',`#include <normal_fragment_begin>
normal=normalize(vNormal);
#ifdef TREE_RELIEF
{
 // Each leaf turns the light its own way (its normal in the spray's frame, from the screen derivatives); the bark's ridges
 // from its own light and dark.
 vec3 px=dFdx(-vViewPosition),py=dFdy(-vViewPosition),qx=cross(py,normal),qy=cross(normal,px),T=qx*treeDx.x+qy*treeDy.x,B=qx*treeDx.y+qy*treeDy.y;float s=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-20));
 if(treeLeaf>.5){vec2 n=treeSkin.rg*2.0-1.0;normal=normalize(normal+(T*n.x+B*n.y)*(s*1.1));}
 else{float tone=dot(diffuseColor.rgb,vec3(.33));vec3 slope=(qx*dFdx(tone)+qy*dFdy(tone));float area=dot(px,qx);slope*=.009/(max(tone+.03,.03)*(area<0.0?min(area,-1e-9):max(area,1e-9)));
  // (Held back, and none at a limb's very edge, where the derivatives run wild and speckle the shade with sun.)
  normal=normalize(normal-slope*(min(1.0,.38/max(length(slope),1e-6))*smoothstep(.12,.5,abs(dot(normal,normalize(vViewPosition))))));}
}
#endif
nonPerturbedNormal=normal;`);
 });
 material.defines=quality.relief?{TREE_RELIEF:''}:{};material.customProgramCacheKey=()=>'arvores-perto-v7'+(quality.relief?'-r':'');
 return material;
}
// The card: its corners round the tree's middle, turned to the eye (or, in the shadow pass, to the sun), and where the two
// pictures nearest that side lie in the atlas.
const FAR_CARD=`
attribute float treeForm;uniform vec4 treeCell[${FORMS.length}],treeHalf[${FORMS.length}];uniform vec2 treeBody[${FORMS.length}];uniform vec4 treeWide[${FORMS.length*2}];
varying vec2 vFarA,vFarB;varying float vFarMix;
vec3 farCard(mat4 m,vec3 toEye,float seed){
 int f=int(treeForm+.5);vec2 body=treeBody[f];vec4 cell=treeCell[f];
 vec3 v=vec3(dot(m[0].xyz,toEye)/dot(m[0].xyz,m[0].xyz)*body.y,dot(m[1].xyz,toEye)/dot(m[1].xyz,m[1].xyz),dot(m[2].xyz,toEye)/dot(m[2].xyz,m[2].xyz)*body.y);
 float away=max(length(v.xz),1e-5);vec2 dir=v.xz/away;bool above=v.y>away*(${Math.tan(SPLIT).toFixed(4)}+.08*(seed-.5));
 float se=above?${Math.sin(HIGH).toFixed(5)}:${Math.sin(LOW).toFixed(5)},ce=above?${Math.cos(HIGH).toFixed(5)}:${Math.cos(LOW).toFixed(5)},turn=atan(dir.y,dir.x)*${(SIDES/TAU).toFixed(6)}+${SIDES}.0,k=floor(turn);
 // (position: across, up, and the row the outline's width is read at.)
 vec2 corner=vec2(position.x*treeWide[f*2+(above?1:0)][int(position.z+.5)],position.y),at=vec2(.5+corner*${(INSET/2).toFixed(4)}),half2=above?treeHalf[f].zw:treeHalf[f].xy;float row=above?${SIDES}.0:0.0;
 vFarA=cell.xy+cell.zw*(at+vec2(mod(k,${SIDES}.0)+row,0.0));vFarB=cell.xy+cell.zw*(at+vec2(mod(k+1.0,${SIDES}.0)+row,0.0));
 // A is the nearer side and vFarMix the other's share: over most of the turn where both are mixed whole, else in a short
 // stretch of it, so that a light level's card reads one side nearly always.
 #ifdef TREE_BLEND
  vFarMix=smoothstep(.22,.78,turn-k);
 #else
  vFarMix=smoothstep(.38,.62,turn-k);
 #endif
 if(vFarMix>.5){vec2 other=vFarA;vFarA=vFarB;vFarB=other;vFarMix=1.0-vFarMix;}
 vec2 p=corner*half2;vec3 q=vec3(0.0,body.x,0.0)+vec3(dir.y,0.0,-dir.x)*p.x+vec3(-se*dir.x,ce,-se*dir.y)*p.y;
 return vec3(q.x/body.y,q.y,q.z/body.y);
}`;
const FAR_SEED=`vec3 treeRoot=(modelMatrix*instanceMatrix[3]).xyz;float treeSeed=fract(sin(dot(treeRoot.xz,vec2(12.9898,78.233)))*43758.5453);`;
function farMaterial(uniforms,quality){
 if(quality.grain)leafGrain();
 const material=lambert('Arvores_longe',shader=>{
  Object.assign(shader.uniforms,uniforms,{leafGrain:GRAIN.map});
  shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
uniform vec3 treeEye;uniform float treeNear,treeAll;varying vec4 vFar;flat varying vec3 vFarX,vFarY,vFarZ;
#ifdef TREE_GRAIN
 uniform sampler2D farColour;varying vec2 vFarG;
#endif
${TREE_WIND}${FAR_CARD}`).replace('#include <begin_vertex>',`
vec3 transformed=vec3(0.0);
#ifdef USE_INSTANCING
 ${FAR_SEED}
 float treeFar=treeAll>.5?1.0:smoothstep(treeNear*.80,treeNear*.89,distance(treeEye,treeRoot)),treeTall=length(instanceMatrix[1].xyz);
 vFar=vec4(instanceColor.rgb,treeFar);vFarX=vFarY=vFarZ=vec3(0.0);vFarA=vFarB=vec2(0.0);vFarMix=0.0;
 #ifdef TREE_GRAIN
  vFarG=vec2(0.0);
 #endif
 // (A tree wholly built, or cleared away, has no card.)
 if(treeFar>0.0&&treeTall>1e-3){
  vec3 eye=-(viewMatrix[3].xyz*mat3(viewMatrix));transformed=farCard(instanceMatrix,eye-treeRoot-vec3(0.0,treeTall*.5,0.0),treeSeed);
  #ifdef TREE_GRAIN
   vFarG=mat2(.80,-.60,.60,.80)*(vFarA*vec2(textureSize(farColour,0)))*${(.8/GRAIN.cells).toFixed(5)}+treeSeed*7.0;
  #endif
  vec3 bend=treeBend(treeRoot,treeSeed,treeTall)*(transformed.y*abs(transformed.y));
  transformed.x+=dot(bend,instanceMatrix[0].xyz)/dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz);transformed.z+=dot(bend,instanceMatrix[2].xyz)/dot(instanceMatrix[2].xyz,instanceMatrix[2].xyz);
  // The picture's normals (the tree's own frame, true proportions) to the view's.
  float w=treeBody[int(treeForm+.5)].y;mat3 V=mat3(viewMatrix);
  vFarX=V*(instanceMatrix[0].xyz*(w/dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz)));vFarY=V*(instanceMatrix[1].xyz/dot(instanceMatrix[1].xyz,instanceMatrix[1].xyz));vFarZ=V*(instanceMatrix[2].xyz*(w/dot(instanceMatrix[2].xyz,instanceMatrix[2].xyz)));
 }
#endif`);
  shader.fragmentShader=shader.fragmentShader.replace('#include <lights_lambert_pars_fragment>',`#include <lights_lambert_pars_fragment>
uniform sampler2D farColour,farShape;varying vec2 vFarA,vFarB;varying float vFarMix;varying vec4 vFar;flat varying vec3 vFarX,vFarY,vFarZ;vec3 farNormal=vec3(0.0,0.0,1.0);

#ifdef TREE_GRAIN
 uniform sampler2D leafGrain;varying vec2 vFarG;
#endif
${TREE_CUT}${TREE_LIGHT}`).replace('#include <map_fragment>',`
// (It comes in clump by clump, in the picture's own grain: a screen's would hatch it.)
float farLeft=1.0;if(vFar.w<1.0){farLeft=treeStay(vFar.w,fract(sin(dot(floor(vFarA*vec2(textureSize(farColour,0))*.4),vec2(12.9898,78.233)))*43758.5453));if(farLeft<.04)discard;}
vec4 farC=texture2D(farColour,vFarA),farN;
#ifdef TREE_BLEND
 farC=mix(farC,texture2D(farColour,vFarB),vFarMix);if(farC.a<.02)discard;
 farN=mix(texture2D(farShape,vFarA),texture2D(farShape,vFarB),vFarMix);
#else
 float farOwn=farC.a;vec2 farDx=dFdx(vFarA),farDy=dFdy(vFarA);if(vFarMix>.004)farC=mix(farC,textureGrad(farColour,vFarB,farDx,farDy),vFarMix);if(farC.a<.12)discard;
 // (Where only the other side has leaves, they look up at the sky: no normal at all would be black.)
 farN=farOwn>.12?texture2D(farShape,vFarA)*(farC.a/farOwn):vec4(.5,.95,.5,1.0)*farC.a;
#endif
#ifdef TREE_GRAIN
 // Larger on screen than it is: leaves of their own, light on dark, over the crown and out of its edge.
 if(farN.a>.2*farC.a){float leaf=texture2D(leafGrain,vFarG,-.8).r-${GRAIN.mean.toFixed(4)};farC*=1.0+leaf*.8*step(.05,farC.a);farC.rgb*=1.0+leaf*.5;}
#endif
float farA=mix(step(.4,farC.a),clamp(farC.a*1.7-.2,0.0,1.0),treeSoft)*farLeft;if(farA<.04)discard;
float farK=1.0/max(farC.a,.02);vec3 farRgb=farC.rgb*farK;farN*=farK;treeLeaf=min(farN.a,1.0);treeOpen=.8;farNormal=farN.xyz*2.0-1.0;
diffuseColor=vec4(farRgb*farRgb*mix(vec3(1.0),vFar.rgb,treeLeaf),farA);`).replace('#include <color_fragment>','').replace('#include <normal_fragment_begin>',`#include <normal_fragment_begin>
normal=normalize(vFarX*farNormal.x+vFarY*farNormal.y+vFarZ*farNormal.z);nonPerturbedNormal=normal;`);
 });
 material.defines={...(quality.blend&&{TREE_BLEND:''}),...(quality.grain&&{TREE_GRAIN:''})};material.customProgramCacheKey=()=>'arvores-longe-v8'+(quality.blend?'-b':'')+(quality.grain?'-g':'');
 return material;
}
// Their shadows: the card turned to the sun, its crown pushed back into the shade side so the leaves in front of it stay
// lit (the built trees near the camera take the same card's shadow: it leans back more than their limbs do, or the two
// would run along each other and speckle the bark; along the sun's own ray, so the shadow on the ground stays; its foot
// a trunk's radius back too, or every trunk would be dark up to a line).
function shadowMaterial(uniforms){
 const material=new THREE.MeshDepthMaterial({name:'Arvores_sombra'});
 material.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,uniforms);
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\n'+TREE_WIND+FAR_CARD).replace('#include <begin_vertex>',`
vec3 transformed=vec3(0.0);
#ifdef USE_INSTANCING
 ${FAR_SEED}float treeTall=length(instanceMatrix[1].xyz);vFarA=vFarB=vec2(0.0);vFarMix=0.0;
 if(treeTall>1e-3){
  vec3 sunward=vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]);transformed=farCard(instanceMatrix,sunward,treeSeed);
  vec3 push=treeBend(treeRoot,treeSeed,treeTall)*(transformed.y*abs(transformed.y))-sunward*(treeTall*.08+min(length(instanceMatrix[0].xyz)*.85,treeTall*.8)*clamp(transformed.y,0.0,1.0));
  transformed+=vec3(dot(push,instanceMatrix[0].xyz)/dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz),dot(push,instanceMatrix[1].xyz)/dot(instanceMatrix[1].xyz,instanceMatrix[1].xyz),dot(push,instanceMatrix[2].xyz)/dot(instanceMatrix[2].xyz,instanceMatrix[2].xyz));
 }
#endif`);
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform sampler2D farColour;varying vec2 vFarA,vFarB;varying float vFarMix;').replace('#include <map_fragment>','if(mix(texture2D(farColour,vFarA).a,texture2D(farColour,vFarB).a,vFarMix)<.42)discard;');
 };
 material.customProgramCacheKey=()=>'arvores-sombra-v5';
 return material;
}

// One shrub on its own, for a planter that is not the landscape's (drift-arena-props.js): its leaves as plain geometry, 1
// tall and about 1.1 wide, and the material they take.
export function shrubGeometry(form=0){
 const {high}=treeModels()[formIndex('arbusto',form)],a=high.attributes,pick=[...high.index.array].filter((v,i,all)=>a.treeData.getX(all[i-i%3])<.1),out=new THREE.BufferGeometry(),take=(at,n)=>new THREE.BufferAttribute(new Float32Array(pick.flatMap(v=>Array.from({length:n},(_,k)=>at.getComponent(v,k)))),n);
 out.setAttribute('position',take(a.position,3));out.setAttribute('normal',take(a.normal,3));out.setAttribute('uv',take(a.treeUv,2));out.setAttribute('color',new THREE.BufferAttribute(new Float32Array(pick.flatMap(v=>{const s=a.treeData.getY(v);return [s,s,s];})),3));return out;
}
export function shrubMaterial(){
 const m=new THREE.MeshStandardMaterial({name:'Arbusto',map:sheets.leaf.value,color:sheets.leaf.value?0xc6c4b4:0x3f5f2a,vertexColors:true,alphaTest:.45,roughness:.9,side:THREE.DoubleSide});
 // (A leaf is lit by where it grows in the shrub, whichever of its faces is seen.)
 m.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal=normalize(vNormal);nonPerturbedNormal=normal;');};m.customProgramCacheKey=()=>'arbusto-v1';return m;
}

// --- The field.
const CARD=(()=>{const g=new THREE.BufferGeometry(),at=ROWS.flatMap((v,k)=>[-1,v,k,1,v,k]);g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(at),3));g.setAttribute('normal',new THREE.BufferAttribute(new Float32Array(at.map((_,i)=>i%3===2?1:0)),3));g.setIndex([0,1,2].flatMap(k=>[0,1,3,0,3,2].map(i=>i+k*2)));return g;})();
// How each tree differs from its model besides its size: a little wider one way than the other and a slight lean (less
// where the placement squeezed it slim). Kept
// inside what the placement leaves clear (landscape.js CROWN_REACH; testar_arvores_modelo.mjs adds them up).
export const TREE_SWAY=Object.freeze({stretch:{round:.07,tall:.03,palm:.05},lean:{round:.05,tall:.02,palm:.01}});
const M=new THREE.Matrix4(),Q=new THREE.Quaternion(),Q2=new THREE.Quaternion(),P=new THREE.Vector3(),S=new THREE.Vector3(),UP=new THREE.Vector3(0,1,0),AXIS=new THREE.Vector3();
const seedOf=(x,y,k)=>fract(Math.sin(x*12.9898+y*78.233+k*37.719)*43758.5453);
export function treeMatrix(item,out,own=true){
 const a=own?seedOf(item.x,item.y,1):.5,b=own?seedOf(item.x,item.y,2):0,c=own?seedOf(item.x,item.y,3):0,k=1+(a-.5)*2*TREE_SWAY.stretch[item.kind];
 Q.setFromAxisAngle(UP,item.turn);if(own&&!item.shrub){AXIS.set(Math.cos(b*TAU),0,Math.sin(b*TAU));Q.premultiply(Q2.setFromAxisAngle(AXIS,TREE_SWAY.lean[item.kind]*Math.sqrt(c)*Math.min(1,item.width/item.height/(item.kind==='round'?.9:.5))));}
 // (A palm its placement leans, [east, north] m at its top: a seafront's coconut palms reach for the open sky.)
 if(item.lean){const [e,n]=item.lean;AXIS.set(-n,0,-e);const l=AXIS.length();if(l>.01)Q.premultiply(Q2.setFromAxisAngle(AXIS.divideScalar(l),Math.atan(l/item.height)));}
 return out.compose(P.set(item.x,item.z,-item.y),Q,S.set(item.width*k,item.height,item.width/k));
}
// Which tree an item is: groves of one kind and another, a palm here and there among the eucalypts (more in a city).
export function speciesOf(item,noise,{palms=.07}={}){
 if(item.species)return item.species;const a=seedOf(item.x,item.y,5);
 if(item.shrub)return 'arbusto';if(item.ipe)return 'ipe';
 if(item.kind==='tall')return a<palms?'palmeira':'eucalipto';
 return noise(item.x/110+3.7,item.y/110-8.2)*.7+a*.45>.56?'folhosa':'sibipiruna';
}
// The placement's colours (landscape.js TREE_GREENS) as a tint on the photographed leaves, softened; the ipês' flowers,
// near white in the picture, take theirs whole.
const GREEN=[.087,.14,.046];
export function tintOf(item){const c=item.color;if(item.ipe)return c[2]>c[1]?[.70,.36,.56]:[1.0,.70,.09];const own=TONES[FORMS[item.form]?.species]??TONE;return c.map((v,k)=>Math.min(1.5,Math.max(.55,Math.pow(v/GREEN[k],.5)))*own[k]);}
const TONE=[.74,.70,.80],TONES={folhosa:[.64,.70,.86],palmeira:[.62,.70,.80],coqueiro:[.70,.72,.78],imperial:[.58,.68,.78],arbusto:[.62,.60,.74],eucalipto:[.80,.78,.82]};

export function createTreeField({quality='completo',noise,palms=.07,shadows=true,warm=null}){
 const Q0=TREE_QUALITY[quality],root=new THREE.Group(),near=new THREE.Group(),far=new THREE.Group();root.name='Vegetacao';near.name='Arvores';far.name='Arvores_longe';root.add(near,far);near.userData.live=true;
 const shots=device&&sheets.leaf.value?takePictures(device,Q0.atlas):null,models=treeModels(),stats={trees:0,near:0,high:0,blocks:0,bakeMs:shots?Math.round(shots.ms):0};
 const uniforms={landTime:{value:0},treeEye:{value:new THREE.Vector3(0,-1e5,0)},treeNear:{value:1},treeHigh:{value:1},treeAll:{value:0},treeSoft:{value:0},farColour:{value:shots?.target.textures[0]??null},farShape:{value:shots?.target.textures[1]??null},
  treeCell:{value:shots?.cells??FORMS.map(()=>new THREE.Vector4())},treeHalf:{value:shots?.halves??FORMS.map(()=>new THREE.Vector4(1,1,1,1))},treeBody:{value:shots?.bodies??FORMS.map(()=>new THREE.Vector2(.5,1))},treeWide:{value:shots?.wides??FORMS.flatMap(()=>[0,1].map(()=>new THREE.Vector4(1,1,1,1)))}};
 const nearSkin=nearMaterial(uniforms,Q0),farSkin=farMaterial(uniforms,Q0),shade=shadowMaterial(uniforms);
 let main=null,canvasSamples=null,dirty=true;
 // Before each draw: whether this pass is the player's own picture (else every tree is its card) and is multisampled.
 const pass=(renderer,camera)=>{const target=renderer.getRenderTarget();uniforms.treeAll.value=camera===main?0:1;
  uniforms.treeSoft.value=(target?target.samples:canvasSamples??=renderer.getContext().getContextAttributes()?.antialias?4:0)>0?1:0;};
 // The built trees: one mesh per form and detail, filled as the camera goes (look).
 const pools=models.flatMap((model,form)=>['high','low'].map(detail=>{
  const mesh=new THREE.InstancedMesh(model[detail],nearSkin,24);mesh.name='Arvores_perto_'+model.species;mesh.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(24*3),3);mesh.count=0;mesh.frustumCulled=false;mesh.castShadow=false;mesh.receiveShadow=true;mesh.renderOrder=.1;mesh.userData.live=true;
  const pool={mesh,form,detail,capacity:24,list:[],shown:0};mesh.onBeforeRender=(renderer,scene,camera)=>{pass(renderer,camera);mesh.count=camera===main?pool.shown:0;};near.add(mesh);return pool;
 }));
 const grow=(pool,n)=>{const {mesh}=pool;mesh.dispatchEvent({type:'dispose'});pool.capacity=Math.ceil(n*1.4);mesh.instanceMatrix=new THREE.InstancedBufferAttribute(new Float32Array(pool.capacity*16),16);mesh.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(pool.capacity*3),3);for(const a of [mesh.instanceMatrix,mesh.instanceColor])a.setUsage(THREE.DynamicDrawUsage);};
 // The cards: a mesh per BLOCK m, standing at the block's middle (so three.js draws the nearer blocks first).
 const blocks=new Map(),cells=new Map(),keep=new THREE.Matrix4();
 const build=block=>{
  if(block.mesh){far.remove(block.mesh);block.mesh.dispose();block.mesh.geometry.dispose();}
  const items=block.items,g=new THREE.BufferGeometry();for(const [k,a] of Object.entries(CARD.attributes))g.setAttribute(k,a);g.setIndex(CARD.index);
  // (Bounds of the unit tree the card shows, for the culling: landscape.js, perf-probe.js cullBoxes.)
  g.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,.5,0),.8);g.setAttribute('treeForm',new THREE.InstancedBufferAttribute(new Float32Array(items.map(i=>i.form)),1));
  const mesh=block.mesh=new THREE.InstancedMesh(g,farSkin,items.length);mesh.name='Arvores_longe_bloco';mesh.position.set(block.x,0,-block.y);mesh.updateMatrixWorld();mesh.customDepthMaterial=shade;mesh.castShadow=shadows&&!block.horizon;mesh.receiveShadow=false;mesh.renderOrder=.12;
  mesh.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(items.length*3),3);
  mesh.onBeforeRender=(renderer,scene,camera)=>pass(renderer,camera);
  items.forEach((item,i)=>{const t=item.tree;t.mesh=mesh;t.index=i;t.block=block;write(t);mesh.instanceColor.setXYZ(i,...t.tint);});
  mesh.computeBoundingSphere();far.add(mesh);if(warm&&mesh.castShadow)warm(mesh);
 };
 // A tree's matrix into its card (block frame).
 function write(t){keep.fromArray(t.matrix);keep.elements[12]-=t.block.x;keep.elements[14]+=t.block.y;t.mesh.setMatrixAt(t.index,keep);}
 // A block's cards drawn nearest first, so the depth test drops those behind before they are shaded: in the woods, on a
 // weak GPU, that is most of what they cost. One block a frame, again once the camera has gone some way.
 const far2=(t,x,y)=>(t.x-x)**2+(t.y-y)**2;
 const sort=(x,y)=>{
  let next=null,most=1;
  for(const b of blocks.values()){if(b.horizon||b.items.length<2)continue;const away=Math.max(0,Math.hypot(b.x-x,b.y-y)-BLOCK*.71);if(away>700)continue;const due=Math.hypot(b.sx-x,b.sy-y)/(25+away*.25);if(!(due<=most)){most=due;next=b;}}
  if(!next)return;const {mesh,items}=next,form=mesh.geometry.attributes.treeForm;next.sx=x;next.sy=y;
  items.sort((a,b)=>far2(a.tree,x,y)-far2(b.tree,x,y)).forEach((item,i)=>{const t=item.tree;t.index=i;write(t);mesh.instanceColor.setXYZ(i,...t.tint);form.setX(i,t.form);});
  mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=form.needsUpdate=true;stats.sorts=(stats.sorts??0)+1;
 };
 // What tree-contact.js and clearAround move a tree by: its matrix as the landscape composes it (treeMatrix without the
 // tree's own lean and stretch, put back here), or a zero one to take it away.
 const handle=item=>{const t=item.tree;return {index:0,mesh:{isTree:true,setMatrixAt(_,m){
   if(Math.abs(m.elements[5])+Math.abs(m.elements[0])+Math.abs(m.elements[4])<1e-6){t.gone=true;t.matrix.fill(0);t.matrix[12]=item.x;t.matrix[13]=item.z;t.matrix[14]=-item.y;t.matrix[15]=1;}
   else{t.fix??=new THREE.Matrix4().copy(treeMatrix(item,M,false)).invert().multiply(treeMatrix(item,new THREE.Matrix4()));M.multiplyMatrices(m,t.fix).toArray(t.matrix);}
   write(t);t.mesh.instanceMatrix.needsUpdate=true;dirty=true;},instanceMatrix:{needsUpdate:false},computeBoundingSphere(){}}};};
 // items: {x, y, z, height, width, turn, color, kind, shrub?, ipe?, species?, lean?}. horizon: scenery past the terrain, always cards.
 const add=(items,{horizon=false}={})=>{
  const touched=new Set(),size=horizon?1800:BLOCK;
  for(const item of items){
   const species=speciesOf(item,noise,{palms}),form=item.form=formIndex(species,Math.floor(seedOf(item.x,item.y,4)*SPECIES[species].forms));
   item.tree={matrix:new Float32Array(16),tint:tintOf(item),form,gone:false,mesh:null,index:0,block:null,fix:null,x:item.x,y:item.y,z:item.z,r:Math.max(item.height*.6,item.width*.7),h:item.height};treeMatrix(item,M).toArray(item.tree.matrix);
   const i=Math.floor(item.x/size),j=Math.floor(item.y/size),key=(horizon?'h':'')+i+':'+j;
   if(!blocks.has(key))blocks.set(key,{x:(i+.5)*size,y:(j+.5)*size,items:[],mesh:null,horizon,sx:NaN,sy:NaN});const block=blocks.get(key);block.items.push(item);touched.add(block);
   if(horizon)continue;
   const ck=Math.floor(item.x/CELL)*4096+Math.floor(item.y/CELL);if(!cells.has(ck))cells.set(ck,{trees:[],top:-1e9,low:1e9});const cell=cells.get(ck);cell.trees.push(item.tree);cell.top=Math.max(cell.top,item.z+item.height);cell.low=Math.min(cell.low,item.z);
   item.instance=handle(item);item.nearInstance=null;
  }
  for(const block of touched)build(block);
  stats.trees+=items.length;stats.blocks=blocks.size;dirty=true;return touched.size;
 };
 // The built trees round the camera: those its view holds (a little wider: this runs before the last touches to the camera)
 // within `near` metres, longer through a longer lens, each at its detail; nearest first, so they hide what is behind them.
 const seen=new THREE.Frustum(),view=new THREE.Matrix4(),eye=new THREE.Vector3(),ball=new THREE.Sphere(),was={x:1e9,y:0,z:0,q:new THREE.Quaternion(),fov:0,aspect:0},order=[];
 const look=camera=>{
  if(!camera?.isPerspectiveCamera)return;main=camera;camera.updateMatrixWorld();eye.setFromMatrixPosition(camera.matrixWorld);
  const zoom=Math.min(LENS_MAX,Math.max(.8,LENS/(Math.tan(camera.fov*Math.PI/360)/(camera.zoom||1)))),reach=Q0.near*zoom,high=Q0.high*zoom;
  sort(eye.x,-eye.z);uniforms.treeEye.value.copy(eye);uniforms.treeNear.value=reach;uniforms.treeHigh.value=Math.max(high,.001);
  Q2.setFromRotationMatrix(camera.matrixWorld);
  if(!dirty&&Math.hypot(eye.x-was.x,eye.y-was.y,eye.z-was.z)<.6&&Q2.angleTo(was.q)<.012&&Math.abs(camera.fov-was.fov)<.25&&camera.aspect===was.aspect)return;
  dirty=false;Object.assign(was,{x:eye.x,y:eye.y,z:eye.z,fov:camera.fov,aspect:camera.aspect});was.q.copy(Q2);
  seen.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  for(const pool of pools)pool.list.length=0;order.length=0;
  const ex=eye.x,ey=-eye.z,R=reach+2,i0=Math.floor((ex-R)/CELL),i1=Math.floor((ex+R)/CELL),j0=Math.floor((ey-R)/CELL),j1=Math.floor((ey+R)/CELL);
  for(let i=i0;i<=i1;i++)for(let j=j0;j<=j1;j++){
   const cell=cells.get(i*4096+j);if(!cell)continue;
   const cx=Math.max(i*CELL-ex,0,ex-(i+1)*CELL),cy=Math.max(j*CELL-ey,0,ey-(j+1)*CELL);if(cx*cx+cy*cy>R*R)continue;
   const tall=(cell.top-cell.low)/2;ball.center.set((i+.5)*CELL,(cell.top+cell.low)/2,-(j+.5)*CELL);ball.radius=Math.hypot(CELL*.71+6,tall)+3;if(!seen.intersectsSphere(ball))continue;
   for(const t of cell.trees){
    if(t.gone)continue;const d=Math.hypot(t.x-ex,t.y-ey,t.z-eye.y);if(d>R)continue;
    ball.center.set(t.x,t.z+t.h*.5,-t.y);ball.radius=t.r+3;if(!seen.intersectsSphere(ball))continue;t.d=d;order.push(t);
   }
  }
  order.sort((a,b)=>a.d-b.d);stats.near=order.length;stats.high=0;
  for(const t of order){const detail=t.d<high?0:1;stats.high+=1-detail;pools[t.form*2+detail].list.push(t);}
  for(const pool of pools){
   const {mesh,list}=pool,n=pool.shown=list.length;mesh.count=n;if(!n)continue;if(n>pool.capacity)grow(pool,n);
   const m=mesh.instanceMatrix,c=mesh.instanceColor;list.forEach((t,i)=>{m.array.set(t.matrix,i*16);c.array.set(t.tint,i*3);});
   for(const [a,k] of [[m,16],[c,3]]){a.clearUpdateRanges();a.addUpdateRange(0,n*k);a.needsUpdate=true;}
  }
 };
 return {root,add,look,stats,uniforms,quality,
  update(time){uniforms.landTime.value=time;},
  // (The pictures and the leaves stay for the next circuit.)
  dispose(){for(const m of [nearSkin,farSkin,shade])m.dispose();for(const pool of pools)pool.mesh.dispose();for(const b of blocks.values()){b.mesh?.dispose();b.mesh?.geometry.dispose();}}};
}
