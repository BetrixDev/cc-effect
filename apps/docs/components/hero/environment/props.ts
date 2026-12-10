import * as THREE from "three";
import { fixtureCanvases } from "./sprites";
import type { Kit } from "./kit";

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

const PX = 1 / 16;

const LANTERN = 0xff_b0_62;

type Flame = { readonly light: THREE.PointLight; readonly halo: THREE.Sprite; readonly phase: number };

const nearest = (kit: Kit, canvas: HTMLCanvasElement) => {
  const map = kit.track(new THREE.CanvasTexture(canvas));

  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.NearestFilter;

  return map;
};

/** Textured lantern parts, shared by every lantern. */
export const lanternKit = (kit: Kit) => {
  const faces = fixtureCanvases();
  const side = kit.pixelMaterial(faces.lanternSide);
  const lid = kit.pixelMaterial(faces.lanternLid);

  side.setValues({
    emissive: 0xff_ff_ff,
    emissiveMap: nearest(kit, faces.lanternGlow),
    emissiveIntensity: 1.1,
  });

  return { body: [side, side, lid, lid, side, side], lid };
};

/** A lantern standing on `ground`, its warm light flickering: see {@link flickerFlames}. */
export const lantern = (
  kit: Kit,
  parts: ReturnType<typeof lanternKit>,
  ground: THREE.Vector3,
  i: number,
): Flame => {
  const group = new THREE.Group();
  const body = new THREE.Mesh(kit.cube, parts.body);

  body.scale.set(6 * PX, 7 * PX, 6 * PX);

  body.position.set(0, 3.5 * PX, 0);

  body.castShadow = true;

  group.add(
    body,
    kit.part(parts.lid, v(4 * PX, 2 * PX, 4 * PX), v(0, 8 * PX, 0)),
    kit.part(parts.lid, v(PX, 2 * PX, 3 * PX), v(0, 10 * PX, 0)),
  );

  const light = kit.track(new THREE.PointLight(LANTERN, 2.8, 5.5, 2));

  light.position.set(0, 3.5 * PX, 0);

  const halo = kit.halo(LANTERN, 1.2, 0.34);

  halo.position.copy(light.position);

  group.add(light, halo);

  group.position.copy(ground);

  group.rotation.y = i * 0.7;

  kit.group.add(group);

  return { light, halo, phase: i * 2.3 };
};

/** Flicker every lantern; `t` is in seconds, and `level` dims them by day (1 at night). */
export const flickerFlames = (flames: ReadonlyArray<Flame>, t: number, level: number) => {
  for (const { light, halo, phase } of flames) {
    const f =
      Math.sin(t * 7.3 + phase) * 0.5 +
      Math.sin(t * 12.9 + phase * 2) * 0.3 +
      Math.sin(t * 2.1 + phase) * 0.2;

    light.intensity = 2.8 * (0.9 + f * 0.1) * level;

    halo.material.opacity = (0.3 + f * 0.04) * level;
  }
};
