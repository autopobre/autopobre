import {BodyShop,BODIES,BROKEN,DentPart,carBlow,dentParts,hardPoints,skinPoints,straightened} from './car-dents.js';
// The bodywork of the race's cars (car-dents.js): who hit what comes from the simulation (physics.js noteBlow: walls,
// posts, the ground in a roll; race-field.js: car against car), and each car's drawings are told to dent, the player's
// first. New for every race and every restart; R, back to the track, leaves the car as it is; Box 99 beats it straight.
//  - the player's car: its live model and the joined one (car-batch.js), whichever the camera is on first;
//  - a rival: its close model, its middle one and the distant one (immersive-visuals.js), dented as they come;
//  - the lit lamps and their glare go with the metal behind them, and out when it is crushed, their beam too (beams).
// A car's outline and what is hard in it are measured once per body, with the circuit (prepare).
// How coarse each drawing's folds may be (times car-dents.js partOptions).
const DETAIL=1.5,MIDDLE=2.4,DISTANT=6;
const BOTH=Object.freeze([1,1]);
export class RaceBodywork{
 // car: () => the player's physics car (each circuit has its own); player: () => {model, extras, fusca}: what the player's car is drawn with now; race: the ImmersiveMode, null before it.
 constructor({car,carBody,carBatch,player,race,enabled=()=>true}){Object.assign(this,{carOf:car,carBody,carBatch,player,race,enabled});this.shop=new BodyShop();this.shapes=new Map();this.own=[];this.ownKey=[];this.drivers=new WeakMap();}
 get car(){return this.carOf();}
 // The body as loaded: its outline and its hard parts, once.
 prepare(kind,root){
  if(this.shapes.has(kind)||!root)return this.shapes.get(kind);
  const parts=dentParts(straightened(root)).filter(p=>!p.lens);const shape={body:BODIES[kind],hard:hardPoints(root,BODIES[kind]),skin:skinPoints(parts.map(p=>({geometry:p.intact,matrix:p.matrix})))};this.shapes.set(kind,shape);return shape;
 }
 // The colours a car is painted in (linear), for the pieces it leaves: its body's and its stripe's.
 paints(car){
  const root=car===this.car?this.player().fusca??this.player().model:this.rivalOf(car)?.userData.detail,out=[];
  root?.traverse(o=>{if(out.length<2&&o.isMesh)for(const m of [o.material].flat())if(/^(Pintura_preta|Pintura_fusca|Faixa_amarela)$/.test(m.name)&&!out.includes(m.color))out[m.name==='Faixa_amarela'?'push':'unshift'](m.color);});return out.length>1?[out[0],out[0],out[1]]:out;
 }
 paintsOf(hit){const cars=this.cars,a=cars[hit.a],b=cars[hit.b];return [...(a?this.paints(a).slice(0,1):[]),...(b?this.paints(b).slice(0,1):[])];}
 get cars(){return [this.car,...(this.race()?.rivals.map(r=>r.car)??[])];}
 // Every step of a car: its hardest blow, if it had one. told: who tells the other windows of an online room, which never
 // step this car (net-cars.js BlowTeller, set by multiplayer.js).
 blow(car){const b=car.blow;if(b&&b.speed>=1.6&&b.kind){this.told?.note(car,b);this.hit(car,b);}}
 // Two cars (race-field.js impacts: a, b among [player, ...rivals]).
 contact(hit){
  const {cars}=this,a=cars[hit.a],b=cars[hit.b];if(!a||!b)return;
  const nx=hit.normal[0],ny=hit.normal[1];hit.slide=Math.abs((a.vx-b.vx)*-ny+(a.vy-b.vy)*nx);
  this.hit(a,carBlow(hit,a,1));this.hit(b,carBlow(hit,b,-1));
 }
 hit(car,blow){
  if(!this.enabled())return null;
  if(!this.shop.of(car)&&!this.enrol(car))return null;
  // (a car driven from another window has no running clock of its own)
  return this.shop.hit(car,blow,(car.remote?this.race()?.field?.time:car.clock)??0);
 }
 // A car's first blow: from now on it is watched.
 enrol(car){
  if(car===this.car){
   const {fusca,model}=this.player(),shape=this.prepare(fusca?'fusca':'opala',fusca??model);if(!shape)return false;
   this.shop.add(car,{...shape,seed:Math.floor((car.clock??0)*997)+7,limit:26,views:()=>this.playerViews()});return true;
  }
  const obj=this.rivalOf(car);if(!obj?.userData.detail)return false;const u=obj.userData,shape=this.prepare(u.fusca?'fusca':'opala',u.fusca??u.detail);if(!shape)return false;
  this.drivers.set(obj,car);
  const views=[
   {key:u.detail,parts:()=>dentParts(u.detail,obj,{coarse:DETAIL,skip:o=>o===u.driver?.root})},
   ...(u.headlights?[{key:u.headlights,parts:()=>dentParts(u.headlights,obj,{coarse:DETAIL})}]:[]),
   ...(u.mid?[{key:u.mid,parts:()=>dentParts(u.mid,obj,{coarse:MIDDLE})}]:[]),
   {key:u.far,parts:()=>dentParts(u.far,obj,{coarse:DISTANT})}];
  // (one of the three is on; the others come last)
  const level=v=>v.key===u.far?2:v.key===u.mid?1:0,order=[0,1,2].map(on=>[...views].sort((a,b)=>(level(a)!==on)-(level(b)!==on)).map(v=>level(v)===on?v:{...v,hidden:true}));
  this.shop.add(car,{...shape,seed:Number(u.entry?.number)||obj.id,limit:12,views:()=>order[u.detail.visible?0:u.mid?.visible?1:2]});return true;
 }
 // The model a rival's physics car wears (immersive-visuals.js updateFree pairs them the same way).
 rivalOf(car){
  const race=this.race();if(!race)return null;const {rivals}=race,objects=race.visual.rivals,i=rivals.findIndex(r=>r.car===car);if(i<0)return null;
  return rivals.length<objects.length&&!race.active?objects[rivals[i].rosterIndex]:objects[i];
 }
 // What draws the player's car now, the shown one first. The same list while nothing in it changed.
 playerViews(){
  const {model,extras,fusca}=this.player(),lot=!fusca&&this.carBatch.built?this.carBatch.from:null,first=this.joined,root=fusca??model,key=this.ownKey;
  if(key[0]===root&&key[1]===lot&&key[2]===first&&key.length===3+extras.length&&extras.every((o,i)=>key[3+i]===o))return this.own;
  this.ownKey=[root,lot,first,...extras];
  // (the small ones, the lit lamps among them, before the drawing that is not shown now)
  const live={key:root,hidden:!!(first&&lot),parts:()=>dentParts(root,this.carBody,{skip:o=>extras.includes(o)})},joined=lot&&{key:lot,hidden:!first,parts:()=>this.carBatch.dentParts()};
  return this.own=[first&&lot?joined:live,...extras.map(o=>({key:o,parts:()=>dentParts(o,this.carBody)})),first&&lot?live:joined].filter(Boolean);
 }
 // What is left of a car's beam (headlights.js), [left, right] from 0 to 1: a lamp crushed in far enough to break is dark
 // (car-dents.js GlarePart: the same sums), and lights the road no more. obj: a rival's model, null the player's; lamps:
 // where its lamps are on the car. Worked out once for each list of dents, after them.
 beams(obj,lamps){
  const work=this.shop.of(obj?this.drivers.get(obj):this.car),fields=work?.fields;if(!fields?.length)return BOTH;const known=work.beams;
  if(known&&known.fields===fields&&known.count===fields.length&&known.lamps===lamps)return known.sides;
  if(work.settled<fields.length)return known?.fields===fields?known.sides:BOTH;
  const on=[0,0],all=[0,0];for(const at of lamps){let [x,y,z]=at,lit=1;for(const f of fields)if(f.move(x,y,z)){x=f.x;y=f.y;z=f.z;if(f.in>BROKEN){lit=0;break;}}const k=at[2]<0?0:1;all[k]++;on[k]+=lit;}
  const sides=on.map((n,k)=>all[k]?n/all[k]:1);work.beams={fields,count:fields.length,lamps,sides};return sides;
 }
 // Once a frame, before it is drawn. joined: the player's car is drawn as the joined one; milliseconds: what it may take.
 update(joined,milliseconds){
  this.joined=joined;const visual=this.race()?.visual,fields=this.shop.of(this.car)?.fields;
  if(visual&&(fields!==this.seen||fields?.length!==this.seenCount)){this.seen=fields;this.seenCount=fields?.length;visual.crash=this.player().fusca?0:this.cracks(fields);}
  return this.shop.update(milliseconds,this.car);
 }
 // The windscreen (immersive-visuals.js drawCracks; the Opala's alone has them): a hard blow on the nose or on the roof
 // leaves a star or two in it.
 cracks(fields=[]){let most=0;for(const f of fields){const v=-f.normal[0]>.6?f.speed-13:-f.normal[1]>.6&&f.point[1]>1?f.speed-7:0;if(v>0)most=Math.max(most,Math.min(.55,.15+v*.035));}return most;}
 // Box 99: done, the jobs just finished (car-condition.js PitService.step): the metal round each is beaten out; with
 // nothing left to mend, or a stop that mends nothing (fuel alone, the wear turned off), all of it.
 mend(done,points,all){if(!done.length)return 0;if(all)return this.shop.repair(this.car);let n=0;for(const job of done){const point=points[job.id];if(point)n+=this.shop.repair(this.car,point,1.05);}return n;}
 // Every start: the bodies on this grid measured (once each), so no first blow has to.
 ready(){
  if(!this.enabled())return;const {fusca,model}=this.player();this.prepare(fusca?'fusca':'opala',fusca??model);
  const seen=new Set();for(const {userData:u} of this.race()?.visual?.rivals??[]){const kind=u.fusca?'fusca':'opala';if(!u.detail||seen.has(kind))continue;seen.add(kind);this.prepare(kind,u.fusca??u.detail);}
 }
 // Under the load, before the first race: one dent on each drawing of the player's car and out again, so the first crash
 // finds everything measured and compiled.
 warm(){const {car}=this;if(!car||!this.enabled())return;for(const [x,n] of [[2.3,-1],[-2.2,1]]){this.hit(car,{speed:9,slide:3,kind:'wall',point:[x,.5,.3],normal:[n,0,0]});this.update(true,4000);this.shop.repair(car);}this.reset();this.shop.stats={hits:0,dents:0,milliseconds:0,worst:0,spent:0};}
 // As new: a race begun anew, another circuit, the switch turned off.
 reset(){this.shop.clear();this.ownKey=[];}
 forget(car=this.car){this.shop.forget(car);this.ownKey=[];}
 // k: whose dents, by its place in the race's list of cars (0 the player's).
 info(k=0){const car=this.cars[k],work=this.shop.of(car);return {cars:this.shop.cars.size,busy:!!this.shop.busy,...this.shop.stats,cracks:this.race()?.visual?.crash??0,player:work?work.fields.map(f=>({point:f.point.map(v=>+v.toFixed(3)),normal:f.normal.map(v=>+v.toFixed(2)),depth:+f.depth.toFixed(3),most:+f.bake().most.toFixed(3),kind:f.kind,speed:+f.speed.toFixed(2)})):[],
  drawn:[...(this.shop.cars.get(car)?.drawn.values()??[])].map(v=>({done:v.done,parts:v.parts.filter(p=>p.geometry).length,triangles:v.parts.reduce((n,p)=>n+p.triangles,0)}))};}
}
export {straightened,DentPart};
