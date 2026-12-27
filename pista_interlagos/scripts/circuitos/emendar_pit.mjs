// Solda a borda do piso dos boxes ao plano da pista onde os dois se encostam, numa pista_<id>.json ja gerada:
//    node emendar_pit.mjs interlagos [piracicaba ...]     (--so-medir: nada gravado)
// Onde o carro passa de um piso ao outro (physics.js sample: fora do asfalto da volta, ou na faixa dos boxes por cima
// dele) a altura do piso dos boxes tem de ser a da pista. Em Interlagos o zebrado verde da entrada ficava ate 12 cm
// abaixo da linha branca por 50 m (s 4041 a 4091), com uma fresta de terra no meio: quem cruzava a emenda batia o
// batente da suspensao ou o fundo do carro como numa guia, sem nada na frente ("barreiras invisiveis", piloto em
// 26/12/2026). Cada estacao e um plano so: ele gira em torno da borda dos boxes (hi, que fica como estava) ate a borda
// da pista ficar na altura dela, e a borda avanca os centimetros da fresta. O grade e os muros acompanham. Idempotente.
import fs from 'node:fs';
import {TestCar} from '../../teste/physics.js';
const names=process.argv.slice(2).filter(a=>!a.startsWith('--')),only=process.argv.includes('--so-medir');
// Touching: the edge within NEAR of the lap's asphalt is welded whole, one FAR away not at all.
// SLIT: a strip of earth narrower than this between the two is paved over (a wider one is the verge where they part).
const NEAR=.8,FAR=2.5,LAP=.03,SLIT=.3;
for(const name of names){
 const file=new URL(`../../dados/${name==='interlagos'?'pista':'pista_'+name}.json`,import.meta.url),text=fs.readFileSync(file,'utf8'),data=JSON.parse(text),pit=data.pit;if(!pit){console.log(name+': sem boxes');continue;}
 const car=new TestCar({...data,meta:{...data.meta,id:name}});car.pitGeo=null;
 const c=Object.fromEntries(pit.columns.map((k,i)=>[k,i])),P=pit.samples,ground=(x,y)=>{car.index=car.nearest(x,y,true).i;const q=car.sample(x,y),n=Math.hypot(q.lx,q.ly);
  // (the lap's plane alone, not blended into the terrain past its edge; sample adds the tread's 0.055)
  const i=car.nearest(x,y,true),a=car.a[i.i],b=car.a[(i.i+1)%car.n],w=q.u;return {z:a[3]+(b[3]-a[3])*w+(a[5]+(b[5]-a[5])*w)*q.d,out:Math.abs(q.d)/n-q.width/2,n:q};};
 const plan=P.map(p=>{
  const at=d=>[p[c.x]+p[c.lx]*d,p[c.y]+p[c.ly]*d],z=d=>p[c.z]+p[c.bank]*d,lo=ground(...at(p[c.lo])),lane=ground(...at(p[c.lane_lo]));
  // Where the ground changes hands: the lane's own edge over the lap's asphalt, else the paving's edge beside it.
  let e=p[c.lo],g=lo;if(lane.out<0){e=p[c.lane_lo];g=lane;}else if(lo.out<0){let a=p[c.lo],b=p[c.lane_lo];for(let k=0;k<30;k++){const m=(a+b)/2;if(ground(...at(m)).out<0)a=m;else b=m;}e=b;g=ground(...at(e));}
  const weight=Math.max(0,Math.min(1,(FAR-g.out)/(FAR-NEAR)));return {e,dz:(g.z-z(e))*weight,weight,gap:e===p[c.lo]&&g.out>0&&g.out<SLIT?g.out:0};});
 // (the lap's survey steps a little from station to station: half a car's length of it is taken together)
 const smooth=plan.map((q,i)=>{if(!q.weight)return 0;let sum=0,w=0;for(let k=Math.max(0,i-2);k<=Math.min(P.length-1,i+2);k++)if(plan[k].weight){const h=[3,2,1][Math.abs(k-i)];sum+=plan[k].dz*h;w+=h;}return sum/w;});
 const worst=Math.max(...plan.map(q=>Math.abs(q.dz))),before=P.map(p=>[p[c.z],p[c.bank]]);let moved=0;
 console.log(`${name}: emenda ate ${(worst*100).toFixed(1)} cm fora em ${plan.filter(q=>Math.abs(q.dz)>.01).length} estacoes, fresta de ate ${(Math.max(...plan.map(q=>q.gap))*100).toFixed(0)} cm`);
 if(only||worst<.012&&!plan.some(q=>q.gap>.06))continue;
 P.forEach((p,i)=>{
  const {e,gap}=plan[i],dz=smooth[i];if(gap>0)p[c.lo]=+(p[c.lo]-gap-LAP).toFixed(4);if(Math.abs(dz)<.001)return;moved++;
  const hi=p[c.hi],zh=p[c.z]+p[c.bank]*hi,ze=p[c.z]+p[c.bank]*e+dz,bank=(zh-ze)/(hi-e);p[c.bank]=+bank.toFixed(5);p[c.z]=+(zh-p[c.bank]*hi).toFixed(4);});
 const rise=i=>P[i][c.z]-before[i][0];
 P.forEach((p,i)=>{const a=Math.max(0,i-1),b=Math.min(P.length-1,i+1),g=(rise(b)-rise(a))/(P[b][c.s]-P[a][c.s]);if(Math.abs(g)>1e-5)p[c.grade]=+(p[c.grade]+g).toFixed(5);});
 let walls=0;for(const wall of pit.walls)for(const w of wall.points){
  let best=1e9,k=0,off=0;P.forEach((p,i)=>{const rx=w[0]-p[c.x],ry=w[1]-p[c.y],along=Math.abs(rx*p[c.tx]+ry*p[c.ty]),d=rx*p[c.lx]+ry*p[c.ly],cost=along+(Math.abs(d)>25?1e3:0);if(cost<best){best=cost;k=i;off=d;}});
  // (inside the paving only: a wall past its edges stands on the ground beside it)
  const p=P[k];if(best>4||off<p[c.lo]-1||off>p[c.hi]+1)continue;const dz=p[c.z]+p[c.bank]*off-before[k][0]-before[k][1]*off;if(Math.abs(dz)<.001)continue;w[2]=+(w[2]+dz).toFixed(3);walls++;}
 fs.writeFileSync(file,JSON.stringify(data));console.log(`${name}: ${moved} estacoes soldadas, ${walls} pontos de muro acompanharam`);
}
