import * as THREE from "three";
import type { BlockKind } from "./blocks";
import { seededRandom } from "../random";
import { stationPoint } from "../stations";
import type { StationId } from "../stations";

type Cell = readonly [x: number, z: number];

type PadKind = "stoneBricks" | "smoothStone" | "oakPlanks" | "deepslateTiles" | "cutCopper";

type IslandSpec = {
  readonly station: StationId;
  readonly seed: number;
  readonly centre: Cell;
  readonly radius: Cell;
  readonly depth: number;
  readonly clip?: readonly [minX: number, maxX: number];
  readonly pad: { readonly kind: PadKind; readonly x: Cell; readonly z: Cell };
  readonly trees: ReadonlyArray<Cell>;
  readonly lantern: Cell;
};

const ISLANDS: ReadonlyArray<IslandSpec> = [
  {
    station: "code",
    seed: 1,
    centre: [0.5, -0.8],
    radius: [4.4, 3.6],
    depth: 6,
    pad: { kind: "stoneBricks", x: [-1, 1], z: [-1, 1] },
    trees: [[3, -3]],
    lantern: [-1, -1],
  },
  {
    station: "ui",
    seed: 2,
    centre: [1.5, -0.6],
    radius: [5.4, 3.6],
    depth: 6,
    pad: { kind: "smoothStone", x: [-1, 4], z: [-1, 1] },
    trees: [[5, -2]],
    lantern: [-1, -1],
  },
  {
    station: "peripherals",
    seed: 3,
    centre: [0, -0.8],
    radius: [4.6, 3.6],
    depth: 6,
    pad: { kind: "oakPlanks", x: [-2, 2], z: [-1, 1] },
    trees: [[3, -3]],
    lantern: [-2, -1],
  },
  {
    station: "me",
    seed: 4,
    centre: [1, -0.6],
    radius: [4.8, 3.5],
    depth: 7,
    pad: { kind: "deepslateTiles", x: [-1, 3], z: [-1, 1] },
    trees: [],
    lantern: [3, -1],
  },
  {
    station: "rpc",
    seed: 5,
    centre: [-0.6, -0.5],
    radius: [3.2, 3],
    depth: 5,
    clip: [-9, 1],
    pad: { kind: "cutCopper", x: [-1, 1], z: [-1, 1] },
    trees: [],
    lantern: [-1, -1],
  },
  {
    station: "rpc",
    seed: 6,
    centre: [6.4, -0.5],
    radius: [3.4, 3],
    depth: 5,
    clip: [4, 20],
    pad: { kind: "cutCopper", x: [4, 7], z: [-1, 1] },
    trees: [[8, -2]],
    lantern: [7, -1],
  },
];

/** A terrain block: what it is, where, and how dark (1 on top, fading towards the island's tip). */
export type Block = { readonly kind: BlockKind; readonly at: THREE.Vector3; readonly shade: number };

/** A grass block's top, free for foliage. */
export type Surface = { readonly at: THREE.Vector3; readonly roll: number };

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

const key = (x: number, z: number) => `${x},${z}`;

const inRange = (n: number, [lo, hi]: Cell) => n >= lo && n <= hi;

const below = (k: number, roll: number): BlockKind => {
  if (k < 3) {
    return "dirt";
  }

  if (roll < 0.06) {
    return "coalOre";
  }

  return roll < 0.09 ? "ironOre" : "stone";
};

/** Generate every island: its blocks, open grass for plants, and spots for trees and lanterns. */
export const buildIslands = () => {
  const blocks: Array<Block> = [];
  const surfaces: Array<Surface> = [];
  const trees: Array<THREE.Vector3> = [];
  const lanterns: Array<THREE.Vector3> = [];

  for (const spec of ISLANDS) {
    const rand = seededRandom(spec.seed * 7919);
    const [cx, cz] = spec.centre;
    const [rx, rz] = spec.radius;
    const cells = new Map<string, { x: number; z: number; e: number }>();
    const onPad = (x: number, z: number) => inRange(x, spec.pad.x) && inRange(z, spec.pad.z);
    const clipped = (x: number) => spec.clip !== undefined && !inRange(x, spec.clip);
    const at = (x: number, y: number, z: number) => stationPoint(spec.station, v(x, y, z));
    const taken = new Set([...spec.trees, spec.lantern].map(([x, z]) => key(x, z)));

    for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx + 1); x++) {
      for (let z = Math.floor(cz - rz - 1); z <= Math.ceil(cz + rz + 1); z++) {
        const e = ((x - cx) / rx) ** 2 + ((z - cz) / rz) ** 2;
        const wobble = (rand() - 0.5) * 0.45;

        if (onPad(x, z) || taken.has(key(x, z)) || (e < 1 + wobble && !clipped(x))) {
          cells.set(key(x, z), { x, z, e: Math.min(e, 1) });
        }
      }
    }

    for (const { x, z, e } of cells.values()) {
      const lump = rand() < 0.12 ? 2 : 0;
      const depth = Math.max(2, Math.round((1 - e) ** 0.7 * spec.depth + rand() * 1.5) + lump);
      const pad = onPad(x, z);

      for (let k = 0; k < depth; k++) {
        const kind: BlockKind = k === 0 ? (pad ? spec.pad.kind : "grass") : below(k, rand());
        const shade = Math.max(0.3, 1 - k * 0.12) * (0.93 + rand() * 0.07);

        blocks.push({ kind, at: at(x, -1 - k, z), shade });
      }

      if (!pad && !taken.has(key(x, z))) {
        surfaces.push({ at: at(x, -0.5, z), roll: rand() });
      }
    }

    for (const [x, z] of spec.trees) {
      trees.push(at(x, 0, z));
    }

    lanterns.push(at(spec.lantern[0], -0.5, spec.lantern[1]));
  }

  return { blocks, surfaces, trees, lanterns };
};
