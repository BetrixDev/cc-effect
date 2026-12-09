import * as THREE from "three";
import type { Kit } from "./kit";
import { seededRandom } from "../random";
import { stationPoint } from "../stations";
import type { StationId } from "../stations";

/** The haze everything fades into: the sky dome's colour just below the horizon. */
export const HAZE = 0x22_27_38;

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
varying vec3 vDir;

void main() {
  vec3 dir = normalize(vDir);
  float y = dir.y;
  vec3 colour = y > 0.0
    ? mix(horizon, top, pow(min(y * 2.5, 1.0), 0.7))
    : mix(horizon, deep, smoothstep(0.02, 0.7, -y));

  float facing = max(dot(normalize(dir.xz), normalize(vec2(-0.55, -0.83))), 0.0);
  float warm = exp(-abs(y - 0.02) * 9.0) * (0.55 + 0.45 * facing);
  colour = mix(colour, glow, warm * 0.55);

  gl_FragColor = vec4(colour, 1.0);

  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const FIREFLY_VERTEX = `
uniform float time;
uniform float scale;
uniform vec2 fog;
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
  vAlpha = (0.12 + 0.88 * twinkle) * (1.0 - smoothstep(fog.x, fog.y, depth));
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
 * A dusk sky dome: deep blue overhead, a warm band at the horizon, and haze falling away to near
 * black below, where the islands float. Keep it centred on the camera.
 */
export const skyDome = (kit: Kit) => {
  const mat = kit.track(
    new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      uniforms: {
        top: { value: new THREE.Color(0x0b_0e_1a) },
        horizon: { value: new THREE.Color(HAZE) },
        glow: { value: new THREE.Color(0x4a_33_3f) },
        deep: { value: new THREE.Color(0x07_08_0d) },
      },
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    }),
  );

  const sky = new THREE.Mesh(kit.track(new THREE.SphereGeometry(150, 48, 24)), mat);

  sky.renderOrder = -1;

  sky.frustumCulled = false;

  kit.group.add(sky);

  return sky;
};

/** Fireflies drifting and twinkling around each station. Set `time` and `scale` as it renders. */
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

  const mat = kit.track(
    new THREE.ShaderMaterial({
      vertexShader: FIREFLY_VERTEX,
      fragmentShader: FIREFLY_FRAGMENT,
      uniforms: {
        time,
        scale,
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

  return { time, scale };
};
