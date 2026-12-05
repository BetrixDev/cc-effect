import { animate } from "animejs";
import * as THREE from "three";
import { boxMaterials } from "./materials";
import { draw, rgb, stamp } from "./pixels";
import type { BoxCanvases, Palette } from "./pixels";
import { finished } from "./runners";
import { casing } from "./textures";

const SLATE = {
  K: rgb("#1c1f27"),
  D: rgb("#2b303b"),
  M: rgb("#3f4655"),
  L: rgb("#56607a"),
  H: rgb("#73809c"),
  S: rgb("#0c0d11"),
  G: rgb("#5ee6e0"),
  P: rgb("#9a6ff0"),
} satisfies Palette;

const bridgeFront = () => {
  const rows = casing();

  for (let y = 3; y <= 12; y++) {
    stamp(rows, y, 2, "DDDDDDDDDDDD");
  }

  stamp(rows, 4, 3, "GGGG");

  stamp(rows, 5, 3, "GSSG");

  stamp(rows, 6, 3, "GSSGPPPP");

  stamp(rows, 7, 3, "GGGG");

  stamp(rows, 8, 9, "GGGG");

  stamp(rows, 9, 7, "PPGSSG");

  stamp(rows, 10, 9, "GSSG");

  stamp(rows, 11, 9, "GGGG");

  return rows;
};

const bridgeSide = () => {
  const rows = casing();

  stamp(rows, 7, 2, "GGGGGGGGGGGG");

  stamp(rows, 8, 2, "PPPPPPPPPPPP");

  return rows;
};

const bridgeTop = () => {
  const rows = casing();

  for (const y of [6, 9]) {
    stamp(rows, y, 6, "GGGG");
  }

  stamp(rows, 7, 6, "GSSG");

  stamp(rows, 8, 6, "GSSG");

  return rows;
};

const meBridgeFaces = (): BoxCanvases => {
  const side = draw(bridgeSide(), SLATE, 61);
  const plain = draw(casing(), SLATE, 62);

  return [side, side, draw(bridgeTop(), SLATE, 63), plain, draw(bridgeFront(), SLATE, 64), plain];
};

const DRIVE_SLOTS: ReadonlyArray<{ readonly x: number; readonly y: number }> = [2, 5, 8, 11].flatMap((y) => [
  { x: 2, y },
  { x: 9, y },
]);

const driveFront = () => {
  const rows = casing();

  for (const { x, y } of DRIVE_SLOTS) {
    stamp(rows, y, x, "SSSSS");

    stamp(rows, y + 1, x, "MMMMM");
  }

  return rows;
};

const meDriveFaces = (): BoxCanvases => {
  const side = draw(casing(), SLATE, 71);

  return [side, side, draw(bridgeTop(), SLATE, 72), side, draw(driveFront(), SLATE, 73), side];
};

const CELL_IDLE = 0x2f_7a_3c;

const CELL_QUERY = 0x5e_e6_e0;

const CELL_CRAFT = 0x9a_6f_f0;

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

const pause = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/**
 * An ME Bridge with an ME drive beside it, for the Advanced Peripherals scene. The bridge (an
 * original design, like every texture here) glows when asked for something, and the drive's cell
 * lights answer queries and chase while a craft runs.
 */
export class MeNetwork {
  readonly group = new THREE.Group();
  private readonly cells: Array<THREE.MeshBasicMaterial> = [];
  private readonly glow = new THREE.PointLight(CELL_QUERY, 0, 3.2, 2);
  private readonly owned: Array<{ dispose: () => void }> = [];
  private readonly drive: THREE.Vector3;

  /** Builds the bridge at `bridge`, with the drive one block to its right. */
  constructor(bridge: THREE.Vector3) {
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    const cellGeo = new THREE.BoxGeometry(1.5 / 16, 1 / 16, 0.02);
    const bridgeMats = boxMaterials(meBridgeFaces());
    const driveMats = boxMaterials(meDriveFaces());

    this.drive = bridge.clone().add(v(1, 0, 0));

    this.owned.push(boxGeo, cellGeo, ...bridgeMats, ...driveMats, this.glow);

    for (const [mats, at] of [
      [bridgeMats, bridge],
      [driveMats, this.drive],
    ] as const) {
      const mesh = new THREE.Mesh(boxGeo, mats);

      mesh.castShadow = true;
      mesh.receiveShadow = true;

      mesh.position.copy(at);

      this.group.add(mesh);
    }

    for (const { x, y } of DRIVE_SLOTS) {
      const material = new THREE.MeshBasicMaterial({ color: CELL_IDLE, toneMapped: false });
      const cell = new THREE.Mesh(cellGeo, material);

      cell.position.copy(this.drive).add(v((x + 4) / 16 - 0.5, 0.5 - (y + 0.5) / 16, 0.51));

      this.group.add(cell);

      this.owned.push(material);

      this.cells.push(material);
    }

    this.glow.position.copy(bridge).add(v(0, 0.1, 0.9));

    this.group.add(this.glow);
  }

  private pulseBridge(peak: number, duration: number) {
    const g = { i: 0 };

    return finished(
      animate(g, {
        i: [0, peak, 0],
        duration,
        ease: "inOutSine",
        onUpdate: () => {
          this.glow.intensity = g.i;
        },
      }),
    );
  }

  private lightCells(color: number, order: ReadonlyArray<number>, ms: number) {
    return Promise.all(
      order.map(async (index, i) => {
        await pause(i * ms);

        this.cells[index]?.color.set(color);

        await pause(ms * 2);

        this.cells[index]?.color.set(CELL_IDLE);
      }),
    );
  }

  /** The ME Bridge asking the network for a stack: the bridge glows and every cell answers. */
  async query() {
    await Promise.all([
      this.pulseBridge(2.2, 700),
      this.lightCells(
        CELL_QUERY,
        this.cells.map((_, i) => i),
        45,
      ),
    ]);
  }

  /** An autocraft: the cells chase while the job runs for `ms`, then the item pops out on top. */
  async craft(ms: number) {
    const lap = [0, 2, 4, 6, 7, 5, 3, 1];
    const laps = Math.max(1, Math.round(ms / (lap.length * 70)));

    await Promise.all([
      this.pulseBridge(1.4, ms),
      (async () => {
        for (let i = 0; i < laps; i++) {
          await this.lightCells(CELL_CRAFT, lap, 70);
        }
      })(),
    ]);

    await this.popItem();
  }

  private async popItem() {
    const material = new THREE.MeshStandardMaterial({ color: 0x9c_7a_4c, roughness: 0.7, transparent: true });
    const item = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.32), material);
    const from = this.drive.clone().add(v(0, 0.55, 0));
    const p = { t: 0 };

    item.castShadow = true;

    this.group.add(item);

    await finished(
      animate(p, {
        t: 1,
        duration: 1300,
        ease: "outQuad",
        onUpdate: () => {
          item.position.copy(from);

          item.position.y += 0.2 + p.t * 0.7;

          item.rotation.set(0, p.t * Math.PI * 2, 0);

          item.scale.setScalar(Math.min(1, p.t * 4));

          material.opacity = p.t < 0.7 ? 1 : 1 - (p.t - 0.7) / 0.3;
        },
      }),
    );

    this.group.remove(item);

    item.geometry.dispose();

    material.dispose();
  }

  /** Frees every GPU resource. */
  dispose() {
    for (const d of this.owned) {
      d.dispose();
    }
  }
}
