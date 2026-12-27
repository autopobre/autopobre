import * as THREE from 'three';
import {createMural} from './interlagos-mural.js';
import {createFootbridge} from './interlagos-footbridge.js';
import {createWaterTower} from './interlagos-water-tower.js';

// Interlagos as whoever laps it knows it (user, 2026-12-27): the giant mural over the Laranjinha's run-off, the footbridge
// over the end of the main straight and Sabesp's water tower beside the climb out of Junção. Each in its own module, at the
// places and sizes of interlagos-marks-data.js (scripts/medir_marcos_interlagos.py). One that fails to build is left out,
// the race goes on. Each gives {root, obstacles, solids, clearings, stats, ready, setNight, setRain, update}, all but the root
// optional: obstacles are the plain meshes the cameras keep out of, solids what a car or a person meets on the ground
// (tree-contact.js addSolids), clearings {x, y, r} the discs no tree or house stands in, ready() waits for its picture files.
export function createInterlagosMarks(data,options){
 const root=new THREE.Group(),parts=[],stats={};root.name='Marcos_Interlagos';
 for(const [name,create] of [['mural',createMural],['passarela',createFootbridge],['caixa_dagua',createWaterTower]]){
  try{const part=create(data,options);parts.push(part);root.add(part.root);stats[name]=part.stats??{};}catch(e){console.warn(`Interlagos: ${name} fora da cena:`,e);stats[name]={error:String(e)};}
 }
 return {root,stats,obstacles:parts.flatMap(p=>p.obstacles??[]),solids:parts.flatMap(p=>p.solids??[]),clearings:parts.flatMap(p=>p.clearings??[]),
  ready:()=>Promise.all(parts.map(p=>p.ready?.())),
  setNight(v){for(const p of parts)p.setNight?.(v);},setRain(v){for(const p of parts)p.setRain?.(v);},update(dt,camera){for(const p of parts)p.update?.(dt,camera);}};
}
