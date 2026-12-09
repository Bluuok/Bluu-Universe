import * as THREE from 'three';
import assert from 'node:assert/strict';
import {FlightWake} from '../src/scenes/FlightWake.js';
import {writeFile} from 'node:fs/promises';
const results=[];
function run(hz){
 const scene=new THREE.Scene(),nozzles=[new THREE.Group(),new THREE.Group()];nozzles.forEach(n=>{n.rotation.y=Math.PI;scene.add(n);});const wake=new FlightWake(scene),velocity=new THREE.Vector3(0,0,-12),position=new THREE.Vector3();
 let seed=7;const originalRandom=Math.random;Math.random=()=>((seed=(seed*1664525+1013904223)>>>0)/4294967296);
 function step(time,options={}){position.set(0,0,-12*time);nozzles.forEach((n,i)=>{n.position.copy(position);n.position.x=i*.36-.18;n.updateMatrixWorld(true);});wake.update(1/hz,{position,velocity,speed:12,thrust:1,nozzles,...options});}
 try{
  for(let i=1;i<=2*hz;i++)step(i/hz);
  assert.ok(wake.telemetry.alive>=350&&wake.telemetry.alive<=425,'Both engines sustain a dense wake at full thrust');
  assert.ok(wake.telemetry.blue>0&&wake.telemetry.gold>0);
  assert.ok(wake.telemetry.maxSize>=.07&&wake.telemetry.maxSize<=.106);assert.equal(scene.children.filter(o=>o.isPoints).length,1);
  assert.ok([...wake.alphas].every(a=>Number.isFinite(a)&&a>=0&&a<=.95));
  const particles=wake.particles.filter(p=>p.age<p.life),distances=particles.map(p=>p.position.distanceTo(position));assert.ok(Math.max(...distances)<8);
  const active=particles.length;
  // Measure the fan in flight, relative to the center of each particle's own nozzle.
  const near=[],far=[];
  wake.particles.forEach((p,i)=>{
   if(p.age>=p.life)return;
   const radius=Math.hypot(p.position.x-nozzles[i%2].position.x,p.position.y);
   if(p.age<.09)near.push(radius);
   if(p.age>.40&&p.age<.65)far.push(radius);
  });
  const outerRadius=samples=>samples.sort((a,b)=>a-b)[Math.floor(samples.length*.90)];
  const nearRadius=outerRadius(near),farRadius=outerRadius(far);
  assert.ok(nearRadius<.13 && farRadius>.48 && farRadius<.95,'The wake must open gradually from compact nozzle exits');
  for(let i=1;i<=hz;i++)step(2+i/hz,{thrust:0,braking:true});assert.equal(wake.telemetry.alive,0);
  const versions=()=>Object.values(wake.geometry.attributes).map(attribute=>attribute.version);
  const idleVersions=versions();
  for(let i=1;i<=hz;i++)step(3+i/hz,{thrust:0});
  assert.deepEqual(versions(),idleVersions);
  for(let i=1;i<=hz;i++)step(4+i/hz);assert.ok(wake.telemetry.alive>0);
  wake.setPresence(0);assert.ok([...wake.alphas].every(a=>a===0));assert.equal(wake.telemetry.alive,0);assert.equal(wake.outlets.length,0);
  wake.setPresence(1);position.set(100,100,100);nozzles.forEach(n=>{n.position.copy(position);n.updateMatrixWorld(true);});wake.update(.06,{position,velocity,thrust:1,nozzles});
  assert.ok(wake.particles.filter(p=>p.age<p.life).every(p=>p.position.distanceTo(position)<2),'No trail bridge after disappearance and teleport');
  wake.update(.01,{visible:false});assert.equal(wake.points.visible,false);assert.equal(wake.telemetry.alive,0);
  wake.dispose();wake.dispose();assert.equal(scene.children.filter(o=>o.isPoints).length,0);
  return {hz,active,nearRadius,farRadius,maxDistance:Math.max(...distances),status:'passed'};
 }finally{Math.random=originalRandom;wake.dispose();}
}
for(const hz of [30,60,120])results.push(run(hz));
assert.ok(Math.max(...results.map(r=>r.active))-Math.min(...results.map(r=>r.active))<=10,'Frame-rate birth quantization stays within one 30Hz emission interval');
const report={method:'Detached Three CPU simulation, deterministic randomness; checks bounded world trail, 30/60/120Hz behavior, brake, presence, reset and disposal. Not GPU visual evidence.',status:'passed',results};
await writeFile(process.env.WAKE_CPU_REPORT||'tests/v20-wake-cpu.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
