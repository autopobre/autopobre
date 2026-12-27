import * as THREE from 'three';
import {weatherProfile} from './weather.js';

// Early-afternoon sun from the north-west (southern hemisphere), 45° high: bright and clean,
// shadows still long enough to model the terrain, behind the main grandstand so its roof keeps
// the crowd in the shade, and off to the side of the main straight, so the chase cameras see the
// cars lit from three quarters with their shadows beside them (not flat from behind).
export const SUN_DIRECTION=new THREE.Vector3(-.521,.707,-.478).normalize();
// The world's environment strength (scene.environmentIntensity); the cars' trim, which carries the cars' own map
// (three.js then ignores the scene's strength), keeps it too (car-finish.js TRIM_ENV).
export const WORLD_ENV=1;
// The world's lighting map's sky saturation by time of day (sky.js bake, weather.js times): the shade's skylight near
// grey by day (a cast shadow on asphalt about 25,27,31, the Forza shot's 13,15,18 but lighter), a little colour left at
// dusk, most of the night's moonlit blue. The dome, the fog and the cars' own map keep the sky's colours.
export const WORLD_FILL_SATURATION=Object.freeze({dia:.4,fim_de_tarde:.85,noite:.7});
// That map is also the mirror of every world material without a map of its own: the lakes, Floripa's sea and the pits'
// glass mirrored a grey sky. Those wear the sky's full colour instead (skyMirror: the same bake at full saturation, one
// map more while the fill is below 1, the world's own at night), at the scene's strength as before. (Not enumerable:
// a circuit's clean-up, main.js clearCircuit, disposes the textures it finds on the old materials, never the sky's.)
export const SKY_REFLECTION={texture:null,scene:null};
export function skyMirror(material){
 Object.defineProperties(material,{envMap:{get:()=>SKY_REFLECTION.texture,set(){},configurable:true,enumerable:false},
  envMapIntensity:{get:()=>SKY_REFLECTION.scene?.environmentIntensity??WORLD_ENV,set(){},configurable:true,enumerable:false}});
 return material;
}
// The dome is a photograph (weather.js SKIES, scripts/gerar_ceus.py: Poly Haven's CC0 skies): longitude across with the
// sun in the middle column, turned to where the race's sun stands. One read of it per pixel, where the clouds drawn by
// noise took six to fourteen octaves; those stay as the stand-in until the picture arrives (or never does).
// drift: the clouds slide with the wind, as a flat layer over the track seen in perspective (Completo and up).
const PHOTO_URL='./assets/ceu/',DRIFT=Object.freeze({reach:.3,pace:.0023,wind:[.8,.6]});
const SKY_DETAIL=Object.freeze({basico:{octaves:3,layers:1,drift:0},leve:{octaves:4,layers:1,drift:0},completo:{octaves:6,layers:2,drift:1},denso:{octaves:7,layers:2,drift:1}});
const detailFor=value=>SKY_DETAIL[typeof value==='boolean'?(value?'leve':'completo'):value]??SKY_DETAIL.completo;

const vertexShader=`
varying vec3 vDirection;
void main(){
 vDirection=position;
 // Rotation only: the dome is always centred on the camera and drawn at the far plane.
 vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.0);
 gl_Position=vec4(clip.xy,clip.w*.99999,clip.w);
}`;
const fragmentShader=`
uniform vec3 sunDirection,horizon,ground,airHorizon,airZenith,airGlow,cloudShade,cloudLit,cirrusTint,silverTint,disc,sunset,city,photoTint,photoLow;
uniform sampler2D photo;uniform vec2 drift;
uniform float time,cloudCover,environment,stars,band,fill,fillGain,discScale,photoOn,airPower;
varying vec3 vDirection;
float skyHash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float skyNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
 return mix(mix(skyHash(i),skyHash(i+vec2(1,0)),f.x),mix(skyHash(i+vec2(0,1)),skyHash(i+vec2(1,1)),f.x),f.y);}
float skyFbm(vec2 p){float value=0.0,amplitude=.5;for(int i=0;i<CLOUD_OCTAVES;i++){value+=amplitude*skyNoise(p);p=p*2.07+vec2(13.1,7.7);amplitude*=.5;}return value;}
float luma(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
// The clear air behind the clouds: horizon to zenith and the glow round the sun, fitted to the photograph
// (gerar_ceus.py clear_air, the same terms), so the stand-in's colours are the picture's.
vec3 clearAir(vec3 d){
 float mu=dot(d,sunDirection),toward=max(mu,0.0);toward*=toward;toward=toward*toward*toward*.14+.0063/pow(max(1.0-.94*mu,.065),1.35);
 return mix(airHorizon,airZenith,pow(clamp(d.y,0.0,1.0),airPower))+airGlow*toward;
}
// The photograph toward d (d.y over the horizon). No mipmaps and an explicit level: the seam opposite the sun has no
// derivatives to break, and the read may stand inside a branch.
vec3 skyPhoto(vec3 d){
 vec2 at=vec2(fract((atan(d.z,d.x)-atan(sunDirection.z,sunDirection.x))*.15915494+.5),1.0-asin(clamp(d.y,0.0,1.0))*.63661977);
 return textureLod(photo,at,0.0).rgb*mix(photoLow,photoTint,smoothstep(0.0,.55,d.y));
}
void main(){
 vec3 direction=normalize(vDirection);float h=direction.y,mu=dot(direction,sunDirection),towardSun=max(mu,0.0),transmission=1.0,gaps=1.0;
 vec3 color;
 if(photoOn>.5){
  color=horizon;
  if(h>0.0){
   #ifdef CLOUD_DRIFT
   // What stands over us by 'drift' heights of the cloud layer; the clear air's own gradient stays put: only what
   // the picture has over it (the clouds) moves.
   vec3 from=normalize(vec3(direction.x+drift.x*h,h,direction.z+drift.y*h));
   color=max(skyPhoto(from)+clearAir(direction)-clearAir(from),vec3(0.0));
   #else
   color=skyPhoto(direction);
   #endif
   // The disc shows where the picture is bright round it, not over a dark cloud in front of it.
   transmission=smoothstep(.28,.62,luma(color)/max(luma(photoTint),1e-4));
   gaps=smoothstep(.3,.62,1.0-color.r/max(color.b,1e-4));
   // The lowest degree goes into the fog's one colour, where the far hills end.
   color=mix(color,horizon,exp(-h*45.0)*.9);
  }
 }else{
  color=mix(clearAir(direction),horizon,exp(-max(h,0.0)*12.0)*.5);
  // Dusk: the band of orange over the horizon on the sun's side. Night: the city's sodium light, low all round.
  color+=sunset*pow(towardSun,2.5)*exp(-max(h,0.0)*7.0);
  color+=city*exp(-max(h,0.0)*9.0);
 }
 // A few thousand stars, fewer and fainter near the city's glow, in the clouds' gaps; they twinkle a little.
 if(stars>0.0&&h>0.0){
  vec3 cell=floor(direction*230.0),f=fract(direction*230.0)-.5;
  float r=fract(sin(dot(cell,vec3(12.9898,78.233,37.719)))*43758.5453);
  vec3 spot=vec3(fract(r*13.1),fract(r*71.7),fract(r*29.3))-.5;
  float star=step(.9925,r)*smoothstep(.2,.02,length(f-spot*.5));
  float bright=pow((r-.9925)/.0075,3.0)*2.2+.12;
  color+=vec3(.85,.9,1.0)*star*bright*stars*gaps*(.8+.2*sin(time*(1.3+r*3.0)+r*91.0))*smoothstep(.04,.3,h);
 }
 // environment: 0 the dome, 1 the world's lighting map, 2 the cars' own (the horizon band below).
 float world=min(environment,1.0);
 if(h<0.0)color=mix(horizon,ground,smoothstep(0.0,.18,-h)*world+smoothstep(0.0,.5,-h)*(1.0-world)*.35);
 if(h>0.0&&photoOn<.5){
  #if CLOUD_LAYERS > 1
  // Thin high-altitude cirrus: stretched, separate drift and very low opacity.
  // Only the detailed scenery profiles evaluate this extra layer.
  vec2 high=direction.xz/(h+.18)*vec2(1.5,6.0)+vec2(time*.0014,-time*.0007);
  float wisps=skyNoise(high)*.57+skyNoise(high*2.4+19.0)*.28+skyNoise(high*5.7)*.15;
  float cirrus=smoothstep(.53,.79,wisps)*smoothstep(.02,.25,h)*.23;
  color=mix(color,(vec3(.91,.94,1.0)+vec3(.19,.12,.045)*pow(towardSun,6.0))*cirrusTint,cirrus);
  #endif
  // Lower cumulus: independent broad masses, sun-facing rims and shaded interiors.
  // The offset density approximates light travelling through each cloud mass.
  vec2 uv=direction.xz/(h+.105)*1.55+vec2(time*.0032,time*.0013);
  float density=skyFbm(uv),towards=skyFbm(uv+sunDirection.xz*.16);
  float horizonFade=smoothstep(.012,.18,h);
  float cover=smoothstep(1.0-cloudCover,1.22-cloudCover,density)*horizonFade;
  float thickness=smoothstep(1.01-cloudCover,1.32-cloudCover,density);
  float lit=clamp(.67+(density-towards)*3.8-thickness*.13,.23,1.0);
  vec3 cloud=mix(cloudShade,cloudLit,lit);
  float silver=pow(towardSun,10.0)*(1.0-smoothstep(.3,.86,cover))*cover;
  cloud+=silverTint*(silver*1.7+pow(towardSun,5.0)*.14);
  // At night the cloud's underside takes the city's light.
  cloud+=city*.8*(1.0-lit*.5);
  color=mix(color,cloud,cover*.97);
  transmission=exp(-cover*7.0);
 }
 if(environment>1.5){
  // The cars' map only (carEnvironment): what glossy paint and chrome reflect round the horizon on any
  // circuit (the circuit's own picture, car-reflections.js, replaces it where the Gráficos tab asks); the
  // world's lighting map (stands, walls, water, glass) keeps the plain sky and ground. A dark tree line
  // with grandstand blocks over it, a pale wall at eye level, grey asphalt under it fading into the
  // verge: the horizon line that shapes a body, where a flat ground showed none. Noise read round a
  // circle so the band joins up behind the car; drawn over the low clouds, as trees and stands are.
  vec2 ring=normalize(direction.xz+vec2(1e-5,0.0));
  float trees=.03+.045*skyNoise(ring*7.0+3.1)+.015*skyNoise(ring*29.0+7.7),stands=step(.62,skyNoise(ring*3.0+11.0))*(.11+.04*skyNoise(ring*17.0));
  float top=max(trees,stands),wall=smoothstep(-.036,-.028,h)*(1.0-smoothstep(-.008,-.003,h));
  vec3 band=(stands>trees?mix(vec3(.07,.072,.08),vec3(.22,.22,.23),step(top-.012,h)):vec3(.03,.04,.028))*band;
  // Asphalt a little brighter than the shade's (the circuits' own captures read about .36 sunlit on the grid; a
  // uniform ground that bright greys a whole black body); a soft fill over the band, the bright low sky a flank's
  // shoulder catches.
  if(h<0.0)color=mix(mix(vec3(.18,.185,.19)*band,ground,smoothstep(.05,.45,-h)),vec3(.42,.42,.41)*band,wall);
  else color=mix(band,color*(1.0+.22*(1.0-smoothstep(.1,.35,h))),smoothstep(top-.003,top+.002,h));
 }
 // The world's lighting map: its sky's colour at 'fill' saturation (WORLD_FILL_SATURATION). That map is the shade's
 // whole light (a cast shadow on asphalt lit by the blue zenith alone came out 19,27,40: blue, where a camera, the sun
 // bouncing off the ground round it and a broadcast's white balance give a near grey).
 // fillGain: how much of it the shade gets (weather.js environment), apart from the scene's strength, which the
 // lakes' and the glass's mirrors share.
 if(environment>.5&&environment<1.5)color=mix(vec3(luma(color)),color,fill)*fillGain;
 // A cloud also occludes the solar disc; otherwise it glowed on top of dark clouds. The world's lighting
 // map keeps 10% of it; the cars' 30%: a glint in the paint beside the sun's own highlight, not a second sun.
 // discScale: the dome while the cars' reflection probe or the grid's picture capture it (CAPTURE_SUN).
 // A hard core three quarters of a degree across the middle in a soft glare: a plain 3° disc read as a white ball.
 float core=smoothstep(.99984,.99996,mu),glare=smoothstep(.9986,1.0,mu);
 color+=disc*(core+.16*glare*glare)*(environment>1.5?.3:(1.0-environment*.9)*discScale)*transmission;
 gl_FragColor=vec4(color,1.0);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 // Drawn straight to the screen (Simples), no film grain hides the steps of eight bits in a plain blue.
 #ifdef TONE_MAPPING
 gl_FragColor.rgb+=(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/255.0;
 #endif
}`;

// The photograph, decoded off the page's thread where the browser can (a 4096 px JPEG held the frame 30 ms). Its first
// row, the zenith, stays at v 0 (skyPhoto): not every browser turns a bitmap over when asked to.
async function loadPhoto(url){
 let texture;
 try{texture=new THREE.Texture(await new THREE.ImageBitmapLoader().setOptions({premultiplyAlpha:'none',colorSpaceConversion:'none'}).loadAsync(url));}
 catch{texture=await new THREE.TextureLoader().loadAsync(url);}
 texture.name='Ceu_foto';texture.flipY=false;texture.colorSpace=THREE.SRGBColorSpace;texture.wrapS=THREE.RepeatWrapping;texture.generateMipmaps=false;texture.minFilter=texture.magFilter=THREE.LinearFilter;texture.needsUpdate=true;
 return texture;
}

// photos: false leaves the drawn sky (no download). onPhoto(): the picture arrived and the lighting maps changed with it.
export function createSky(renderer,scene,{mobile=false,detail=mobile?'leve':'completo',photos=true,onPhoto=null}={}){
 const v3=value=>new THREE.Vector3(...value),first=weatherProfile();
 const uniforms={
  sunDirection:{value:SUN_DIRECTION.clone()},horizon:{value:v3(first.sky.horizon)},ground:{value:v3(first.sky.ground)},
  airHorizon:{value:v3([0,0,0])},airZenith:{value:v3([0,0,0])},airGlow:{value:v3([0,0,0])},airPower:{value:.5},
  photo:{value:null},photoOn:{value:0},photoTint:{value:v3([1,1,1])},photoLow:{value:v3([1,1,1])},drift:{value:new THREE.Vector2()},
  time:{value:0},cloudCover:{value:.47},environment:{value:0},cloudShade:{value:v3([0,0,0])},cloudLit:{value:v3([0,0,0])},cirrusTint:{value:v3([1,1,1])},
  silverTint:{value:v3([0,0,0])},disc:{value:v3([0,0,0])},sunset:{value:v3([0,0,0])},city:{value:v3([0,0,0])},stars:{value:0},band:{value:1},fill:{value:1},fillGain:{value:1},discScale:{value:1}
 };
 const quality=detailFor(detail),definesFor=q=>({CLOUD_OCTAVES:q.octaves,CLOUD_LAYERS:q.layers,...(q.drift?{CLOUD_DRIFT:''}:{})});
 const material=new THREE.ShaderMaterial({name:'Ceu_dinamico',uniforms,vertexShader,fragmentShader,side:THREE.BackSide,depthWrite:false,fog:false,defines:definesFor(quality)});
 const dome=new THREE.Mesh(new THREE.SphereGeometry(1,48,24),material);
 // Drawn after the opaque world (renderOrder 0), at the far plane: only the pixels nothing covers run it. First,
 // it shaded the whole screen and the ground then painted over most of it (a cheap notebook's video: 3 ms of 28).
 dome.name='Ceu';dome.frustumCulled=false;dome.renderOrder=.5;
 scene.add(dome);
 scene.background=null;
 scene.fog=new THREE.Fog(new THREE.Color(...first.fog.color),mobile?420:520,mobile?2400:3300);
 // Image-based lighting: reflections on paint, glass, rails and water come from the same sky. The maps share the
 // dome's uniforms (only 'environment' is their own), so a new weather draws them again with its own colours.
 const envScene=new THREE.Scene(),envMaterial=material.clone();envMaterial.uniforms={...uniforms,environment:{value:1}};envMaterial.defines={CLOUD_OCTAVES:4,CLOUD_LAYERS:2};
 envScene.add(new THREE.Mesh(dome.geometry,envMaterial));
 let environmentTarget=null,carTarget=null,mirrorTarget=null;
 // Kept between bakes: let go, its programs went with it, and every change of weather waited for the video driver to
 // build them again (up to a second with the page held, the race about to start).
 let pmrem=null;
 function bake(){
  pmrem??=new THREE.PMREMGenerator(renderer);
  envMaterial.uniforms.environment.value=1;const world=pmrem.fromScene(envScene,.025);
  // The mirrors' map (SKY_REFLECTION): the world's at full colour and strength, drawn only while its fill changes it.
  const fill=uniforms.fill.value,gain=uniforms.fillGain.value;let mirror=null;
  if(fill<1||gain!==1){uniforms.fill.value=uniforms.fillGain.value=1;mirror=pmrem.fromScene(envScene,.025);uniforms.fill.value=fill;uniforms.fillGain.value=gain;}
  // The cars' own map (car-reflections.js 'ceu' and its fallback): the same sky with the horizon band.
  envMaterial.uniforms.environment.value=2;const cars=pmrem.fromScene(envScene,.025);
  const old=[environmentTarget,carTarget,mirrorTarget];environmentTarget=world;carTarget=cars;mirrorTarget=mirror;
  // The world's sky light (the cars carry their own map and strength, car-finish.js): with the hemisphere
  // (main.js skyFill), about a fifth of the sun on open ground, so shade keeps its skylight.
  if(!scene.environment||scene.environment===old[0]?.texture)scene.environment=world.texture;
  SKY_REFLECTION.texture=(mirror??world).texture;SKY_REFLECTION.scene=scene;
  for(const t of old)t?.dispose();
 }
 // A weather's numbers on the uniforms.
 const tint=new THREE.Vector3(),low=new THREE.Vector3();
 function wear(profile){
  const k=profile.sky,u=uniforms,air=k.air;
  u.sunDirection.value.fromArray(profile.sun.direction).normalize();
  for(const name of ['horizon','ground','cloudShade','cloudLit','disc','sunset','city'])u[name].value.fromArray(k[name]);
  tint.fromArray(k.tint);u.airHorizon.value.fromArray(air.horizon).multiply(low.fromArray(k.low));u.airZenith.value.fromArray(air.zenith).multiply(tint);u.airGlow.value.fromArray(air.glow).multiply(tint);u.airPower.value=air.power;
  u.photoTint.value.fromArray(k.tint).multiplyScalar(k.scale);u.photoLow.value.fromArray(k.low).multiplyScalar(k.scale);
  u.cloudCover.value=k.cloudCover;u.cirrusTint.value.fromArray(k.cirrus);u.silverTint.value.fromArray(k.silver);
  u.stars.value=k.stars;u.band.value=k.band;u.fill.value=WORLD_FILL_SATURATION[profile.time]??1;u.fillGain.value=k.fillGain;
  scene.fog.color.setRGB(...profile.fog.color);
 }
 // The picture in use: one at a time (16 MB of video memory at 4096 px), the last one let go once the next is in.
 let hd=!mobile,wanted='',loading=null,gone=false;
 const fileOf=id=>`${id}_${hd?'4k':'2k'}`;
 function show(id){
  if(!photos||!id)return;const file=fileOf(id);if(file===wanted)return;wanted=file;
  if(uniforms.photo.value?.userData.file===file){uniforms.photoOn.value=1;loading=null;return;}
  // (the same sky in the other size keeps showing while its new size comes)
  uniforms.photoOn.value=uniforms.photo.value?.userData.id===id?uniforms.photoOn.value:0;
  const job=loading=loadPhoto(`${PHOTO_URL}${file}.jpg`).then(texture=>{
   if(gone||wanted!==file){texture.dispose();texture.image?.close?.();return;}
   // (the same sky in its other size, a level switched in the race: the lighting maps have it already)
   const old=uniforms.photo.value,same=old?.userData.id===id&&uniforms.photoOn.value===1;texture.userData={file,id};uniforms.photo.value=texture;uniforms.photoOn.value=1;old?.dispose();old?.image?.close?.();
   if(!same){bake();onPhoto?.();}
  },err=>{console.warn('sky.js: '+file,err);}).finally(()=>{if(loading===job)loading=null;});
 }
 wear(first);bake();scene.environmentIntensity=WORLD_ENV;
 const sky={
  dome,get environment(){return environmentTarget.texture;},get carEnvironment(){return carTarget.texture;},sunDirection:uniforms.sunDirection.value,
  weather:'dia',
  update(dt){const t=uniforms.time.value+=dt,s=DRIFT.reach*Math.sin(t*DRIFT.pace);uniforms.drift.value.set(DRIFT.wind[0]*s,DRIFT.wind[1]*s);},
  // The sun's disc on the dome as the cars' captures see it (car-reflections.js): 1 back for the main view.
  setCaptureSun(scale=1){uniforms.discScale.value=scale;},
  // The boolean API remains valid; scenery names also distinguish Básico and Ultra. hd: the 4096 px picture or the
  // 2048 px one (Baixo and phones); null leaves it.
  setDetail(value,large=null){
   const next=definesFor(detailFor(value));if(JSON.stringify(next)!==JSON.stringify(material.defines)){material.defines=next;material.needsUpdate=true;}
   if(large!==null&&large!==hd){hd=large;if(uniforms.photo.value||loading)show(sky.photo);}
  },
  photo:null,
  // Resolves when the picture asked for is in (or failed), or after `most` ms: a race waits for it while loading.
  ready:(most=6000)=>loading?Promise.race([loading,new Promise(done=>setTimeout(done,most))]):Promise.resolve(),
  // A weather (weather.js weatherProfile): the dome's picture and colours, the key light's direction (the moon at night),
  // the fog's colour, and both lighting maps drawn again. key: what the profile is ('dia/seco/dia_nuvens'...), nothing is
  // redrawn for the same. Returns true when the maps changed: the cars wearing the sky's old map must take the new one (main.js).
  setWeather(profile,key=`${profile.time}/${profile.rain}/${profile.sky.photo}`){
   if(key===sky.weather)return false;sky.weather=key;sky.photo=profile.sky.photo;
   wear(profile);show(sky.photo);bake();return true;
  },
  // The lighting maps drawn again (a video context lost and back: main.js).
  rebake(){pmrem?.dispose();pmrem=null;bake();},
  dispose(){gone=true;pmrem?.dispose();pmrem=null;scene.remove(dome);dome.geometry.dispose();material.dispose();envMaterial.dispose();uniforms.photo.value?.dispose();if(scene.environment===environmentTarget.texture)scene.environment=null;
   if(SKY_REFLECTION.scene===scene){SKY_REFLECTION.texture=null;SKY_REFLECTION.scene=null;}environmentTarget.dispose();carTarget.dispose();mirrorTarget?.dispose();},
  info:()=>({clouds:uniforms.cloudCover.value,cloudOctaves:material.defines.CLOUD_OCTAVES,cloudLayers:material.defines.CLOUD_LAYERS,photo:uniforms.photoOn.value?uniforms.photo.value?.userData.file??null:null,loading:!!loading,drift:uniforms.drift.value.toArray(),environment:!!scene.environment,fog:[scene.fog.near,scene.fog.far],weather:sky.weather.split('/',2).join('/'),stars:uniforms.stars.value})
 };
 return sky;
}
