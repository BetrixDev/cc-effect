import * as THREE from "three";
import { blockFaces } from "./blocks";
import type { BlockKind } from "./blocks";
import type { Block, Surface } from "./islands";
import type { Kit, Placement } from "./kit";
import { seededRandom } from "../random";

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

const CLOUD_SPAN = { min: -45, max: 100 } as const;

const crossedQuads = () => {
  const s = Math.SQRT1_2 / 2;
  const geo = new THREE.BufferGeometry();

  const corners = [
    [-s, -s, s, s],
    [-s, s, s, -s],
    [s, s, -s, -s],
    [s, -s, -s, s],
  ];

  const position = corners.flatMap(([x0 = 0, z0 = 0, x1 = 0, z1 = 0]) => [
    x0,
    0,
    z0,
    x1,
    0,
    z1,
    x1,
    1,
    z1,
    x0,
    1,
    z0,
  ]);

  geo.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));

  geo.setAttribute(
    "normal",
    new THREE.Float32BufferAttribute(Array.from({ length: 16 }, () => [0, 1, 0]).flat(), 3),
  );

  geo.setAttribute(
    "uv",
    new THREE.Float32BufferAttribute(
      corners.flatMap(() => [0, 0, 1, 0, 1, 1, 0, 1]),
      2,
    ),
  );

  geo.setIndex(corners.flatMap((_, q) => [0, 1, 2, 0, 2, 3].map((i) => i + q * 4)));

  return geo;
};

/** A small tree on `base` (the block above the ground): a log trunk under a rounded leaf crown. */
export const tree = (base: THREE.Vector3, seed: number): Array<Block> => {
  const rand = seededRandom(900 + seed);
  const out: Array<Block> = [];
  const height = 2 + (rand() < 0.5 ? 1 : 0);
  const top = height - 1;

  for (let y = 0; y < height; y++) {
    out.push({ kind: "oakLog", at: base.clone().add(v(0, y, 0)), shade: 0.95 });
  }

  for (let y = top; y <= top + 1; y++) {
    for (let x = -1; x <= 1; x++) {
      for (let z = -1; z <= 1; z++) {
        const corner = x !== 0 && z !== 0;
        const trunk = x === 0 && z === 0 && y <= top;

        if (!trunk && !(corner && rand() < (y === top + 1 ? 1 : 0.3))) {
          out.push({ kind: "oakLeaves", at: base.clone().add(v(x, y, z)), shade: 0.82 + rand() * 0.18 });
        }
      }
    }
  }

  return out;
};

/** Every block as instanced cubes, one mesh per kind, shaded per block. */
export const terrain = (kit: Kit, blocks: ReadonlyArray<Block>) => {
  const faces = blockFaces();
  const shared = new Map<HTMLCanvasElement, THREE.MeshStandardMaterial>();
  const byKind = new Map<BlockKind, Array<Block>>();

  for (const b of blocks) {
    byKind.set(b.kind, [...(byKind.get(b.kind) ?? []), b]);
  }

  for (const [kind, list] of byKind) {
    const options = kind === "oakLeaves" ? { alphaTest: 0.5, side: THREE.DoubleSide } : {};

    const mats = faces[kind].map((canvas) => {
      const made = shared.get(canvas) ?? kit.pixelMaterial(canvas, options);

      shared.set(canvas, made);

      return made;
    });

    const mesh = kit.instanced(kit.cube, mats, list);

    mesh.castShadow = true;
    mesh.receiveShadow = true;
  }
};

/**
 * Grass tufts and flowers on open grass, swaying in a breeze: advance `sway.value` (seconds) as
 * it renders.
 */
export const foliage = (
  kit: Kit,
  spots: ReadonlyArray<Surface>,
  canvases: ReadonlyArray<HTMLCanvasElement>,
) => {
  const geo = kit.track(crossedQuads());
  const sway = { value: 0 };

  const kinds = [
    { canvas: canvases[0], from: 0, to: 0.3, size: 0.4 },
    { canvas: canvases[1], from: 0.3, to: 0.36, size: 0.42 },
    { canvas: canvases[2], from: 0.36, to: 0.41, size: 0.42 },
  ];

  for (const [k, { canvas, from, to, size }] of kinds.entries()) {
    const chosen = spots.filter((s) => s.roll >= from && s.roll < to);

    if (canvas === undefined || chosen.length === 0) {
      continue;
    }

    const rand = seededRandom(400 + k);
    const mat = kit.pixelMaterial(canvas, { alphaTest: 0.5, roughness: 1 });

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.swayTime = sway;

      shader.vertexShader = `uniform float swayTime;\n${shader.vertexShader}`.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float swayPhase = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 1.3;
          transformed.x += sin(swayTime * 1.4 + swayPhase) * 0.07 * position.y;
          transformed.z += cos(swayTime * 1.1 + swayPhase) * 0.05 * position.y;
        #endif`,
      );
    };

    const placed = chosen.map((s): Placement => ({
      at: s.at.clone().add(v((rand() - 0.5) * 0.5, 0, (rand() - 0.5) * 0.5)),
      size: new THREE.Vector3().setScalar(size + rand() * 0.18),
      turn: new THREE.Euler(0, rand() * Math.PI, 0),
    }));

    kit.instanced(geo, mat, placed).receiveShadow = true;
  }

  return sway;
};

/**
 * A sea of soft, blocky cloud far below the islands. Call `drift` with seconds to move it; tint
 * it through `material`.
 */
export const cloudSea = (kit: Kit) => {
  const rand = seededRandom(31);
  const puffs: Array<Placement & { readonly size: THREE.Vector3 }> = [];

  for (let i = 0; i < 380; i++) {
    const at = v(
      CLOUD_SPAN.min + rand() * (CLOUD_SPAN.max - CLOUD_SPAN.min),
      -13 - rand() * 1.5,
      -75 + rand() * 105,
    );

    const w = 3 + Math.floor(rand() * 6);
    const d = 2 + Math.floor(rand() * 5);
    const shade = 0.82 + rand() * 0.18;

    puffs.push({ at, size: v(w, 1, d), shade });

    if (rand() < 0.55) {
      puffs.push({
        at: at
          .clone()
          .add(v(Math.floor((rand() - 0.5) * w * 0.5), 0.75, Math.floor((rand() - 0.5) * d * 0.5))),
        size: v(Math.max(1, w - 2), 0.5, Math.max(1, d - 2)),
        shade: Math.min(1, shade + 0.06),
      });
    }
  }

  const mat = kit.track(
    new THREE.MeshLambertMaterial({ color: 0x9a_a4_c8, transparent: true, opacity: 0.42, depthWrite: false }),
  );

  const mesh = kit.instanced(kit.cube, mat, puffs);
  const dummy = new THREE.Object3D();
  const span = CLOUD_SPAN.max - CLOUD_SPAN.min;

  mesh.frustumCulled = false;

  const drift = (t: number) => {
    const offset = t * 0.22;

    for (const [i, { at, size }] of puffs.entries()) {
      dummy.position.set(
        ((((at.x - CLOUD_SPAN.min + offset) % span) + span) % span) + CLOUD_SPAN.min,
        at.y,
        at.z,
      );

      dummy.scale.copy(size);

      dummy.updateMatrix();

      mesh.setMatrixAt(i, dummy.matrix);
    }

    mesh.instanceMatrix.needsUpdate = true;
  };

  return { drift, material: mat };
};
