import * as THREE from 'three';
import {FlightTuning} from '../config/FlightTuning.js';
import {FlightExhaust} from './FlightExhaust.js';
import {FlightWake} from './FlightWake.js';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
export class CharacterScene {
  constructor({scene,manifest,animationMap,multisampled=false}){
    this.presenceCoverage=multisampled;this.manifest=manifest;this.animationMap=animationMap;this.group=new THREE.Group();this.modelRoot=new THREE.Group();this.group.add(this.modelRoot);this.group.position.fromArray(manifest.position);scene.add(this.group);this.provisional=true;
    this.wake=new FlightWake(scene);this.particles=this.wake.particles;this.points=this.wake.points;

  }
  async load(){
    try{const r=await fetch('/assets/character/manifest.json');if(r.ok)Object.assign(this.manifest,await r.json());}catch(e){console.warn('Character manifest unavailable',e);}
    if(!this.manifest.url){this.placeholder();return;}
    const gltf=await new GLTFLoader().loadAsync(this.manifest.url);
    const model=gltf.scene;
    model.rotation.fromArray(this.manifest.rotation || [0,0,0]);
    this.mixer=new THREE.AnimationMixer(model);
    const clip=THREE.AnimationClip.findByName(gltf.animations,this.animationMap.float);
    if(clip){
      this.currentAction=this.mixer.clipAction(clip);
      this.currentAction.setEffectiveTimeScale(this.animationMap.speed ?? 1).play();
      this.mixer.update(0);
    }
    // Measure in character space before attaching to the player's world transform.
    model.updateMatrixWorld(true);
    const box=new THREE.Box3().setFromObject(model,true);
    model.scale.multiplyScalar(this.manifest.height/(box.max.y-box.min.y));
    model.updateMatrixWorld(true);
    box.setFromObject(model,true);
    const center=box.getCenter(new THREE.Vector3());
    this.pivotHeight=.86;
    model.position.set(-center.x,-box.min.y-this.pivotHeight,-center.z);
    model.traverse(node=>{
      if(node.isMesh){node.castShadow=true;node.receiveShadow=true;}
      // A cached primitive bound can reject animated pieces after a camera reversal.
      if(node.isSkinnedMesh)node.frustumCulled=false;
    });
    this.modelRoot.add(model);
    this.model=model;
    this.provisional=Boolean(this.manifest.provisional);
    this.exhaust=new FlightExhaust(this.modelRoot,this.manifest.backpack);
    const mounts=['JetPort','JetStarboard'];
    const inverseRoot=this.modelRoot.getWorldQuaternion(new THREE.Quaternion()).invert();
    this.exhaust.jets.forEach(({anchor},index)=>{
      const mount=model.getObjectByName(mounts[index]);
      if(mount){
        this.modelRoot.worldToLocal(mount.getWorldPosition(anchor.position));
        anchor.quaternion.copy(inverseRoot).multiply(mount.getWorldQuaternion(new THREE.Quaternion()));
      }
    });
  }
  placeholder(){
    // Temporary docking proxy only. Replaced by the fitted flight suit before art acceptance.
    const m=new THREE.MeshStandardMaterial({color:'#f4ede0',roughness:.4});const body=new THREE.Mesh(new RoundedBoxGeometry(.65,.75,.42,4,.12),m);body.position.y=.6;this.modelRoot.add(body);const helmet=new THREE.Mesh(new THREE.SphereGeometry(.48,32,24),m);helmet.position.y=1.25;this.modelRoot.add(helmet);const visor=new THREE.Mesh(new THREE.SphereGeometry(.4,32,24),new THREE.MeshPhysicalMaterial({color:'#092e52',metalness:.7,roughness:.12}));visor.scale.set(1,.75,.35);visor.position.set(0,1.27,.37);this.modelRoot.add(visor);
  }
  update(dt,time,speed,velocity=null,flight={}){
    for(const {bone,axis,delta} of this.poseOffsets||[])bone.rotation[axis]-=delta;
    this.poseOffsets=[];this.mixer?.update(dt);
    const thrust=flight.thrust||0,braking=Boolean(flight.braking);
    const yaw=flight.yaw??this.lastYaw??0;
    const turn=this.lastYaw===undefined?0:THREE.MathUtils.euclideanModulo(yaw-this.lastYaw+Math.PI,Math.PI*2)-Math.PI;
    const pose=FlightTuning.pose;
    this.lastYaw=yaw;this.turnLean=THREE.MathUtils.lerp(this.turnLean||0,THREE.MathUtils.clamp(turn/Math.max(dt,.001),-1.65,1.65),1-Math.exp(-pose.turnResponse*dt));
    // Project collision-resolved travel onto the pilot's right axis. A slide
    // remains readable even when the mouse and the pilot's heading are still.
    const lateralSpeed=velocity ? velocity.x*Math.cos(yaw)-velocity.z*Math.sin(yaw) : 0;
    const strafe=THREE.MathUtils.clamp(lateralSpeed/FlightTuning.movement.speed,-1,1);
    this.strafeLean=THREE.MathUtils.damp(this.strafeLean||0,strafe,pose.turnResponse,dt);
    this.modelRoot.rotation.z=-this.turnLean*pose.bank*Math.min(speed,1)+this.strafeLean*.22;
    this.flightPose=braking?'brake':thrust>.05?'thrust':speed>.04?'glide':'float';
    this.modelRoot.position.y=(this.pivotHeight||0)+Math.sin(time*1.6)*.04;
    const lean=(braking?pose.brakeLean:thrust*pose.thrustLean+(1-thrust)*Math.min(speed,1)*pose.coastLean)-MathUtilsPitch(flight.pitch)*.06;
    this.modelRoot.rotation.x=THREE.MathUtils.lerp(this.modelRoot.rotation.x,lean,1-Math.exp(-(thrust>0?pose.thrustResponse:pose.releaseResponse)*dt));
    const offset=(key,axis,delta)=>{const bone=this.model?.getObjectByName(this.animationMap.bones[key]);if(bone){bone.rotation[axis]+=delta;this.poseOffsets.push({bone,axis,delta});}};
    const blend=1-Math.exp(-7*dt);this.poseThrust=THREE.MathUtils.lerp(this.poseThrust||0,thrust,blend);this.poseBrake=THREE.MathUtils.lerp(this.poseBrake||0,braking?1:0,blend);
    offset('head','x',-this.poseThrust*pose.headCounterLean);
    offset('leftArm','z',this.poseBrake*.3-this.poseThrust*.14+this.turnLean*.025);offset('rightArm','z',-this.poseBrake*.3+this.poseThrust*.14+this.turnLean*.025);
    offset('leftForearm','x',this.poseBrake*.20-this.poseThrust*.18);offset('rightForearm','x',this.poseBrake*.20-this.poseThrust*.18);
    offset('leftLeg','x',this.poseThrust*.12-this.poseBrake*.12);offset('rightLeg','x',this.poseThrust*.12-this.poseBrake*.12);
    this.exhaust?.update(dt,time,thrust,braking,this.modelRoot.rotation.x,flight.pitch||0,this.strafeLean);this.group.updateWorldMatrix(true,true);
    this.wake.update(dt,{thrust,braking,speed,velocity,turn:this.turnLean,nozzles:this.exhaust?.jets.map(j=>j.nozzle)||[],visible:this.group.visible,position:this.group.position});
  }
  setVisible(v){this.group.visible=v;this.points.visible=v;if(!v)this.wake.clear();}
  // Coverage preserves opaque self-occlusion during the passage fade. Blending
  // every overlapping suit triangle exposed its internal faces at half alpha.
  setPresence(value){
    if(!this.model)return;
    if(!this.presenceMaterials){this.presenceMaterials=new Map();for(const object of this.getSolidMeshes())for(const material of [object.material].flat()){if(this.presenceMaterials.has(material))continue;this.presenceMaterials.set(material,{opacity:material.opacity,depthWrite:material.depthWrite});material.transparent=false;material.alphaToCoverage=this.presenceCoverage;material.alphaHash=!this.presenceCoverage;material.needsUpdate=true;}}
    const p=THREE.MathUtils.clamp(value,0,1);for(const [material,base] of this.presenceMaterials){material.opacity=base.opacity*p;material.depthWrite=base.depthWrite&&p>.001;}this.exhaust?.setPresence(p);this.wake.setPresence(p);
  }
  getSolidMeshes(){const meshes=[];this.model?.traverse(node=>{if(node.isMesh)meshes.push(node);});return meshes.concat(this.exhaust?.solidMeshes||[]);}
  getBodyBounds(){this.group.updateWorldMatrix(true,false);this.group.updateMatrixWorld(true);const bounds=new THREE.Box3();for(const mesh of this.getSolidMeshes())bounds.expandByObject(mesh,true);return bounds;}
  dispose(){
    if(this.disposed)return;this.disposed=true;
    this.wake.dispose();this.exhaust?.dispose();this.mixer?.stopAllAction();if(this.model)this.mixer?.uncacheRoot(this.model);
    this.group.removeFromParent();const resources=new Set();
    this.group.traverse(object=>{if(object.geometry)resources.add(object.geometry);if(object.skeleton)resources.add(object.skeleton);for(const material of [object.material].flat())if(material){resources.add(material);for(const key of ['map','normalMap','roughnessMap','metalnessMap','emissiveMap','aoMap'])if(material[key])resources.add(material[key]);}});
    for(const resource of resources)resource.dispose();this.presenceMaterials?.clear();
  }
}


function MathUtilsPitch(pitch){return THREE.MathUtils.clamp(pitch||0,-1.25,1.25);}
