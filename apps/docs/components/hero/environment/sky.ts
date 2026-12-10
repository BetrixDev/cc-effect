import * as THREE from "three";
import type { Kit } from "./kit";
import { seededRandom } from "../random";
import { stationPoint } from "../stations";
import type { StationId } from "../stations";

/** Fog distances: near enough to soften neighbouring islands, far enough to see them in flight. */
export const FOG = { near: 14, far: 46 } as const;

const SKY_VERTEX = `
varying vec3 vDir;

void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_FRAGMENT = `
uniform vec3 top;
uniform vec3 horizon;
uniform vec3 glow;
uniform vec3 deep;
uniform float glowStrength;
uniform vec3 sunDir;
uniform vec3 moonDir;
uniform float sun;
uniform float moon;
uniform float stars;
uniform float time;
varying vec3 vDir;

float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

vec2 facePlane(vec3 dir, vec3 centre) {
  vec3 right = normalize(cross(centre, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(right, centre);
  return vec2(dot(dir, right), dot(dir, up));
}

void main() {
  vec3 dir = normalize(vDir);
  float y = dir.y;
  vec3 colour = y > 0.0
    ? mix(horizon, top, pow(min(y * 2.5, 1.0), 0.7))
    : mix(horizon, deep, smoothstep(0.02, 0.7, -y));

  float facing = max(dot(normalize(dir.xz), normalize(vec2(-0.55, -0.83))), 0.0);
  float warm = exp(-abs(y - 0.02) * 9.0) * (0.55 + 0.45 * facing);
  colour = mix(colour, glow, min(warm * glowStrength, 1.0));

  if (stars > 0.001) {
    vec3 grid = dir * 150.0;
    vec3 cell = floor(grid);
    float h = hash(cell);
    float d = length(grid - cell - 0.5);
    float twinkle = 0.55 + 0.45 * sin(time * (0.7 + h * 2.3) + h * 60.0);
    float star = step(0.975, h) * smoothstep(0.32, 0.08, d) * twinkle;
    float clear = 1.0 - exp(-abs(y - 0.02) * 7.0);
    colour += vec3(0.86, 0.9, 1.0) * star * clear * stars;
  }

  float sunFacing = dot(dir, sunDir);
  if (sun > 0.001 && sunFacing > 0.0) {
    vec2 q = abs(facePlane(dir, sunDir));
    float disc = 1.0 - smoothstep(0.042, 0.046, max(q.x, q.y));
    float bloom = pow(sunFacing, 180.0) * 0.7 + pow(sunFacing, 14.0) * 0.22;
    colour += (vec3(1.6, 1.45, 1.1) * disc + glow * bloom) * sun;
  }

  float moonFacing = dot(dir, moonDir);
  if (moon > 0.001 && moonFacing > 0.0) {
    vec2 q = facePlane(dir, moonDir);
    float size = 0.03;
    float disc = 1.0 - smoothstep(size, size + 0.003, max(abs(q.x), abs(q.y)));
    vec2 pixel = floor((q / size + 1.0) * 2.0);
    float crater = step(0.62, hash(vec3(pixel, 7.0)));
    vec3 face = mix(vec3(0.92, 0.94, 1.0), vec3(0.62, 0.66, 0.78), crater);
    float halo = pow(moonFacing, 260.0) * 0.3;
    colour = mix(colour, face, disc * moon) + vec3(0.6, 0.68, 0.9) * halo * moon;
  }

  gl_FragColor = vec4(colour, 1.0);

  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const FIREFLY_VERTEX = `
uniform float time;
uniform float scale;
uniform vec2 fog;
uniform float opacity;
attribute float phase;
varying float vAlpha;

void main() {
  vec3 p = position + vec3(
    sin(time * 0.31 + phase * 6.0) * 0.55,
    sin(time * 0.53 + phase * 11.0) * 0.28,
    cos(time * 0.27 + phase * 8.0) * 0.55
  );
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float depth = -mv.z;

  gl_Position = projectionMatrix * mv;
  gl_PointSize = scale * 0.24 / depth;

  float twinkle = pow(0.5 + 0.5 * sin(time * (0.8 + phase * 0.9) + phase * 20.0), 3.0);
  vAlpha = opacity * (0.12 + 0.88 * twinkle) * (1.0 - smoothstep(fog.x, fog.y, depth));
}
`;

const FIREFLY_FRAGMENT = `
uniform vec3 colour;
varying float vAlpha;

void main() {
  vec2 c = gl_PointCoord - 0.5;
  float core = step(max(abs(c.x), abs(c.y)), 0.045);
  float halo = pow(max(0.0, 1.0 - length(c) * 2.0), 2.6) * 0.45;

  gl_FragColor = vec4(colour * (core + halo) * vAlpha, 1.0);
}
`;

/**
 * The sky dome: a gradient from overhead down through a glowing band at the horizon to haze far
 * below, where the islands float, with a sun, a moon and stars. Every colour and level is a
 * uniform: see {@link Daylight}. Keep it centred on the camera.
 */
export const skyDome = (kit: Kit) => {
  const uniforms = {
    top: { value: new THREE.Color() },
    horizon: { value: new THREE.Color() },
    glow: { value: new THREE.Color() },
    deep: { value: new THREE.Color() },
    glowStrength: { value: 0 },
    sunDir: { value: new THREE.Vector3(0, 1, 0) },
    moonDir: { value: new THREE.Vector3(0, 1, 0) },
    sun: { value: 0 },
    moon: { value: 0 },
    stars: { value: 0 },
    time: { value: 0 },
  };

  const mat = kit.track(
    new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    }),
  );

  const mesh = new THREE.Mesh(kit.track(new THREE.SphereGeometry(150, 48, 24)), mat);

  mesh.renderOrder = -1;

  mesh.frustumCulled = false;

  kit.group.add(mesh);

  return { mesh, uniforms };
};

/**
 * Fireflies drifting and twinkling around each station. Set `time` and `scale` as it renders, and
 * `opacity` to fade them out by day.
 */
export const fireflies = (kit: Kit, stations: ReadonlyArray<StationId>) => {
  const rand = seededRandom(57);
  const positions: Array<number> = [];
  const phases: Array<number> = [];

  for (const id of stations) {
    for (let i = 0; i < 34; i++) {
      const p = stationPoint(id, new THREE.Vector3(-5 + rand() * 13, -0.2 + rand() * 2.8, -4.5 + rand() * 7));

      positions.push(p.x, p.y, p.z);

      phases.push(rand());
    }
  }

  const geo = kit.track(new THREE.BufferGeometry());

  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));

  geo.setAttribute("phase", new THREE.Float32BufferAttribute(phases, 1));

  const time = { value: 0 };
  const scale = { value: 1000 };
  const opacity = { value: 1 };

  const mat = kit.track(
    new THREE.ShaderMaterial({
      vertexShader: FIREFLY_VERTEX,
      fragmentShader: FIREFLY_FRAGMENT,
      uniforms: {
        time,
        scale,
        opacity,
        fog: { value: new THREE.Vector2(FOG.near, FOG.far) },
        colour: { value: new THREE.Color(0.86, 0.95, 0.5) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );

  const points = new THREE.Points(geo, mat);

  points.frustumCulled = false;

  kit.group.add(points);

  return { time, scale, opacity };
};
