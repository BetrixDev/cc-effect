import * as THREE from "three";
import type { Daylight } from "./environment/daylight";
import { FOG } from "./environment/sky";

/**
 * The world's lights and fog, lit for a time of day: a sky and ground fill, a cool rim from behind,
 * a shadow-casting key light that follows the camera, and the glow of every screen.
 */
export class Lighting {
  readonly fog = new THREE.Fog(0x22_27_38, FOG.near, FOG.far);

  private readonly key = new THREE.DirectionalLight(0xff_d9_b8, 2.1);
  private readonly fill = new THREE.HemisphereLight(0xb4_c2_f0, 0x2a_22_1e, 1.05);
  private readonly rim = new THREE.DirectionalLight(0x7d_95_ff, 0.7);
  private readonly glows: Array<{ light: THREE.PointLight; base: number }> = [];
  private readonly offset = new THREE.Vector3(-4, 9, 6);

  constructor(scene: THREE.Scene) {
    this.rim.position.set(6, 4, -9);

    this.key.castShadow = true;

    this.key.shadow.mapSize.set(2048, 2048);

    this.key.shadow.bias = -0.0004;
    this.key.shadow.normalBias = 0.02;

    const sc = this.key.shadow.camera;

    sc.left = -7;
    sc.right = 7;
    sc.top = 7;
    sc.bottom = -7;
    sc.near = 0.5;
    sc.far = 40;

    scene.add(this.fill, this.rim, this.key, this.key.target);
  }

  /** A screen's glow, to dim by day. */
  addGlow(light: THREE.PointLight) {
    this.glows.push({ light, base: light.intensity });

    return light;
  }

  setDaylight(day: Daylight) {
    this.fill.color.copy(day.hemiSky);

    this.fill.groundColor.copy(day.hemiGround);

    this.rim.color.copy(day.rimColour);

    this.key.color.copy(day.sunColour);

    this.offset.copy(day.key);

    this.fog.color.copy(day.haze);

    this.fill.intensity = day.hemi;

    this.rim.intensity = day.rim;

    this.key.intensity = day.sun;

    for (const { light, base } of this.glows) {
      light.intensity = base * day.screens;
    }
  }

  /** Keep the key light, and its shadows, on what the camera is looking at. */
  follow(target: THREE.Vector3) {
    this.key.position.copy(target).add(this.offset);

    this.key.target.position.copy(target);
  }
}
