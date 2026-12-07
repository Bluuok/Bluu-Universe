import * as THREE from 'three';

// Longitude and latitude in degrees. From the porch, the first current curls
// around the left-hand star. Across the sky the second climbs toward the zenith.
const currents = [
  { points: [[-160,-21],[-129,-30],[-103,-18],[-86,-11],[-69,-18],[-56,-25],
      [-43,-22],[-37,-12],[-42,-3],[-53,-1],[-60,-8],[-57,-15],[-50,-17],[-45,-12],[-47,-8]],
    lanes: 23, spread: .078, crests: [.42,.76,.94], depth: .72 },
  { points: [[-80,-43],[-62,-38],[-45,-31],[-28,-22],[-14,-9],[0,2],
      [23,5],[51,19],[73,49],[101,76],[174,62],[200,30],[222,11],[244,15]],
    lanes: 20, spread: .103, crests: [.22,.59,.82], depth: .81 },
  { points: [[83,-19],[102,-15],[125,-26],[149,-35],[175,-31],[190,-19],
      [187,-9],[174,-9],[168,-17],[174,-23]],
    lanes: 14, spread: .062, crests: [.31,.79], depth: .89 },
];
const ink = new THREE.Color('#1c365d'), cobalt = new THREE.Color('#426db5');
const turquoise = new THREE.Color('#81bfcc'), ochre = new THREE.Color('#d89a54');
const cream = new THREE.Color('#ffe2a0');

function skyDirection([longitude,latitude]) {
  const lon = THREE.MathUtils.degToRad(longitude), lat = THREE.MathUtils.degToRad(latitude);
  return new THREE.Vector3(Math.sin(lon)*Math.cos(lat),Math.sin(lat),-Math.cos(lon)*Math.cos(lat));
}

// Append to the opaque, instanced sky batch. Every mark has its own curved
// silhouette and depth; there is no continuous ribbon surface beneath them.
export function appendSkyCurrents({radius,random,centres,lengths,widths,colours,styles}) {
  for (const current of currents) {
    const path = new THREE.CatmullRomCurve3(current.points.map(skyDirection));
    const arc = path.getLength();
    const ray = new THREE.Vector3(), tangent = new THREE.Vector3(), cross = new THREE.Vector3();
    const pigment = new THREE.Color();
    for (let lane=0;lane<current.lanes;lane++) {
      const band = 2*(lane+.5)/current.lanes-1;
      const phase = random()*Math.PI*2, depth = radius*(current.depth+.014*band);
      const loaded = lane%4===1;
      const edge = THREE.MathUtils.smoothstep(Math.abs(band),.48,.94);
      const count = Math.ceil(arc/(loaded?.046:.031)*(1+.25*random()));
      for (let j=0;j<count;j++) {
        const t = (j+.15+.7*random())/count;
        const envelope = Math.sin(Math.PI*t)**.48;
        const swell = .70+.30*Math.sin(t*17+1.2);
        const crest = current.crests.reduce((peak,at) =>
          Math.max(peak,Math.exp(-((t-at)**2)/.0032)),0);
        // Several lanes taper off together, leaving breaks in the dry edges.
        if (random()<.07+.30*Math.abs(band)**2+.20*(1-envelope)) continue;
        path.getPointAt(t,ray).normalize();
        path.getTangentAt(t,tangent);
        cross.crossVectors(tangent,ray).normalize();
        const sweep = t*23+band*3;
        // Outer lanes peel away in loose fans. Smaller dry dabs at their tips
        // let the underpainting show through between a crest and its echo.
        const fanPhase = t*15+Math.sign(band)*1.4;
        const fan = band*edge*(.85+.80*Math.sin(fanPhase));
        const offset = current.spread*envelope*(band*swell+fan+.22*Math.sin(sweep)
          +.14*Math.sin(t*41+phase)+.11*(random()-.5));
        ray.addScaledVector(cross,offset).normalize();
        const laneSlope = .22*23*Math.cos(sweep)+.14*41*Math.cos(t*41+phase)
          +band*edge*.80*15*Math.cos(fanPhase);
        tangent.addScaledVector(cross,current.spread*envelope/arc*laneSlope);
        tangent.addScaledVector(ray,-tangent.dot(ray)).normalize();
        cross.crossVectors(tangent,ray).normalize();
        const pressure = (.32+.68*envelope)*(.64+.52*random());
        const halfLength = depth*pressure*(arc/count)*(loaded?.89:.62)*(1-.32*edge);
        const halfWidth = depth*pressure*(loaded?.0064:.0029)*(.62+.72*random())*(1-.42*edge);
        pigment.copy(ink).lerp(cobalt,.3+.68*random())
          .lerp(turquoise,(.23+.55*crest)*(1-Math.abs(band)));
        if (band>-.18 && band<.58 && crest>.35 && (lane%4===0 || random()<crest*.24)) {
          pigment.lerp(ochre,.56+.36*crest).lerp(cream,crest*(.22+.58*random()));
        }
        pigment.multiplyScalar((loaded?2.15:1.55)*(.78+.56*crest));
        centres.push(...ray.multiplyScalar(depth).toArray());
        lengths.push(...tangent.multiplyScalar(halfLength).toArray());
        widths.push(...cross.multiplyScalar(halfWidth).toArray());
        colours.push(...pigment.toArray());
        styles.push((random()-.47)*2.4,loaded?.30:.72,0,random());
      }
    }
  }
}
