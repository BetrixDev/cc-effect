import type * as THREE from "three";
import type { Daylight } from "./daylight";
import { buildIslands } from "./islands";
import { Kit } from "./kit";
import { flickerFlames, lantern, lanternKit } from "./props";
import { cloudSea, foliage, terrain, tree } from "./scenery";
import { decalCanvases } from "./sprites";
import { fireflies, skyDome } from "./sky";
import type { StationId } from "../stations";

const ROUTE: ReadonlyArray<StationId> = ["code", "ui", "peripherals", "me", "rpc"];

/**
 * The world around the scenes: a sky with a sun, moon and stars, a floating island under each
 * station with a floor of a fitting block, plants, trees and lanterns, a drifting cloud sea below
 * and fireflies. Every block is a real Minecraft block, drawn as original pixel art in code.
 */
export class Environment {
  private readonly kit = new Kit();
  private readonly sky = skyDome(this.kit);
  private readonly flies = fireflies(this.kit, ROUTE);
  private readonly clouds = cloudSea(this.kit);
  private readonly sway: { value: number };
  private readonly flames: Array<ReturnType<typeof lantern>>;
  private lanterns = 1;

  /** Everything to add to the scene. */
  readonly group = this.kit.group;

  constructor() {
    const islands = buildIslands();
    const decals = decalCanvases();
    const lanterns = lanternKit(this.kit);

    terrain(this.kit, [...islands.blocks, ...islands.trees.flatMap((at, i) => tree(at, i))]);

    this.sway = foliage(this.kit, islands.surfaces, [decals.shortGrass, decals.cornflower, decals.dandelion]);

    this.flames = islands.lanterns.map((at, i) => lantern(this.kit, lanterns, at, i));
  }

  /** Match the fireflies' size to the drawing buffer's height, in device pixels, and the camera's FOV. */
  setViewport(bufferHeight: number, fov: number) {
    this.flies.scale.value = bufferHeight / (2 * Math.tan((fov * Math.PI) / 360));
  }

  /** Light the sky, clouds, lanterns and fireflies for a time of day. */
  setDaylight(day: Daylight) {
    const u = this.sky.uniforms;

    u.top.value.copy(day.top);

    u.horizon.value.copy(day.horizon);

    u.glow.value.copy(day.glow);

    u.deep.value.copy(day.deep);

    u.sunDir.value.copy(day.sunDir);

    u.moonDir.value.copy(day.moonDir);

    u.glowStrength.value = day.glowStrength;

    u.sun.value = day.sunVisible;

    u.moon.value = day.moonVisible;

    u.stars.value = day.stars;

    this.clouds.material.color.copy(day.cloud);

    this.clouds.material.opacity = day.cloudOpacity;

    this.flies.opacity.value = day.fireflies;

    this.lanterns = day.lanterns;
  }

  /** Advance everything that moves; `t` is in seconds. */
  update(t: number, camera: THREE.Vector3) {
    this.sky.mesh.position.copy(camera);

    this.sky.uniforms.time.value = t;

    this.sway.value = t;

    this.flies.time.value = t;

    flickerFlames(this.flames, t, this.lanterns);

    this.clouds.drift(t);
  }

  dispose() {
    this.kit.dispose();
  }
}
