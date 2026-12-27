import * as THREE from 'three';

// Where the sun's shadow map lies. One orthographic box along the sun follows the car; two things
// make it look better than its size. It leans toward what the camera sees (centred on the car, half
// of it shaded the road behind), and its centre moves in whole shadow texels in the light's own
// frame, so the edges of still shadows (trees, posts, the grandstand roof) stop crawling as the car
// drives. No DOM here: main.js placeSun moves the light, testar_luz.mjs checks the maths.
// How far the box leans, as a share of its half-size, and the room it always keeps round the car
// (the car, the rivals beside it and the road just behind for the cockpit mirror).
export const SHADOW_LEAN=.45,SHADOW_MARGIN=12;
// Easing of the lean (per second): a quick look round or a change of camera slides the box over
// a few frames instead of popping every shadow edge at once.
export const LEAN_RATE=3;
// The map's edge (out of 1, half its side) from where a shadow thins out, to nothing at the edge itself: three.js cuts it
// there, and a tree's shadow ended in a straight line across the grass that travelled with the car. In three's own chunk,
// so that everything the sun lights has it (before any material is compiled, as cinematic.js does with the film curve).
export const SHADOW_FADE=.87;
{const from='return mix( 1.0, shadow, shadowIntensity );',chunk=THREE.ShaderChunk.shadowmap_pars_fragment,at=chunk.indexOf(from);   // the first: PCF, the game's
 if(at>0)THREE.ShaderChunk.shadowmap_pars_fragment=`${chunk.slice(0,at)}vec2 fromCentre = abs( shadowCoord.xy - 0.5 ) * 2.0;
			return mix( 1.0, shadow, shadowIntensity * ( 1.0 - smoothstep( ${SHADOW_FADE.toFixed(2)}, 1.0, max( fromCentre.x, fromCentre.y ) ) ) );${chunk.slice(at+from.length)}`;}

// The axes of a shadow camera looking down -direction, as three's lookAt builds them (up +Y):
// x and y span the map, z runs toward the sun.
export function lightBasis(direction,basis={x:new THREE.Vector3(),y:new THREE.Vector3(),z:new THREE.Vector3()}){
 basis.z.copy(direction).normalize();basis.x.set(0,1,0).cross(basis.z);
 if(basis.x.lengthSq()<1e-12)basis.x.set(1,0,0);basis.x.normalize();basis.y.crossVectors(basis.z,basis.x);
 return basis;
}
// The lean for a camera looking along forward (any vector; only its horizontal part counts, null:
// none), for a box of ±reach metres: along the view as the light sees it, never past the margin.
export function shadowLean(forward,basis,reach,out=new THREE.Vector3()){
 out.set(0,0,0);if(!forward)return out;
 const h=Math.hypot(forward.x,forward.z);if(h<1e-6)return out;
 const fx=(forward.x*basis.x.x+forward.z*basis.x.z)/h,fy=(forward.x*basis.y.x+forward.z*basis.y.z)/h,len=Math.hypot(fx,fy);
 const k=Math.max(0,Math.min(SHADOW_LEAN*reach,reach-SHADOW_MARGIN));
 if(len<1e-6||k===0)return out;
 return out.copy(basis.x).multiplyScalar(fx/len*k).addScaledVector(basis.y,fy/len*k);
}
// A point moved to the nearest whole texel across the map (its depth along the sun is kept).
export function snapToTexels(point,basis,texel,out=new THREE.Vector3()){
 const a=Math.round(point.dot(basis.x)/texel)*texel,b=Math.round(point.dot(basis.y)/texel)*texel,c=point.dot(basis.z);
 return out.copy(basis.x).multiplyScalar(a).addScaledVector(basis.y,b).addScaledVector(basis.z,c);
}

// The sun's map kept from frame to frame (main.js holdSun). What stands still (trees, stands, walls, posts: most of the
// map's triangles) goes into a map drawn again only when its box has moved on, or `stale` says so. What moves by itself
// (`roots`: the cars, a city's traffic) is left out of it, and what is in `over` is drawn each frame over a copy of it.
// With nothing to draw over, the kept map is the light's own and most frames draw no shadow at all. three.js draws its
// shadow maps inside renderer.render, with no step in between: its shadowMap.render is wrapped here, and the copy takes
// the place of the clear before the cars. One colour byte a texel (three's own maps carry four, that nobody reads: a
// quarter of a gigabyte at 8192), so the second map costs the video memory little.
export class KeptShadow{
 constructor(renderer,light){
  const wipe=renderer.clear;
  Object.assign(this,{renderer,light,on:false,stale:true,roots:[],over:new THREE.Object3D(),still:null,live:null,copying:false,drawn:0,copies:0});
  this.over.children=[];this.only=[light];
  renderer.clear=(...what)=>{if(this.copying&&renderer.getRenderTarget()===this.live)this.copy();else wipe.apply(renderer,what);};
  this.attach();
 }
 // Its step in the renderer's shadow pass. Again after a lost video context (main.js): three.js makes another shadowMap
 // then, and what the kept map held is gone.
 attach(){
  const {renderer,light}=this,map=renderer.shadowMap,shown=[];this.stale=true;if(map===this.map)return;
  this.map=map;const draw=map.render;
  map.render=(lights,scene,camera)=>{
   if(!map.enabled||!map.autoUpdate&&!map.needsUpdate)return;
   const mine=lights.includes(light),pass=(which,what)=>{map.needsUpdate=true;draw.call(map,which,what,camera);};
   if(!mine||!this.on){if(mine){light.shadow.map=this.live??=this.target();this.stale=true;}draw.call(map,lights,scene,camera);return;}
   if(this.stale||!this.still){
    light.shadow.map=this.still??=this.target();this.roots.forEach((o,i)=>{shown[i]=o.visible;o.visible=false;});
    try{pass(this.only,scene);}finally{this.roots.forEach((o,i)=>{o.visible=shown[i];});}
    this.stale=false;this.drawn++;
   }
   if(this.over.children.length){
    light.shadow.map=this.live??=this.target();this.copying=true;
    try{pass(this.only,this.over);}finally{this.copying=false;}
    this.copies++;
   }else light.shadow.map=this.still;
   if(lights.length>1)pass(lights.filter(l=>l!==light),scene);
   map.needsUpdate=false;
  };
 }
 target(){
  const n=this.light.shadow.mapSize.x,t=new THREE.WebGLRenderTarget(n,n,{format:THREE.RedFormat,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter});
  t.texture.name='Sol_mapa_cor';const d=t.depthTexture=new THREE.DepthTexture(n,n,THREE.UnsignedIntType);d.name='Sol_mapa';d.compareFunction=THREE.LessEqualCompare;d.minFilter=d.magFilter=THREE.LinearFilter;return t;
 }
 // (the renderer has just bound the live map, for reading and drawing alike: left so)
 copy(){
  const gl=this.renderer.getContext(),buffer=t=>this.renderer.properties.get(t).__webglFramebuffer,n=this.light.shadow.mapSize.x;
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER,buffer(this.still));gl.blitFramebuffer(0,0,n,n,0,0,n,n,gl.DEPTH_BUFFER_BIT,gl.NEAREST);gl.bindFramebuffer(gl.READ_FRAMEBUFFER,buffer(this.live));
 }
 // Both maps in the video memory while the game loads (main.js), not at the first frames of the race.
 prepare(){if(this.renderer.shadowMap.enabled)for(const k of ['still','live'])this.renderer.initRenderTarget(this[k]??=this.target());}
 info(){return {on:this.on,drawn:this.drawn,copies:this.copies,moving:this.roots.length,over:this.over.children.length};}
 // Another size, or no shadows: the maps go, made again when next drawn.
 dispose(){for(const k of ['still','live']){this[k]?.dispose();this[k]=null;}this.light.shadow.map=null;this.stale=true;}
}

const OFF=new THREE.Vector2(),FROM=new THREE.Vector3();
// The light's target for the followed car: the eased lean, then the texel snap. place() returns the
// centre (the sun goes 'distance' metres up the sun direction from it).
export class SunPlacement{
 constructor(direction,{distance=140}={}){
  this.direction=direction.clone().normalize();this.distance=distance;this.basis=lightBasis(this.direction);
  this.lean=new THREE.Vector3();this.wanted=new THREE.Vector3();this.centre=new THREE.Vector3();this.raw=new THREE.Vector3();this.texel=0;this.moved=true;
 }
 // Another key light (the weather's: a low sun at dusk, the moon at night): its frame, and the lean starts afresh.
 setDirection(direction){this.direction.copy(direction).normalize();lightBasis(this.direction,this.basis);this.lean.set(0,0,0);this.texel=0;}
 // p: the car; forward: where the camera looks (null: centred); reach: half-size of the box in
 // metres; size: map texels; dt: seconds since the last call (1 or more: no easing).
 // hold: a map drawn once and kept (main.js holdSun): the box stays where it is until its place would be that many
 // metres off. moved: whether this call changed it.
 place(p,forward,{reach,size,dt=1,hold=0}){
  shadowLean(forward,this.basis,reach,this.wanted);
  this.lean.lerp(this.wanted,dt>=1?1:1-Math.exp(-Math.max(dt,0)*LEAN_RATE));
  const texel=2*reach/size;this.raw.copy(p).add(this.lean);
  if(hold&&this.texel===texel&&this.offset(this.raw,OFF).length()<hold){this.moved=false;return this.centre;}
  this.texel=texel;this.moved=true;return snapToTexels(this.raw,this.basis,texel,this.centre);
 }
 // Light-space offset of a point from the box centre, in metres (|x|,|y| <= reach: inside the map).
 offset(point,out=new THREE.Vector2()){const d=FROM.copy(point).sub(this.centre);return out.set(d.dot(this.basis.x),d.dot(this.basis.y));}
 info(){return {centre:this.centre.toArray(),lean:this.lean.toArray(),texel:this.texel};}
}
