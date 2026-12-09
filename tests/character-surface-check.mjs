import * as THREE from 'three';
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {CharacterScene} from '../src/scenes/CharacterScene.js';
import {AssetManifest} from '../src/config/AssetManifest.js';
import {AnimationMap} from '../src/config/AnimationMap.js';
import {CollisionManifest} from '../src/config/CollisionManifest.js';
const hash=b=>createHash('sha256').update(b).digest('hex');
const nativeFetch=globalThis.fetch,NativeRequest=globalThis.Request,base=(process.env.CHARACTER_URL||'http://127.0.0.1:4259').replace(/\/$/,'');
const manifestBytes=Buffer.from(await(await nativeFetch(base+'/assets/character/manifest.json')).arrayBuffer()),manifest=JSON.parse(manifestBytes);
const awaitedGLB=await readFile('public/assets/character/astronaut.glb');
const report={method:'GLTFLoader and CharacterScene CPU checks for the production rig, sockets and flight envelope.',manifestSHA256:hash(manifestBytes),checks:[],poses:[]};
globalThis.self=globalThis;
globalThis.ProgressEvent=class extends Event{constructor(type,props){super(type);Object.assign(this,props);}};
globalThis.Request=class extends NativeRequest{constructor(url,opts){super(typeof url==='string'&&url.startsWith('/')?base+url:url,opts);}};
globalThis.fetch=(url,opts)=>nativeFetch(typeof url==='string'&&url.startsWith('/')?base+url:url,opts);
const scene=new THREE.Scene(),current=new CharacterScene({scene,manifest:structuredClone(AssetManifest.character),animationMap:AnimationMap});
const check=(name,fn)=>{const evidence=fn();report.checks.push({name,passed:true,evidence});};
function envelope(capsule){scene.updateMatrixWorld(true);const p=new THREE.Vector3(),origin=current.group.position,start=origin.y+capsule.footOffsetY+capsule.radius;let maximum=0,worst=null;for(const m of current.getSolidMeshes()){m.skeleton?.update();for(let i=0;i<m.geometry.attributes.position.count;i++){m.getVertexPosition(i,p).applyMatrix4(m.matrixWorld);const distance=Math.hypot(p.x-origin.x,p.z-origin.z,p.y-THREE.MathUtils.clamp(p.y,start,start+capsule.segmentLength));if(distance>maximum){maximum=distance;worst={mesh:m.name||m.type,vertex:i,local:p.clone().sub(origin).toArray()};}}}return {maximum,worst,radius:capsule.radius+capsule.skin,enclosed:maximum<=capsule.radius+capsule.skin};}
try{
 await current.load();
 check('Production GLB, joint bindings and float clip',()=>{
  assert.equal(manifest.sha256,hash(awaitedGLB));
  for(const name of Object.values(AnimationMap.bones))assert(current.model.getObjectByName(name)?.isBone,name);
  const clip=current.currentAction.getClip();
  assert.equal(clip.name,AnimationMap.float);
  assert.equal(clip.tracks.length,8);
  const solid=current.getSolidMeshes().filter(m=>m.isSkinnedMesh);
  assert(solid.some(m=>m.material.name==='Midnight optical shield' && m.material.opacity===1));
  return {joints:Object.keys(AnimationMap.bones).length,skinnedPrimitives:solid.length,clip:clip.name};
 });
 check('Approved front and side proportions survive export',()=>{
  const body=new THREE.Box3(),helmet=new THREE.Box3(),point=new THREE.Vector3();
  for(const mesh of current.getSolidMeshes().filter(m=>m.isSkinnedMesh)){
   const head=mesh.skeleton.bones.findIndex(b=>b.name===AnimationMap.bones.head);
   const {position,skinIndex}=mesh.geometry.attributes;
   for(let i=0;i<position.count;i++){
    point.fromBufferAttribute(position,i);body.expandByPoint(point);
    if(skinIndex.getX(i)===head)helmet.expandByPoint(point);
   }
  }
  const size=helmet.getSize(new THREE.Vector3()),height=body.max.y-body.min.y;
  assert(size.y/height>.60 && size.y/height<.625,'Front reference helmet is 61% of the character');
  assert(size.z/size.y>.90 && size.z/size.y<.99,'Side reference includes the convex shield');
  return {helmetFraction:size.y/height,depthToHeight:size.z/size.y};
 });
 check('Original rear-facing particle emitters are mounted on the new pack',()=>{
  current.exhaust.jets.forEach(({nozzle},i)=>{
   const mount=current.model.getObjectByName(['JetPort','JetStarboard'][i]);
   assert(mount);
   nozzle.updateWorldMatrix(true,false);
   assert(new THREE.Vector3(0,0,-1).transformDirection(nozzle.matrixWorld).z<-.999);
   const distance=nozzle.getWorldPosition(new THREE.Vector3()).distanceTo(mount.getWorldPosition(new THREE.Vector3()));
   assert(distance<.012,'Emitter to pack socket distance: '+distance);
  });
  return {sockets:2};
 });
 check('The skinned pilot stays in view after travel and camera reversal',()=>{
  const origin=current.group.position.clone(),camera=new THREE.PerspectiveCamera(45,1,.1,120);
  const target=new THREE.Vector3(),frustum=new THREE.Frustum(),projection=new THREE.Matrix4();
  const meshes=current.getSolidMeshes().filter(mesh=>mesh.isSkinnedMesh);
  for(const [x,y,z,offset] of [[...origin.toArray(),3],[-15,10,-20,-3]]){
   current.group.position.set(x,y,z);current.update(0,0,0);scene.updateMatrixWorld(true);
   target.copy(current.group.position).y+=.85;
   camera.position.copy(target).z+=offset;camera.lookAt(target);camera.updateMatrixWorld(true);
   frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
   for(const mesh of meshes){mesh.skeleton.update();assert(frustum.intersectsObject(mesh),mesh.name);}
  }
  current.group.position.copy(origin);scene.updateMatrixWorld(true);
  return {views:2,meshes:meshes.length};
 });
 let time=0;
 for(const [name,thrust,braking,pitch,turn]of [['float',0,false,0,0],['thrust',1,false,0,0],['rise-look',1,false,1.3,.035],['fall-look',1,false,-1.3,-.035],['brake',0,true,0,0],['coast',0,false,0,0]]){
  const speed=name==='float'?0:thrust||.3;
  let worst=0;for(let i=0;i<90;i++){time+=1/60;current.update(1/60,time,speed,new THREE.Vector3(0,0,-12*speed),{thrust,braking,pitch,yaw:i*turn});const e=envelope(CollisionManifest.capsule);worst=Math.max(worst,e.maximum);assert(e.enclosed,name+' body exceeds unchanged capsule');}
  if(name==='thrust')assert(current.wake.telemetry.gold>0 && current.wake.telemetry.blue>0);
  assert(Math.abs(current.modelRoot.rotation.x)<.29);report.poses.push({name,worst,lean:current.modelRoot.rotation.x,wake:current.wake.telemetry});
 }
 for(const sign of [-1,1]){
  const velocity=new THREE.Vector3(sign*12,0,0);
  for(let i=0;i<60;i++){
   time+=1/60;current.update(1/60,time,1,velocity,{thrust:1,yaw:0});
   assert(envelope(CollisionManifest.capsule).enclosed,'Strafing fittings must stay inside the flight capsule');
  }
  assert(current.modelRoot.rotation.z*sign>.15);
  assert(current.exhaust.jets.every(({nozzle})=>nozzle.rotation.y*sign<-.3));
  report.poses.push({name:sign<0?'strafe-left':'strafe-right',bank:current.modelRoot.rotation.z});
 }
 for(let i=0;i<180;i++){time+=1/60;current.update(1/60,time,0,new THREE.Vector3(),{thrust:0,pitch:0,yaw:0});}
 assert(Math.abs(current.modelRoot.rotation.z)<.001);
 check('Resting body and opaque nozzles fit the existing narrow docking capsule',()=>{const e=envelope(CollisionManifest.dockingCapsule);report.docking=e;assert(e.enclosed);return e;});
 check('All opaque fittings and flame fade with the character',()=>{current.setPresence(0);for(const m of current.getSolidMeshes())for(const mat of [m.material].flat()){assert.equal(mat.opacity,0);assert.equal(mat.depthWrite,false);}for(const jet of current.exhaust.jets)assert.equal(jet.flame.material.uniforms.presence.value,0);current.setPresence(1);return {opaqueMeshes:current.getSolidMeshes().length};});
 report.status='passed';
}catch(e){report.status='failed';report.failure=e.stack;process.exitCode=1;}
finally{current.dispose();await writeFile(process.env.CHARACTER_CPU_REPORT||'tests/v19-character-cpu.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));}
