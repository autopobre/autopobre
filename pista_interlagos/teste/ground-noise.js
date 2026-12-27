import * as THREE from 'three';

// The smooth noise the ground's shaders read (the asphalt's track-surface.js, the land's landscape.js, the grass of the
// verges, the painted lines): four unrelated value noises in one small tile, in place of a noise worked out from sines
// at every pixel. A lookup costs a fraction of those (sixteen sines and their mixes for the four), the same field comes
// out on every graphics card, and with mip levels (groundNoise4) a field finer than a pixel goes to its mean by itself.
// The tile repeats every 64 cells: a kilometre or more for the broad fields, several metres for the finest, where another
// scale lies over it anyway. One texture for the whole session, shared by every circuit: it hangs from no material, so
// clearing a circuit never disposes it.
const CELLS=64,TEXELS=4,SIZE=CELLS*TEXELS;
let texture=null;
// The lattice's values (0..1) by channel, from a fixed seed.
function lattice(){let s=20261226;const out=new Float32Array(CELLS*CELLS*4);for(let i=0;i<out.length;i++){s=(Math.imul(s,1664525)+1013904223)>>>0;let h=s;h^=h>>>15;h=Math.imul(h,0x2c1b3c6d);h^=h>>>12;out[i]=(h>>>0)/4294967296;}return out;}
export function groundNoiseTexture(){
 if(texture)return texture;
 const grid=lattice(),data=new Uint8Array(SIZE*SIZE*4),ease=t=>t*t*(3-2*t);
 for(let j=0;j<SIZE;j++){
  const y=(j+.5)/TEXELS,j0=Math.floor(y),v=ease(y-j0),j1=(j0+1)%CELLS;
  for(let i=0;i<SIZE;i++){
   const x=(i+.5)/TEXELS,i0=Math.floor(x),u=ease(x-i0),i1=(i0+1)%CELLS,k=(j*SIZE+i)*4;
   for(let c=0;c<4;c++){
    const at=(a,b)=>grid[(b*CELLS+a)*4+c],low=at(i0,j0)+(at(i1,j0)-at(i0,j0))*u,high=at(i0,j1)+(at(i1,j1)-at(i0,j1))*u;
    data[k+c]=Math.round((low+(high-low)*v)*255);
   }
  }
 }
 texture=new THREE.DataTexture(data,SIZE,SIZE,THREE.RGBAFormat,THREE.UnsignedByteType);texture.name='Ruido_do_chao';
 texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.magFilter=THREE.LinearFilter;texture.minFilter=THREE.LinearMipmapLinearFilter;texture.generateMipmaps=true;texture.needsUpdate=true;
 return texture;
}
// groundNoise(p): one noise, p in cells, always the finest level (safe inside a branch or a loop: Direct3D runs both
// sides of a branch that holds a lookup with its own gradients). groundNoise4(p): all four, with mip levels, outside
// branches only (inside one, groundNoiseGrad with the gradients of p). The uniform: shader.uniforms.groundNoiseMap={value:groundNoiseTexture()}.
export const GROUND_NOISE_GLSL=`uniform sampler2D groundNoiseMap;
float groundNoise(vec2 p){return textureLod(groundNoiseMap,p*.015625,0.0).r;}
vec4 groundNoise4(vec2 p){return texture2D(groundNoiseMap,p*.015625);}
vec4 groundNoiseGrad(vec2 p,vec2 dx,vec2 dy){return textureGrad(groundNoiseMap,p*.015625,dx*.015625,dy*.015625);}
`;
// A tile laid eight ways: cos and sin of a turn that keeps it off any lattice (quarter turns would all share one), and an
// offset; picked by comparisons, no trig and no indexed array (ANGLE turns those into slow code).
export const TILE_VARIANTS=Array.from({length:8},(_,i)=>{const f=x=>x-Math.floor(x);return `vec4(${[Math.cos(i*2.39),Math.sin(i*2.39),f(Math.sin(3.1*(i+1))*43.7),f(Math.sin(7.3*(i+1))*43.7)].map(v=>v.toFixed(4)).join(',')})`;});
const V=TILE_VARIANTS;
export const TILE_VARIANT_GLSL=`vec4 tileVariant(float i){return i<4.0?(i<2.0?(i<1.0?${V[0]}:${V[1]}):(i<3.0?${V[2]}:${V[3]})):(i<6.0?(i<5.0?${V[4]}:${V[5]}):(i<7.0?${V[6]}:${V[7]}));}
`;
