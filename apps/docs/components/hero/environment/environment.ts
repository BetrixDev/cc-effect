import type * as THREE from "three";
import { buildIslands } from "./islands";
import { Kit } from "./kit";
import { flickerFlames, lantern, lanternKit, redstone } from "./props";
import { cloudSea, foliage, terrain, tree } from "./scenery";
import { decalCanvases } from "./sprites";
import { fireflies, skyDome } from "./sky";
import type { StationId } from "../stations";

const ROUTE: ReadonlyArray<StationId> = ["code", "ui", "peripherals", "me", "rpc"];

/**
 * The world around the scenes: a dusk sky, a floating island under each station with a floor of a
 * fitting block, plants, trees and lanterns, a drifting cloud sea below and fireflies. Every block
 * is a real Minecraft block, drawn as original pixel art in code.
 */
export class Environment {
  private readonly kit = new Kit();
  private readonly sky = skyDome(this.kit);
  private readonly flies = fireflies(this.kit, ROUTE);
  private readonly drift = cloudSea(this.kit);
  private readonly sway: { value: number };
  private readonly flames: Array<ReturnType<typeof lantern>>;

  /** Everything to add to the scene. */
  readonly group = this.kit.group;

  constructor() {
    const islands = buildIslands();
    const decals = decalCanvases();
    const clear = redstone(this.kit, decals.dust);
    const lanterns = lanternKit(this.kit);

    terrain(this.kit, [...islands.blocks, ...islands.trees.flatMap((at, i) => tree(at, i))]);

    this.sway = foliage(
      this.kit,
      islands.surfaces.filter((s) => clear.every((c) => c.distanceTo(s.at) > 0.8)),
      [decals.shortGrass, decals.cornflower, decals.dandelion],
    );

    this.flames = islands.lanterns.map((at, i) => lantern(this.kit, lanterns, at, i));
  }

  /** Match the fireflies' size to the drawing buffer's height, in device pixels, and the camera's FOV. */
  setViewport(bufferHeight: number, fov: number) {
    this.flies.scale.value = bufferHeight / (2 * Math.tan((fov * Math.PI) / 360));
  }

  /** Advance everything that moves; `t` is in seconds. */
  update(t: number, camera: THREE.Vector3) {
    this.sky.position.copy(camera);

    this.sway.value = t;

    this.flies.time.value = t;

    flickerFlames(this.flames, t);

    this.drift(t);
  }

  dispose() {
    this.kit.dispose();
  }
}
