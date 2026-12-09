// Local composition shaders. Geometry, curves and points use Three r161.
// The distant texture is an ImageGen panorama; paint-map samples in dust use
// the separately credited original Starry Night PNG without changing its bytes.
export const environmentVertex = /* glsl */`
varying vec3 vWorldDirection;
void main() {
  vWorldDirection = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

// One mapping for the underpainting and its native geometric brush details.
// Keeping the seam/pole charts shared prevents the two layers changing palette
// at different longitudes. This does not increase the source bitmap resolution.
export const environmentSampling = /* glsl */`
uniform sampler2D panorama;
uniform float intensity;
uniform float longitude;
const float PI = 3.141592653589793;
vec3 seamlessSample(vec2 uv) {
  uv.x = fract(uv.x);
  vec3 color = texture2D(panorama, uv).rgb;
  // Both edge charts advance in the same direction across the longitude seam.
  // Mirroring with 1-u produced a symmetric V in the diagnostic seam view.
  // A shared signed interval feathers the two source-edge strips continuously
  // without reversing their paint flow or repeating the full panorama.
  float seam = uv.x > .5 ? uv.x - 1.0 : uv.x;
  const float width = .045;
  if (abs(seam) >= width) return color;
  float chartU = (seam + width) * .5;
  vec3 before = texture2D(panorama, vec2(1.0 - width + chartU, uv.y)).rgb;
  vec3 after = texture2D(panorama, vec2(chartU, uv.y)).rgb;
  return mix(before, after, smoothstep(-width, width, seam));
}
vec3 sampleEnvironment(vec3 direction) {
  direction = normalize(direction);
  float u = atan(direction.z, direction.x) / (2.0 * PI) + .5 + longitude;
  float v = asin(clamp(direction.y, -1.0, 1.0)) / PI + .5;
  vec3 color = seamlessSample(vec2(u, v));
  // Longitude is undefined at the poles. A second smooth UV chart uses the
  // same painting without squeezing a latitude row into concentric rings.
  // This is a distant sphere mapping, never a foreground image card.
  float cap = smoothstep(.80, .93, abs(direction.y));
  if (cap > .001) {
    vec2 center = direction.y > 0.0 ? vec2(.68, .40) : vec2(.31, .56);
    vec2 polarUV = center + direction.xz * vec2(.31, .42);
    color = mix(color, seamlessSample(polarUV), cap);
  }
  // Preserve source detail but compress far contrast; both sky layers share this map.
  return mix(vec3(.018,.034,.063),color,.22);
}`;

export const environmentFragment = /* glsl */`
${environmentSampling}
varying vec3 vWorldDirection;

// A patch on the sky sphere above the vortex. Tangent coordinates keep the
// filaments continuous across the panorama seam and fixed as the pilot turns.
float cloudNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3.0-2.0*f);
  vec4 cell = dot(i, vec2(1.,57.)) + vec4(0.,1.,57.,58.);
  vec4 h = fract(sin(cell)*43758.5453);
  return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);
}
vec3 nebulaPigment(vec3 n) {
  vec3 centre = normalize(vec3(-.60,.42,-.76));
  if (dot(n,centre)<.66) return vec3(0.);
  vec3 east = normalize(cross(centre,vec3(0.,1.,0.)));
  vec2 p = vec2(dot(n,east),dot(n,cross(east,centre)));
  float edge = 1.0-smoothstep(.45,.73,length(p*vec2(1.,1.6)));
  float w = cloudNoise(p*8.0)+.36*cloudNoise(p*21.0);
  float y = p.y-.16*sin(p.x*5.5)-.15*(w-.65);
  float grain = cloudNoise(vec2(p.x*23.,y*84.)+w);
  float veil = exp(-50.*y*y)*(.18+.82*grain);
  float lane = smoothstep(.009,.062,abs(y+.025));
  float rim = exp(-1100.*(y-.062)*(y-.062))*smoothstep(.45,.87,w)*grain;
  return edge*(vec3(.026,.115,.22)*veil*lane + vec3(.34,.19,.056)*rim);
}
// A distant inclined spiral, painted in broken arcs around its luminous bulge.
vec3 spiralLight(vec2 p) {
  vec2 q = vec2(p.x+.30*p.y, (p.y-.32*p.x)*1.7);
  float r = length(q);
  if (r>1.) return vec3(0.);
  float grain = cloudNoise(q*29.);
  float angle = atan(q.y,q.x+.00001);
  float ridge = .5+.5*cos(2.*angle-8.6*log(1.+2.2*r)+.7*grain);
  float arms = pow(ridge,3.)*(1.-smoothstep(.18,1.,r))*(.25+.75*grain);
  return mix(vec3(.16,.38,.63),vec3(.92,.57,.23),exp(-4.*r))*arms
       + vec3(.96,.64,.32)*exp(-9.*r);
}

vec3 ringedGiant(vec3 sky, vec2 p) {
  // Rotate into the planet's equatorial frame. The near half of the ring
  // crosses the lit disc; the far half disappears behind the limb.
  vec2 q = mat2(.96,-.28,.28,.96)*p;
  if (abs(q.x)>2.2 || abs(q.y)>1.1) return sky;
  float r = length(q);
  if (r<1.) {
    vec3 normal = vec3(q,sqrt(max(0.,1.-r*r)));
    float light = max(0.,dot(normal,normalize(vec3(-.65,.55,.48))));
    float band = .5+.5*sin(q.y*23.+1.3*cloudNoise(normal.xz*6.));
    vec3 gas = mix(vec3(.18,.25,.38),vec3(.83,.52,.29),band*.68+.12);
    sky = mix(sky,gas*(.12+.88*light),smoothstep(0.,.022,1.-r));
  }
  float ring = length(vec2(q.x,q.y/.23));
  if (q.y<0. || r>=1.) {
    float edge = smoothstep(1.24,1.32,ring)*(1.-smoothstep(2.,2.13,ring));
    float gap = smoothstep(.015,.06,abs(ring-1.74));
    sky = mix(sky,vec3(.62,.48,.34),edge*gap*(.54+.18*cos(ring*82.)));
  }
  return sky;
}
void main() {
  vec3 n = normalize(vWorldDirection);
  vec3 sky = sampleEnvironment(n) + nebulaPigment(n);
  vec3 centre = normalize(vec3(-.60,.42,-.76));
  float depth = dot(n,centre);
  if (depth>.70) {
    vec3 east = normalize(cross(centre,vec3(0.,1.,0.)));
    vec2 chart = vec2(dot(n,east), dot(n,cross(east,centre)))/depth;
    sky += spiralLight((chart-vec2(-.34,.02))/.27);
    sky = ringedGiant(sky,(chart-vec2(.40,.095))/.070);
  }
  gl_FragColor = vec4(sky * intensity, 1.0);
  #include <colorspace_fragment>
}`;

export const dustVertex = /* glsl */`
uniform float viewportHeight;
attribute float worldSize;
attribute float opacity;
attribute float phase;
attribute vec2 paintUV;
attribute vec3 tint;
varying float vOpacity;
varying float vPhase;
varying vec2 vPaintUV;
varying vec3 vTint;
void main() {
  vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewPosition;
  gl_PointSize = clamp(worldSize * viewportHeight * .5 * projectionMatrix[1][1]
    / max(.1, -viewPosition.z), .5, 96.0);
  vOpacity = opacity; vPhase = phase; vPaintUV = paintUV; vTint = tint;
}`;

export const dustFragment = /* glsl */`
uniform sampler2D paintMap;
uniform float time;
uniform float strength;
varying float vOpacity;
varying float vPhase;
varying vec2 vPaintUV;
varying vec3 vTint;
void main() {
  vec2 p = gl_PointCoord - .5;
  float angle = vPhase * 6.283185;
  p = mat2(cos(angle), -sin(angle), sin(angle), cos(angle)) * p;
  // Irregular soft brush seeds overlap into a continuous *volume*, rather
  // than discrete dashed lines. Their centres remain fixed world positions.
  vec2 q = p * vec2(1.15, 1.85);
  float radius = length(q);
  float coverage = 1.0 - smoothstep(.16, .53, radius);
  vec3 pigment = texture2D(paintMap, vPaintUV + p * .021).rgb;
  float grain = dot(pigment, vec3(.2126, .7152, .0722));
  float alpha = coverage * vOpacity * (.5 + grain * .5) * strength;
  if (alpha < .003) discard;
  vec3 color = mix(pigment, vTint, .67);
  gl_FragColor = vec4(color, alpha);
  #include <colorspace_fragment>
}`;

export const starVertex = /* glsl */`
uniform float viewportHeight;
uniform float time;
attribute float worldSize;
attribute float phase;
attribute vec3 tint;
varying vec3 vTint;
varying float vBrightness;
void main() {
  vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewPosition;
  gl_PointSize = clamp(worldSize * viewportHeight * .5 * projectionMatrix[1][1]
    / max(.1, -viewPosition.z), 1.1, 11.0);
  vTint = tint;
  vBrightness = .76 + .24 * sin(time * (.35 + phase * .4) + phase * 50.0);
}`;

export const starFragment = /* glsl */`
varying vec3 vTint;
varying float vBrightness;
void main() {
  float radius = length(gl_PointCoord - .5) * 2.0;
  float core = exp(-radius * radius * 15.0);
  float halo = .15 * (1.0 - smoothstep(.15, 1.0, radius));
  float alpha = (core + halo) * vBrightness;
  if (alpha < .004) discard;
  gl_FragColor = vec4(vTint, alpha);
  #include <colorspace_fragment>
}`;
