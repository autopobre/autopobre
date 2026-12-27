// The pits' paving and the track's meet with no step, on every circuit: a car crossing from one to the other, or riding
// along the join, meets no ledge under its wheels (Interlagos' pit entry had one of 12 cm for 50 m, met as an invisible
// barrier; scripts/circuitos/emendar_pit.mjs).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {TestCar} from '../teste/physics.js';
import {CIRCUITS} from '../teste/circuits.js';
const LEDGE=.042,report={};
for(const circuit of Object.values(CIRCUITS)){
 const url=new URL('../dados/'+(circuit.data??'pista.json'),import.meta.url);if(!fs.existsSync(url))continue;
 const data=JSON.parse(fs.readFileSync(url));data.meta.id=circuit.id;const pit=data.pit;if(!pit)continue;
 const c=Object.fromEntries(pit.columns.map((k,i)=>[k,i])),car=new TestCar(data);let worst=0,where='';
 for(const p of pit.samples)for(const edge of new Set([p[c.lo],p[c.lane_lo]])){
  const row=[];for(let d=edge-1.6;d<=edge+1.6;d+=.05){const x=p[c.x]+p[c.lx]*d,y=p[c.y]+p[c.ly]*d;car.index=car.nearest(x,y,true).i;const q=car.sample(x,y);row.push([q.z,q.onRoad,q.pit,q.s]);}
  // (a ledge with road within 0.6 m on both sides of it: one off the paving's edge into the grass is another matter)
  for(let j=1;j<row.length;j++){const step=Math.abs(row[j][0]-row[j-1][0]);if(step<=worst)continue;const l=row.slice(Math.max(0,j-12),j),r=row.slice(j,j+12);if(l.some(q=>q[1])&&r.some(q=>q[1])&&[...l,...r].some(q=>q[2])&&[...l,...r].some(q=>q[1]&&!q[2])){worst=step;where=`s ${row[j][3].toFixed(0)}, ${p[c.s].toFixed(0)} m into the pits`;}}
 }
 report[circuit.id]=+(worst*100).toFixed(1);assert.ok(worst<LEDGE,`${circuit.id}: a ledge of ${(worst*100).toFixed(1)} cm between the pits and the track (${where})`);
}
assert.ok(report.interlagos!==undefined);console.log('Emenda da pista com os boxes sem degrau (cm):',JSON.stringify(report));
