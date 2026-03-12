import { useMemo, useRef, useEffect, useCallback, useState } from "react";
import { useFrame, useThree, extend } from "@react-three/fiber";
import * as THREE from "three";

// ─── Physics ───────────────────────────────────────────────────────────────
export interface FogParams {
  temp: number;    // °C
  wind: number;    // m/s
  humid: number;   // 0–100
  smoke: number;   // 0–100
}

export interface FogStats {
  sigma: number;
  smokeFrac: number;
  fogHeight: number;
  windDisp: number;
  spread: string;
  lwc: number;
  ss: number;
  type: string;
  visibilityKm: number;
}

export function computeFog(p: FogParams): FogStats {
  const es = 6.1078 * Math.exp((17.27 * p.temp) / (p.temp + 237.3));
  const e  = (p.humid / 100) * es;
  const logE = Math.log(Math.max(e, 0.0001) / 6.1078);
  const Td = (237.3 * logE) / (17.27 - logE);
  const spread = p.temp - Td;
  const dewFactor = Math.pow(Math.max(0, 1 - spread / 8), 3);
  const humidityFactor = Math.pow(p.humid / 100, 1.3);
  const lwc = dewFactor * humidityFactor * 0.9;
  const windDisp = 1 / (1 + Math.pow(p.wind / 4, 1.8));
  const tempMod  = 1 + 0.7 * Math.exp(-Math.pow((p.temp - 2) / 6, 2));
  const sf = lwc * windDisp * tempMod * 1.6;
  const ss = Math.pow(p.smoke / 100, 1.2) * 5.0;
  const sigma = sf + ss;
  const smokeFrac = Math.min(1, ss / (sigma + 0.001));
  const fogHeight = 0.05 + humidityFactor * 0.9;
  const visibilityKm = 3.0 / Math.max(sigma, 0.03);

  let type = "CLEAR";
  if (p.smoke > 15 && ss > 0.3)  type = "SMOKE";
  else if (sigma > 2.5)          type = "THICK FOG";
  else if (sigma > 0.9)          type = "DENSE FOG";
  else if (sigma > 0.18)         type = "FOG";
  else if (sigma > 0.04)         type = "MIST";

  return {
    sigma,
    smokeFrac,
    fogHeight,
    windDisp,
    spread: spread.toFixed(1),
    lwc,
    ss,
    type,
    visibilityKm,
  };
}

// ─── GLSL ──────────────────────────────────────────────────────────────────
const VOL_VERT = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const VOL_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;

uniform sampler2D u_scene;
uniform sampler2D u_depth;
uniform mat4 u_invProj;
uniform mat4 u_invView;
uniform vec3 u_camPos;
uniform float u_time;
uniform float u_sigma;
uniform float u_smokeFrac;
uniform float u_fogH;
uniform float u_wind;
uniform float u_humid;
uniform vec2 u_res;

// ---- noise ----
float h(float n){ return fract(sin(n)*43758.5453); }
float n3(vec3 p){
  vec3 f=fract(p), i=floor(p);
  f=f*f*(3.0-2.0*f);
  float n=i.x+i.y*57.0+i.z*113.0;
  return mix(
    mix(mix(h(n),h(n+1.0),f.x),mix(h(n+57.0),h(n+58.0),f.x),f.y),
    mix(mix(h(n+113.0),h(n+114.0),f.x),mix(h(n+170.0),h(n+171.0),f.x),f.y),
    f.z);
}
float fbm(vec3 p){
  float v=0.0,a=0.5;
  for(int i=0;i<5;i++){v+=a*n3(p);p=p*2.03+vec3(1.7,9.2,3.4);a*=0.48;}
  return v;
}

// ---- depth reconstruction ----
vec3 worldPosFromDepth(float depth, vec2 uv){
  // NDC
  vec4 ndc = vec4(uv*2.0-1.0, depth*2.0-1.0, 1.0);
  vec4 viewPos = u_invProj * ndc;
  viewPos /= viewPos.w;
  vec4 worldPos = u_invView * viewPos;
  return worldPos.xyz;
}

void main(){
  vec4 sceneCol = texture2D(u_scene, vUv);
  float depth   = texture2D(u_depth, vUv).r;

  if(u_sigma < 0.005){
    gl_FragColor = sceneCol;
    return;
  }

  // Reconstruct world-space ray endpoint from depth
  vec3 worldPos = worldPosFromDepth(depth, vUv);
  vec3 rd = normalize(worldPos - u_camPos);
  float rayLen = length(worldPos - u_camPos);
  // Cap to avoid marching forever through skybox
  bool hitGeom = depth < 0.9999;
  float maxDist = hitGeom ? min(rayLen, 120.0) : 80.0;

  // March through volumetric fog
  float drift = u_time * u_wind * 0.02;
  vec3  sunDir = normalize(vec3(0.35, 0.65, 0.45));

  const int STEPS = 40;
  float ds = maxDist / float(STEPS);
  float T  = 1.0;
  vec3  acc = vec3(0.0);
  float cosA = dot(rd, sunDir);
  // Henyey-Greenstein
  float g  = mix(0.5, 0.2, u_smokeFrac);
  float g2 = g*g;
  float ph = (1.0-g2)/(4.0*3.14159*pow(max(0.001, 1.0+g2-2.0*g*cosA),1.5));
  vec3  sunColor = mix(vec3(1.0,0.95,0.80), vec3(0.8,0.6,0.2), u_smokeFrac*0.4);
  vec3  fogColor = mix(vec3(0.82,0.87,0.92), vec3(0.14,0.13,0.15), u_smokeFrac);

  for(int i=0;i<STEPS;i++){
    float s = (float(i)+0.5)*ds;
    if(s > maxDist) break;
    vec3 p = u_camPos + rd*s;

    // Height-based density — fog hugs the ground (y=0 in world space)
    float wy = p.y;
    float heightDecay = exp(-max(0.0, wy / max(u_fogH*8.0, 0.5)) * 1.2);
    float hf = heightDecay * (0.3 + 0.7*(u_humid/100.0));
    if(hf < 0.002) continue;

    // Spatial noise
    vec3 np = vec3(p.x*0.18+drift*0.15, p.y*0.22, p.z*0.18+drift);
    float dn = fbm(np + vec3(0.0, u_time*0.004, 0.0));
    float thr = mix(0.60, 0.22, clamp(u_sigma/3.0,0.0,1.0));
    dn = max(0.0, dn - thr)/(1.0-thr);
    dn = pow(dn,1.1)*hf;
    if(dn < 0.001) continue;

    float ext  = u_sigma * dn * ds * 0.08; // scale for world-unit distances
    float dT   = exp(-ext);
    float contrib = T*(1.0-dT);

    // Simple shadow: sample noise toward sun
    vec3 shP = np + sunDir*0.4;
    float shD = fbm(shP);
    shD = max(0.0, shD-thr)/(1.0-thr);
    float shadow = exp(-u_sigma*shD*0.4);

    vec3 skyLight = mix(vec3(0.45,0.56,0.72), vec3(0.50,0.55,0.62), u_smokeFrac*0.6);
    vec3 lit = fogColor*(skyLight + sunColor*ph*shadow*0.6);

    acc += contrib * lit;
    T   *= dT;
    if(T < 0.003) break;
  }

  // Blend fog over scene
  vec3 result = sceneCol.rgb * T + acc;
  gl_FragColor = vec4(result, sceneCol.a);
}
`;

// ─── Component ─────────────────────────────────────────────────────────────
interface VolumetricFogPassProps {
  params: FogParams;
}

export function VolumetricFogPass({ params }: VolumetricFogPassProps) {
  const { gl, scene, camera, size } = useThree();

  // Single render target: color + depth (default format to avoid white screen from HalfFloat)
  const sceneTarget = useMemo(() => {
    const rt = new THREE.WebGLRenderTarget(size.width, size.height, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    rt.depthTexture = new THREE.DepthTexture(size.width, size.height);
    rt.depthTexture.type = THREE.UnsignedShortType;
    return rt;
  }, []);

  // Fullscreen quad material
  const material = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: VOL_VERT,
    fragmentShader: VOL_FRAG,
    uniforms: {
      u_scene:      { value: null },
      u_depth:      { value: null },
      u_invProj:    { value: new THREE.Matrix4() },
      u_invView:    { value: new THREE.Matrix4() },
      u_camPos:     { value: new THREE.Vector3() },
      u_time:       { value: 0 },
      u_sigma:      { value: 0 },
      u_smokeFrac:  { value: 0 },
      u_fogH:       { value: 0.5 },
      u_wind:       { value: 5 },
      u_humid:      { value: 70 },
      u_res:        { value: new THREE.Vector2(size.width, size.height) },
    },
    depthTest: false,
    depthWrite: false,
  }), []);

  // Fullscreen quad geometry
  const quad = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(
      [-1,-1,0, 3,-1,0, -1,3,0], 3
    ));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(
      [0,0, 2,0, 0,2], 2
    ));
    return new THREE.Mesh(geo, material);
  }, [material]);

  const quadScene = useMemo(() => {
    const s = new THREE.Scene();
    s.add(quad);
    return s;
  }, [quad]);
  const quadCam = useMemo(() => new THREE.OrthographicCamera(-1,1,1,-1,0,1), []);

  // Resize
  useEffect(() => {
    sceneTarget.setSize(size.width, size.height);
    if (sceneTarget.depthTexture) {
      sceneTarget.depthTexture.setSize(size.width, size.height);
    }
    material.uniforms.u_res.value.set(size.width, size.height);
  }, [size.width, size.height]);

  // Compute fog stats
  const statsRef = useRef(computeFog(params));
  useEffect(() => { statsRef.current = computeFog(params); }, [params]);

  // Pass 1 (priority -1): render scene into our target first so Spark splats are captured
  useFrame(() => {
    if (size.width < 1 || size.height < 1) return;
    const clearColor = gl.getClearColor(new THREE.Color());
    const clearAlpha = gl.getClearAlpha();
    gl.setClearColor(0x000000, 1);
    gl.setRenderTarget(sceneTarget);
    gl.render(scene, camera);
    gl.setRenderTarget(null);
    gl.setClearColor(clearColor, clearAlpha);
  }, -1);

  // Pass 2 (priority 1): composite fog over the captured scene and draw to screen
  useFrame(({ clock }) => {
    const stats = statsRef.current;
    if (size.width < 1 || size.height < 1) return;

    gl.setRenderTarget(null);
    const prevClear = gl.getClearColor(new THREE.Color());
    const prevAlpha = gl.getClearAlpha();
    gl.setClearColor(0x000000, 1);
    gl.clear(true, true, false);
    gl.setClearColor(prevClear, prevAlpha);

    // Fog uniforms
    const u = material.uniforms;
    u.u_time.value       = clock.getElapsedTime();
    u.u_sigma.value      = stats.sigma;
    u.u_smokeFrac.value  = stats.smokeFrac;
    u.u_fogH.value       = stats.fogHeight;
    u.u_wind.value       = params.wind;
    u.u_humid.value      = params.humid;
    u.u_scene.value      = sceneTarget.texture;
    u.u_depth.value      = sceneTarget.depthTexture!;
    u.u_invProj.value.copy(camera.projectionMatrixInverse);
    u.u_invView.value.copy(camera.matrixWorld);
    u.u_camPos.value.setFromMatrixPosition(camera.matrixWorld);

    gl.render(quadScene, quadCam);
    // Priority 0 so R3F runs the default scene render after this — ensures city + HUD stay visible
    // (with priority 1 the fog pass can show white if the scene target isn’t ready.)
  }, 1);

  return null;
}
