import * as THREE from 'three';
import {placeOf} from './circuits.js';

// The land's own surfaces: photographed earth, dry grass and green grass (scripts/gerar_chao.py) packed as the three
// layers of one array texture, each round a known mean (its detail only), and the colours they take on each circuit.
// landscape.js draws the ground with them; verge-vegetation.js reads the same colours at the foot of each clump of
// grass, so the blades never stand out of the lawn they grow from.

// Metres a tile, and the mean each layer's channels were packed round (linear).
export const GROUND_TILE=2.7,GROUND_MEAN=.18;
const LAYERS=3,COLOR='chao_cor_v1.webp',RELIEF='chao_relevo_v1.jpg';

// The images are strips of square layers, one under the other. The colour's alpha takes the relief's height (one lookup
// gives both to the blend); rows go bottom up, as the other textures' (array textures are never flipped on upload).
function pixels(image,size){
 const canvas=document.createElement('canvas');canvas.width=size;canvas.height=size*LAYERS;
 const c=canvas.getContext('2d',{willReadFrequently:true});c.drawImage(image,0,0,size,size*LAYERS);
 const data=c.getImageData(0,0,size,size*LAYERS).data;canvas.width=canvas.height=1;return data;
}
function arrayTexture(data,size,format){
 const map=new THREE.DataArrayTexture(data,size,size,LAYERS);map.format=format;map.type=THREE.UnsignedByteType;
 map.wrapS=map.wrapT=THREE.RepeatWrapping;map.magFilter=THREE.LinearFilter;map.minFilter=THREE.LinearMipmapLinearFilter;map.generateMipmaps=true;map.needsUpdate=true;return map;
}
export function packGround(color,relief,size,small){
 const out=new Uint8Array(size*size*LAYERS*4),slope=new Uint8Array(small*small*LAYERS*2),ratio=small/size;
 for(let l=0;l<LAYERS;l++){
  for(let y=0;y<size;y++){
   const from=(l*size+size-1-y)*size*4,to=(l*size+y)*size*4,row=(l*small+Math.floor((size-1-y)*ratio))*small*4;
   for(let x=0;x<size;x++){const a=from+x*4,b=to+x*4;out[b]=color[a];out[b+1]=color[a+1];out[b+2]=color[a+2];out[b+3]=relief[row+Math.floor(x*ratio)*4+2];}
  }
  for(let y=0;y<small;y++){const from=(l*small+small-1-y)*small*4,to=(l*small+y)*small*2;for(let x=0;x<small;x++){slope[to+x*2]=relief[from+x*4];slope[to+x*2+1]=relief[from+x*4+1];}}
 }
 return {color:out,slope};
}
export async function loadGroundTextures(renderer){
 const loader=new THREE.ImageLoader(),[color,relief]=await Promise.all([COLOR,RELIEF].map(name=>loader.loadAsync(`./assets/texturas/${name}`)));
 const size=color.width,small=relief.width,packed=packGround(pixels(color,size),pixels(relief,small),size,small);
 const ground=arrayTexture(packed.color,size,THREE.RGBAFormat),slope=arrayTexture(packed.slope,small,THREE.RGFormat),anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
 ground.colorSpace=THREE.SRGBColorSpace;ground.name='Chao_cor';slope.name='Chao_relevo';ground.anisotropy=anisotropy;slope.anisotropy=Math.min(4,anisotropy);
 return {ground,slope};
}

// Each venue's land: its green grass, its dry grass and its earth (linear albedo), how lush the open fields (field, added
// to what the photograph shows) and the mown verges (mown: 1 dry, 2 green) stand, and how much of the photograph's light
// and dark the ground takes. Greens and straws read off daylight photographs of the autodromes; the earth is the region's
// (the red clay of Paraná and of the Planalto, the pale sand of the coast). data.meta.land overrides it.
export const GROUND_PROFILES=Object.freeze({
 interlagos:{green:[.074,.1,0.039],dry:[.168,.14,.076],soil:[.175,.128,.082],field:0.5,mown:1.88,photo:.55},
 curvelo:{green:[.082,.1,0.041],dry:[.185,.152,.084],soil:[.215,.125,.07],field:0.1,mown:1.6,photo:.4},
 goiania:{green:[.08,.098,0.039],dry:[.182,.15,.082],soil:[.215,.115,.064],field:0.3,mown:1.7,photo:.5},
 brasilia:{green:[.08,.098,0.039],dry:[.18,.146,.08],soil:[.22,.11,.06],field:0.32,mown:1.72,photo:.5},
 cascavel:{green:[.068,.096,0.037],dry:[.165,.138,.074],soil:[.155,.07,.043],field:0.65,mown:1.95,photo:.55},
 chapeco:{green:[.07,.098,0.038],dry:[.168,.14,.076],soil:[.165,.08,.05],field:0.65,mown:1.92,photo:.55},
 piracicaba:{green:[.074,.098,0.039],dry:[.172,.142,.078],soil:[.19,.112,.066],field:0.4,mown:1.75,photo:.5},
 guaratiba:{green:[.066,.096,0.038],dry:[.17,.146,.084],soil:[.225,.19,.135],field:0.6,mown:1.95,photo:.5},
 velocitta:{green:[.068,.098,0.038],dry:[.166,.138,.074],soil:[.19,.105,.06],field:0.55,mown:1.95,photo:.5},
 chapada:{green:[.074,.092,0.038],dry:[.175,.142,.077],soil:[.205,.12,.07],field:0.15,mown:1.5,photo:.55},
 floripa:{green:[.068,.1,0.039],dry:[.165,.142,.08],soil:[.2,.165,.115],field:0.6,mown:1.95,photo:.5},
 minhocao:{green:[.068,.095,0.039],dry:[.16,.138,.08],soil:[.165,.13,.092],field:0.55,mown:1.92,photo:.5},
 pampulha:{green:[.07,.098,0.039],dry:[.168,.14,.078],soil:[.2,.12,.074],field:0.5,mown:1.9,photo:.5}
});
export function groundProfile(data){return {...GROUND_PROFILES.interlagos,...(GROUND_PROFILES[placeOf(data?.meta?.id)]??{}),...(data?.meta?.land??{})};}

// The photograph's mean brightness (linear), so its light and dark count against its own exposure: the satellites' and
// the aerial surveys' differ twofold.
export function photoMean(texture){
 const image=texture?.image;if(!image?.width||typeof document==='undefined')return .11;
 const n=24,canvas=document.createElement('canvas');canvas.width=canvas.height=n;const c=canvas.getContext('2d',{willReadFrequently:true});c.imageSmoothingQuality='high';c.drawImage(image,0,0,n,n);
 const p=c.getImageData(0,0,n,n).data,linear=v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;};let sum=0;
 for(let i=0;i<p.length;i+=4)sum+=.2126*linear(p[i])+.7152*linear(p[i+1])+.0722*linear(p[i+2]);canvas.width=canvas.height=1;
 return Math.max(.02,sum/(n*n));
}
export function groundToneUniforms(profile,mean=.11){
 const v=a=>({value:new THREE.Vector3(...a)});
 return {landGreen:v(profile.green),landDry:v(profile.dry),landSoil:v(profile.soil),landTune:{value:new THREE.Vector4(profile.field,profile.mown,profile.photo,mean)}};
}
// Shared by the ground's fragments and the grass's vertices, after GROUND_NOISE_GLSL.
// landLush: 0 bare earth, 1 dry grass, 2 green grass, at a place w (world x, z), edge metres from the asphalt, from the
// photograph's own green (its gamma-space colour cs), in patches of some 50, 9 and 1 m. landTone: the mean colour of a
// ground that lush, with the photograph's light and dark (photo: linear) and the same patches.
export const GROUND_TONE_GLSL=`uniform vec3 landGreen,landDry,landSoil;uniform vec4 landTune;
vec3 landChain(float t){return t<1.0?mix(landSoil,landDry,t):mix(landDry,landGreen,min(t-1.0,1.0));}
float landGroomed(float edge){return 1.0-smoothstep(12.0,28.0,edge);}
float landLush(vec2 w,float edge,vec3 cs,vec4 broad,vec4 mid){
 float seen=smoothstep(-.1,.05,cs.g-cs.r);
 float t=mix(.62+landTune.x+seen*1.05,landTune.y,landGroomed(edge));
 return t+(broad.r-.5)*.95+(mid.r-.5)*.6;
}
// The ragged pattern the edges follow (0..1), and what wears the grass down beside the road: cars off the kerbs, in
// patches out to a few metres, and the asphalt's own edge, where earth and grit show in a strip of no regular width.
float landRagged(vec4 near,vec4 fine4,vec4 mid){return near.r*.5+fine4.r*.3+mid.b*.2;}
float landWear(float edge,float ragged,vec4 mid,vec4 near){
 float worn=(1.0-smoothstep(.2,2.8,edge-(ragged-.5)*2.6))*smoothstep(.3,.62,mid.a*.55+near.g*.45),verge=1.0-smoothstep(.02,.8,edge-(ragged-.4)*.9);
 return worn*1.15+verge*.85;
}
vec3 landTone(float t,float edge,float photo,vec4 broad,vec4 mid){
 float seen=mix(1.0,clamp(photo/landTune.w,.5,1.6),landTune.z*(1.0-.6*landGroomed(edge)));
 return landChain(clamp(t,0.0,2.0))*seen*(.86+.28*broad.g)*(.92+.16*mid.g);
}
`;
// The four fields' lookups at a place w: patches of 50, 9, 1.2 m and a hand's breadth.
export const LAND_BROAD='groundNoise4(w*.021+vec2(7.3,2.1))',LAND_MID='groundNoise4(w*.11+vec2(1.7,8.9))',LAND_NEAR='groundNoise4(w*.83+3.1)',LAND_FINE='groundNoise4(w*3.7+vec2(5.3,1.9))';
