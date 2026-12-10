import * as THREE from "three";

type Palette = {
  readonly top: number;
  readonly horizon: number;
  readonly glow: number;
  readonly deep: number;
  readonly haze: number;
  readonly hemiSky: number;
  readonly hemiGround: number;
  readonly rimColour: number;
  readonly sunColour: number;
  readonly cloud: number;
  readonly glowStrength: number;
  readonly hemi: number;
  readonly rim: number;
  readonly sun: number;
  readonly cloudOpacity: number;
  readonly lanterns: number;
  readonly fireflies: number;
  readonly screens: number;
  readonly stars: number;
};

const NIGHT: Palette = {
  top: 0x0b_0e_1a,
  horizon: 0x22_27_38,
  glow: 0x4a_33_3f,
  deep: 0x07_08_0d,
  haze: 0x22_27_38,
  hemiSky: 0xb4_c2_f0,
  hemiGround: 0x2a_22_1e,
  rimColour: 0x7d_95_ff,
  sunColour: 0xff_d9_b8,
  cloud: 0x9a_a4_c8,
  glowStrength: 0.55,
  hemi: 1.05,
  rim: 0.7,
  sun: 2.1,
  cloudOpacity: 0.42,
  lanterns: 1,
  fireflies: 1,
  screens: 1,
  stars: 1,
};

const DAY: Palette = {
  top: 0x4f_8f_e0,
  horizon: 0xc4_dc_f2,
  glow: 0xff_e6_c2,
  deep: 0x8c_b4_e2,
  haze: 0xc4_dc_f2,
  hemiSky: 0xe2_ee_ff,
  hemiGround: 0x6e_62_50,
  rimColour: 0xd6_e4_ff,
  sunColour: 0xff_f4_e0,
  cloud: 0xff_ff_ff,
  glowStrength: 0.3,
  hemi: 1.35,
  rim: 0.35,
  sun: 2.8,
  cloudOpacity: 0.85,
  lanterns: 0.2,
  fireflies: 0,
  screens: 0.45,
  stars: 0,
};

const SUNRISE = 0xff_8a_4c;

const KEY = { radius: 7.2, night: Math.atan2(6, -4), day: Math.atan2(5, 4), height: 9 } as const;

type ColourKey =
  | "top"
  | "horizon"
  | "glow"
  | "deep"
  | "haze"
  | "hemiSky"
  | "hemiGround"
  | "rimColour"
  | "sunColour"
  | "cloud";

type Arc = { readonly from: number; readonly to: number; readonly turn: number };

const ARC: Readonly<Record<"sun" | "moon", Arc>> = {
  sun: { from: THREE.MathUtils.degToRad(-55), to: THREE.MathUtils.degToRad(40), turn: 0.4 },
  moon: { from: THREE.MathUtils.degToRad(-9), to: THREE.MathUtils.degToRad(35), turn: 0.55 },
};

const LOOK = new THREE.Vector3(-0.53, 0, -0.85).normalize();
const RIGHT = new THREE.Vector3(0.85, 0, -0.53).normalize();

const lerp = THREE.MathUtils.lerp;

const along = (out: THREE.Vector3, arc: Arc, d: number) => {
  const elevation = lerp(arc.from, arc.to, d);
  const flat = LOOK.clone().addScaledVector(RIGHT, arc.turn).normalize();

  return out.copy(flat).multiplyScalar(Math.cos(elevation)).setY(Math.sin(elevation));
};

/**
 * Every value that changes between night and day, mixed for `d` (0 is night, 1 is day). Call
 * {@link set}, then read the colours, levels and the sun and moon's directions in the sky.
 */
export class Daylight {
  readonly top = new THREE.Color();
  readonly horizon = new THREE.Color();
  readonly glow = new THREE.Color();
  readonly deep = new THREE.Color();
  readonly haze = new THREE.Color();
  readonly hemiSky = new THREE.Color();
  readonly hemiGround = new THREE.Color();
  readonly rimColour = new THREE.Color();
  readonly sunColour = new THREE.Color();
  readonly cloud = new THREE.Color();

  readonly sunDir = new THREE.Vector3();
  readonly moonDir = new THREE.Vector3();

  /** Where the key light sits around the camera's target: the moon's side by night, the sun's by day. */
  readonly key = new THREE.Vector3();

  /** How far the sun is through its rise: 0 and 1 at either end, 1 halfway. */
  twilight = 0;
  glowStrength = 0;
  hemi = 0;
  rim = 0;
  sun = 0;
  cloudOpacity = 0;
  lanterns = 0;
  fireflies = 0;
  screens = 0;
  stars = 0;
  sunVisible = 0;
  moonVisible = 0;

  private readonly scratch = new THREE.Color();
  private readonly sunrise = new THREE.Color(SUNRISE);
  private readonly mixes: ReadonlyArray<readonly [THREE.Color, ColourKey, number]> = [
    [this.top, "top", 0],
    [this.horizon, "horizon", 0],
    [this.glow, "glow", 0.85],
    [this.deep, "deep", 0],
    [this.haze, "haze", 0.18],
    [this.hemiSky, "hemiSky", 0],
    [this.hemiGround, "hemiGround", 0],
    [this.rimColour, "rimColour", 0],
    [this.sunColour, "sunColour", 0.5],
    [this.cloud, "cloud", 0.35],
  ];

  constructor(d = 0) {
    this.set(d);
  }

  set(d: number) {
    const level = (key: keyof Palette) => lerp(NIGHT[key], DAY[key], d);

    this.twilight = Math.sin(Math.PI * d);

    for (const [out, key, flare] of this.mixes) {
      out
        .setHex(NIGHT[key])
        .lerp(this.scratch.setHex(DAY[key]), d)
        .lerp(this.sunrise, this.twilight * flare);
    }

    this.glowStrength = level("glowStrength") + this.twilight * 0.4;
    this.hemi = level("hemi");
    this.rim = level("rim");
    this.sun = level("sun") * (1 - this.twilight * 0.3);
    this.cloudOpacity = level("cloudOpacity");
    this.lanterns = level("lanterns");
    this.fireflies = level("fireflies");
    this.screens = level("screens");
    this.stars = level("stars") ** 2;

    this.sunVisible = THREE.MathUtils.smoothstep(d, 0.05, 0.35);
    this.moonVisible = 1 - THREE.MathUtils.smoothstep(d, 0.3, 0.7);

    along(this.sunDir, ARC.sun, d);

    along(this.moonDir, ARC.moon, d);

    const angle = lerp(KEY.night, KEY.day, d);

    this.key.set(
      Math.cos(angle) * KEY.radius,
      KEY.height + d - this.twilight * 4,
      Math.sin(angle) * KEY.radius,
    );

    return this;
  }
}
