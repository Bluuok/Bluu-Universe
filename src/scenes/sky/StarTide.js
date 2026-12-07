import * as THREE from 'three';
import {environmentSampling} from './SkyShaders.js';
import {appendSkyCurrents} from './PaintedSkyCurrents.js';

// World landmarks at different distances. Their silhouettes converge from
// the porch; the strands deliberately separate again when the player strafes.
const spine = new THREE.CatmullRomCurve3([
  [-136,-15,-101], [-104,-6,-92], [-68,-9,-66], [-42,1,-52],
  [-34,4,-45], [-30,2,-49], [-24,-3,-62], [-17,-6,-89],
].map(p => new THREE.Vector3(...p)));
const porch = new THREE.Vector3(6.337,12.857,29.667);
const cobalt = new THREE.Color('#4164a6'), turquoise = new THREE.Color('#6aaebd');
const ochre = new THREE.Color('#c6a269');

// A tapered blade with a raised centre and a darker underside.
// A continuous geometric taper keeps its silhouette antialiased by MSAA.
export function createStarTide({far, radius, centre, seed, skyUniforms}) {
  const origin = new THREE.Vector3(...centre);
  const centres = [], lengths = [], widths = [], colours = [], styles = [];
  let state = seed >>> 0;
  const random = () => { state = (Math.imul(state,1664525)+1013904223)>>>0; return state/4294967296; };
  const positionAt = (t, distanceScale) => {
    const ray = spine.getPointAt(THREE.MathUtils.clamp(t,0,1)).sub(porch);
    if (far) ray.setLength(radius*.987);
    else ray.multiplyScalar(distanceScale);
    return ray.add(porch).sub(origin);
  };
  function stroke(t, distanceScale, lateral, lift, length, width, bend, dry, warm, loose=false) {
    const point = positionAt(t,distanceScale);
    const along = positionAt(t+.001,distanceScale).sub(positionAt(t-.001,distanceScale)).normalize();
    const sight = point.clone().sub(porch).add(origin).normalize();
    const across = new THREE.Vector3().crossVectors(along,sight).normalize();
    const scale = far ? point.length()/spine.getPointAt(t).distanceTo(porch) : distanceScale;
    point.addScaledVector(across,lateral*scale).addScaledVector(sight,lift*scale);
    // Arch the nearest painted strand over the flight path at the outer lip.
    // Keep its longer leaders on the shoulders and stagger the tips at the crown.
    if (!far && !loose && distanceScale<1) {
      const arch = 1-THREE.MathUtils.smoothstep(Math.abs(t-.705),.02,.12);
      point.y += arch*(4.1+.35*lateral);
      length *= 1-.46*arch;
      width *= 1-.20*arch;
    }
    const colour = cobalt.clone().lerp(turquoise,random()*.38+.40*(1-dry)).lerp(ochre,warm);
    centres.push(...point.toArray());
    lengths.push(...along.multiplyScalar(length*scale*.5).toArray());
    widths.push(...across.multiplyScalar(width*scale*.5).toArray());
    colours.push(...colour.toArray());
    const phase=random();
    styles.push(bend,dry,loose ? -1 : t,phase);
    // Split loaded leaders at the outer lip. Their dry tine and two lifted
    // tips follow the outgoing tangent, with actual sky between the tips.
    if (!far && !loose && dry===.15 && t>.62 && t<.78) {
      const outgoing=along.clone().addScaledVector(across,-2*bend);
      const face=new THREE.Vector3().crossVectors(along,across).normalize();
      const heel=point.clone().addScaledVector(along,.43)
        .addScaledVector(across,.815*bend+.65).addScaledVector(face,width*scale*.14);
      for (const [centre,axis,halfWidth] of [
        [heel,along.clone().multiplyScalar(.32).addScaledVector(across,1.15),.23],
        [point.clone().add(along).addScaledVector(outgoing,.18),outgoing.clone().multiplyScalar(.13),.17],
        [point.clone().add(along).addScaledVector(outgoing,.44),outgoing.clone().multiplyScalar(.074),.085],
      ]) {
        centres.push(...centre.toArray());
        lengths.push(...axis.toArray());
        widths.push(...across.clone().multiplyScalar(halfWidth).toArray());
        colours.push(...colour.toArray());
        styles.push(.32,.82,t,phase);
      }
    }
  }
  const clusters = far ? 24 : 34;
  for (let i=0;i<clusters;i++) {
    const t = .02+.96*(i+.35*random())/clusters;
    const turn = Math.exp(-((t-.70)**2)/.009);
    const pressure = (.5+turn*.75)*(1-.68*THREE.MathUtils.smoothstep(t,.73,1));
    const distanceScale = far ? 1 : [.88,1.32,1.75][i%3];
    const lane = (far ? 3 : .8)+Math.sin(t*13)*1.2+(random()-.5)*1.6;
    const count = far ? 5 : 19;
    for (let j=0;j<count;j++) {
      const leader = j<2, branch = j<count*.58;
      const spread = leader ? .3 : branch ? 1.8 : 4;
      const offset = (random()-.5)*spread;
      const u = THREE.MathUtils.clamp(t+(random()-.5)*(leader?.009:.032),.005,.995);
      const length = (leader?10+4*random():branch?3.2+4*random():.55+1.9*random())*pressure;
      const width = (leader?.8:branch?.44:.18)*(.62+random()*.75)*pressure;
      const gold = turn>.64 && j%5===0 ? .80 : 0;
      stroke(u,distanceScale,lane+offset,(random()-.5)*1.8,length,width,
        (leader?1.6:.8)+offset*.7,leader?.15:branch?.45:.78,gold);
    }
  }
  // A small fixed patch on the outer lip, many metres from the spawn.
  // These are suspended chips, independent of thrust or the suit exhaust.
  if (!far) for (let i=0;i<88;i++) {
    const t=.67+random()*.10;
    stroke(t,1,2+(random()-.5)*9,(random()-.5)*9,.12+random()*.55,
      .035+random()*.075,.45,.7,i%9===0?.75:0,true);
  }
  // Equal-area anchors avoid a crowded equator or a bare polar cap. Each
  // anchor carries part of a curved current with open sky between currents.
  const patches=56, goldenAngle=Math.PI*(3-Math.sqrt(5));
  for (let i=0;i<patches;i++) {
    const y=1-2*(i+.5)/patches, azimuth=i*goldenAngle;
    const horizontal=Math.sqrt(1-y*y);
    const normal=new THREE.Vector3(horizontal*Math.cos(azimuth),y,horizontal*Math.sin(azimuth));
    const east=new THREE.Vector3(-Math.sin(azimuth),0,Math.cos(azimuth));
    const north=new THREE.Vector3().crossVectors(east,normal);
    const roll=.85*Math.sin(azimuth*2+y*3);
    east.applyAxisAngle(normal,roll);
    north.applyAxisAngle(normal,roll);
    const span=.17+.09*random(), curl=(.08+.07*random())*(i%2?1:-1);
    // Vary the silhouette of the whole current. A level crest gives a bow;
    // tilting it through zero produces a turn and a counterturn. Both
    // depth layers use the same shape at each sky anchor.
    const tilt=1.65*Math.sin(azimuth+.7);
    const crest=1-.45*Math.abs(tilt);
    const depth=far?radius*.98:105+random()*185;
    const count=far?12:32;
    for(let j=0;j<count;j++) {
      const u=2*(j+random())/count-1, pressure=1-.65*Math.abs(u);
      const lane=j%4, spineMark=lane===0;
      const r=depth*(far?1:1+.09*lane);
      const belly=1-u*u, profile=crest+tilt*u;
      // Side lanes peel away downstream, exposing the sky between dry tips.
      const tail=Math.max(0,u+.1);
      const fork=curl*lane*.16;
      const lateral=curl*belly*profile+fork*tail*tail+lane*.007+(.5-random())*(spineMark?.008:.035);
      const direction=normal.clone().addScaledVector(east,u*span).addScaledVector(north,lateral).normalize();
      const slope=curl*(belly*tilt-2*u*profile)+2*fork*tail;
      const axis=east.clone().multiplyScalar(span).addScaledVector(north,slope);
      axis.addScaledVector(direction,-axis.dot(direction)).normalize();
      const cross=new THREE.Vector3().crossVectors(axis,direction).normalize();
      const tint=cobalt.clone().lerp(turquoise,.2+pressure*random()*.62);
      if(i%7===2 && spineMark && Math.abs(u)<.4) tint.lerp(ochre,.65);
      centres.push(...direction.multiplyScalar(r).toArray());
      lengths.push(...axis.multiplyScalar(r*pressure*(spineMark?.052:.012+.018*random())).toArray());
      widths.push(...cross.multiplyScalar(r*pressure*(spineMark?.0038:.0019)).toArray());
      colours.push(...tint.toArray());
      // Phase zero leaves the travelling highlight on the porch current.
      styles.push(curl*13,spineMark?.28:.68,0,random());
    }
  }
  // Broken orbits of short, loaded marks. All centres stay in world space
  // so a pilot can pass between a star and the much more distant sky.
  if (!far) {
    const palette = ['#fff0ab', '#e8b657', '#9eb9a1', '#608bb6'].map(hex => new THREE.Color(hex));
    for (const [x,y,z,size,depth] of [
      [-.83,-.18,-.70,7.8,178], [-.23,-.12,-.97,3.2,142],
      [.82,.30,.48,6.4,218], [-.28,.89,.38,4.5,155], [.42,-.81,.41,5.4,196],
    ]) {
      const ray = new THREE.Vector3(x,y,z).normalize();
      const east = new THREE.Vector3().crossVectors(ray,new THREE.Vector3(0,1,0)).normalize();
      const north = new THREE.Vector3().crossVectors(east,ray);
      const centre = porch.clone().addScaledVector(ray,depth).sub(origin);
      const tilt = random()*Math.PI;
      for (let ring=0;ring<4;ring++) {
        const count = [7,15,22,26][ring];
        for (let j=0;j<count;j++) {
          const a = tilt+2*Math.PI*(j+.32*random())/count+.38*ring;
          // The outer blue halo trails off to one side, leaving a dark gap.
          if (ring>=2 && Math.cos(a-tilt)>.93-(ring-2)*.23) continue;
          const r = size*(.095+.30*ring)*(.91+.10*random()+.16*Math.sin(a+tilt+.7*ring));
          const point = centre.clone().addScaledVector(east,r*Math.cos(a))
            .addScaledVector(north,r*.83*Math.sin(a)).addScaledVector(ray,size*(ring*.06+.07*random()));
          const tangent = east.clone().multiplyScalar(-Math.sin(a)).addScaledVector(north,.83*Math.cos(a)).normalize();
          // Lay the core across the inner orbit, like a loaded dab dragged once.
          if (ring===0) tangent.copy(east).multiplyScalar(Math.cos(tilt)).addScaledVector(north,Math.sin(tilt));
          const cross = new THREE.Vector3().crossVectors(tangent,ray);
          const tint = palette[ring].clone().lerp(palette[Math.max(0,ring-1)],random()*.42);
          centres.push(...point.toArray());
          lengths.push(...tangent.multiplyScalar(size*(.19+.045*ring)*(.8+.4*random())).toArray());
          widths.push(...cross.multiplyScalar(size*(.115-.018*ring)*(.8+.4*random())).toArray());
          // Only the inner gold and cream carry their own light.
          tint.multiplyScalar([2.9,1.75,1,.94][ring]);
          colours.push(...tint.toArray());
          styles.push(.38+random()*.7,.24+ring*.12,0,random());
        }
      }
    }
  }
  if (far) appendSkyCurrents({radius,random,centres,lengths,widths,colours,styles});
  // At sky distance four spans describe the silhouette. Retain the raised
  // centre row on both layers and the finer curve on flyable foreground paint.
  const base=new THREE.PlaneGeometry(2,2,far ? 4 : 8,2);
  const geometry=new THREE.InstancedBufferGeometry();
  geometry.setIndex(base.index.clone());
  geometry.setAttribute('position',base.attributes.position.clone());
  base.dispose();
  for (const [name,array,size] of [
    ['tideCentre',centres,3],['tideAlong',lengths,3],['tideAcross',widths,3],
    ['tideColour',colours,3],['tideStyle',styles,4],
  ]) geometry.setAttribute(name,new THREE.InstancedBufferAttribute(new Float32Array(array),size));
  geometry.instanceCount=styles.length/4;
  const material=new THREE.ShaderMaterial({
    side:THREE.DoubleSide,toneMapped:false,fog:false,
    defines:far?{}:{LOADED_CREST:1},
    uniforms:{panorama:skyUniforms.panorama,intensity:skyUniforms.intensity,
      longitude:skyUniforms.longitude,tideTime:{value:0},
      pilotPosition:{value:new THREE.Vector3()},pilotVelocity:{value:new THREE.Vector3()}},
    vertexShader:`
      ${environmentSampling}
      attribute vec3 tideCentre,tideAlong,tideAcross,tideColour;
      attribute vec4 tideStyle;
      uniform float tideTime;
      uniform vec3 pilotPosition,pilotVelocity;
      varying vec3 vPigment;
      varying vec3 vUnderpaint;
      varying vec2 vBrush;
      varying float vDry;
      varying float vSeed;
      void main(){
        vec2 p=position.xy;
        float belly=1.-p.x*p.x;
        vec3 face=normalize(cross(tideAlong,tideAcross));
        float ridge=(1.-abs(p.y))*belly;
        float load=0.;
        #ifdef LOADED_CREST
          load=smoothstep(.62,.66,tideStyle.z)*(1.-smoothstep(.74,.78,tideStyle.z))
            *(1.-smoothstep(.15,.45,tideStyle.y));
        #endif
        vec3 at=tideCentre+p.x*tideAlong+
          tideAcross*(p.y*(.035+.965*belly)+belly*tideStyle.x+.52*load*ridge)+
          face*length(tideAcross)*ridge*(.48+.80*load);
        float pulse=0.;
        ${far?'':`if(tideStyle.z<0.){
          at+=normalize(tideAlong)*sin(tideTime*.32+tideStyle.w*6.28)*.55;
          vec3 fromPilot=(modelMatrix*vec4(tideCentre,1.)).xyz-pilotPosition;
          float reach=1.-smoothstep(1.,11.,length(fromPilot));
          float speed=min(length(pilotVelocity)*.0833,1.);
          at+=reach*(speed*2.2*fromPilot/max(length(fromPilot),.1)+pilotVelocity*.09);
          pulse=.60*reach*speed;
        }else{
          float phase=fract(tideStyle.z-tideTime*.043+.16+tideStyle.y*.032);
          pulse=exp(-40.*phase)*smoothstep(0.,.016,phase)*smoothstep(.48,.6,tideStyle.z)*(1.-smoothstep(.76,.86,tideStyle.z));
        }`}
        vec3 sky=sampleEnvironment(normalize(tideCentre));
        vUnderpaint=sky*intensity;
        vPigment=(mix(sky,tideColour,${far?'.54':'.79'})*(.81+.32*ridge)
          +vec3(.22,.27,.25)*pulse*ridge)*intensity;
        vPigment*=1.+load*(.48*ridge-.24*max(0.,-p.y));
        #ifdef LOADED_CREST
          // Warm light grazes one flank. The opposing edge keeps its cobalt shadow.
          float rake=dot(normalize(tideAcross),normalize(vec3(-.72,.64,.26)));
          float flank=p.y*rake*belly;
          vPigment*=1.+.52*flank;
          vPigment+=vec3(.12,.082,.035)*max(flank,0.)*(1.-tideStyle.y)*intensity;
        #endif
        vBrush=p;vDry=tideStyle.y;vSeed=tideStyle.w;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(at,1.);
      }`,
    fragmentShader:`
      varying vec3 vPigment;
      varying vec3 vUnderpaint;
      varying vec2 vBrush;
      varying float vDry;
      varying float vSeed;
      void main(){
        float phase=vBrush.y*11.+vBrush.x*2.;
        #ifdef LOADED_CREST
          phase+=1.4*sin(vBrush.x*4.+vBrush.y*2.+vSeed*6.28);
        #endif
        float grain=sin(phase)*(1.-smoothstep(.6,2.8,fwidth(phase)));
        vec3 pigment=vPigment*(1.+grain*vDry*.18);
        #ifdef LOADED_CREST
          // Resolve the channels between bristles only when the stroke is wide
          // on screen. At a distance the same stroke retains a continuous edge.
          float resolved=1.-smoothstep(.018,.09,fwidth(vBrush.y));
          float channel=vBrush.y+.13*sin(3.7*vBrush.x+vSeed*6.28)+.18*vBrush.x;
          float opening=smoothstep(-.95,.35,vBrush.x+vSeed*.7);
          float gap=min(abs(channel-.38),abs(channel+.41));
          float cut=resolved*opening*(.105+.13*vDry);
          pigment*=1.+resolved*(.18*grain+.4*exp(-12.*abs(gap-cut-.055))-.17*exp(-9.*abs(channel)));
        #endif
        if(!gl_FrontFacing) pigment*=vec3(.63,.79,.91);
        // As the entire blade falls below one pixel, lower its contrast too.
        pigment=mix(pigment,vUnderpaint,smoothstep(1.2,3.5,fwidth(vBrush.y))*.85);
        #ifdef LOADED_CREST
          if(gap<cut)discard;
        #endif
        gl_FragColor=vec4(pigment,1.);
        #include <colorspace_fragment>
      }`,
  });
  const mesh=new THREE.Mesh(geometry,material);
  mesh.name=far?'TideUnderpainting':'TideBrushClusters';
  mesh.frustumCulled=false;
  return mesh;
}
