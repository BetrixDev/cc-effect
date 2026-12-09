import * as THREE from "three";
import { fixtureCanvases } from "./sprites";
import type { Kit } from "./kit";
import { stationPoint } from "../stations";

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

const PX = 1 / 16;

const LANTERN = 0xff_b0_62;

const REDSTONE = [1, 2] as const;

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

/** Flicker every lantern; `t` is in seconds. */
export const flickerFlames = (flames: ReadonlyArray<Flame>, t: number) => {
  for (const { light, halo, phase } of flames) {
    const f =
      Math.sin(t * 7.3 + phase) * 0.5 +
      Math.sin(t * 12.9 + phase * 2) * 0.3 +
      Math.sin(t * 2.1 + phase) * 0.2;

    light.intensity = 2.8 * (0.9 + f * 0.1);

    halo.material.opacity = 0.3 + f * 0.04;
  }
};

/** Redstone dust running into the code computer's side from a redstone torch. Returns the cells it covers. */
export const redstone = (kit: Kit, dustCanvas: HTMLCanvasElement) => {
  const faces = fixtureCanvases();

  const dust = kit.track(
    new THREE.MeshBasicMaterial({
      map: nearest(kit, dustCanvas),
      transparent: true,
      alphaTest: 0.3,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );

  const decal = new THREE.Mesh(kit.track(new THREE.PlaneGeometry(1, 1)), dust);

  decal.rotation.x = -Math.PI / 2;

  decal.position.copy(stationPoint("code", v(REDSTONE[0], -0.495, 0)));

  const stick = kit.pixelMaterial(faces.torchStick);

  const flame = kit.track(
    new THREE.MeshBasicMaterial({ map: nearest(kit, faces.torchFlame), toneMapped: false }),
  );

  const torch = stationPoint("code", v(REDSTONE[1], -0.5, 0));
  const halo = kit.halo(0xff_3a_20, 0.9, 0.5);

  halo.position.copy(torch).add(v(0, 9 * PX, 0));

  kit.group.add(
    decal,
    kit.part(stick, v(2 * PX, 8 * PX, 2 * PX), torch.clone().add(v(0, 4 * PX, 0))),
    kit.part(flame, v(2 * PX, 2 * PX, 2 * PX), torch.clone().add(v(0, 9 * PX, 0))),
    halo,
  );

  return REDSTONE.map((x) => stationPoint("code", v(x, -0.5, 0)));
};
