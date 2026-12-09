import * as THREE from "three";
import { faceMaterial } from "../materials";

type Disposable = { dispose: () => void };

const glowTexture = () => {
  const canvas = document.createElement("canvas");

  canvas.width = 64;
  canvas.height = 64;

  const ctx = canvas.getContext("2d");

  if (ctx !== null) {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);

    g.addColorStop(0, "rgba(255,255,255,1)");

    g.addColorStop(0.25, "rgba(255,255,255,0.45)");

    g.addColorStop(1, "rgba(255,255,255,0)");

    ctx.fillStyle = g;

    ctx.fillRect(0, 0, 64, 64);
  }

  const texture = new THREE.CanvasTexture(canvas);

  texture.colorSpace = THREE.SRGBColorSpace;

  return texture;
};

/** A placement for one instance of an {@link Kit.instanced} mesh. */
export type Placement = {
  readonly at: THREE.Vector3;
  readonly size?: THREE.Vector3;
  readonly turn?: THREE.Euler;
  readonly shade?: number;
};

/**
 * Shared plumbing for building the scenery: the group everything is added to, a unit cube, and
 * a record of every GPU resource made, so {@link Kit.dispose} frees them all.
 */
export class Kit implements Disposable {
  readonly group = new THREE.Group();
  readonly cube = new THREE.BoxGeometry(1, 1, 1);

  private readonly owned: Array<Disposable> = [this.cube];
  private readonly glow = this.track(glowTexture());

  /** Remember a resource to free on {@link dispose}, and hand it back. */
  track<T extends Disposable>(thing: T) {
    this.owned.push(thing);

    return thing;
  }

  /** A pixel-art {@link faceMaterial}, with extra options, whose texture is freed with it. */
  pixelMaterial(canvas: HTMLCanvasElement, options: THREE.MeshStandardMaterialParameters = {}) {
    const mat = this.track(faceMaterial(canvas));

    mat.setValues(options);

    if (mat.map !== null) {
      this.track(mat.map);
    }

    return mat;
  }

  /** A shadow-casting box of `size`, centred at `at`. */
  part(mat: THREE.Material, size: THREE.Vector3, at: THREE.Vector3) {
    const mesh = new THREE.Mesh(this.cube, mat);

    mesh.scale.copy(size);

    mesh.position.copy(at);

    mesh.castShadow = true;

    return mesh;
  }

  /** A soft additive glow `size` blocks across, for light sources. */
  halo(colour: number, size: number, opacity: number) {
    const mat = this.track(
      new THREE.SpriteMaterial({
        map: this.glow,
        color: colour,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      }),
    );

    const sprite = new THREE.Sprite(mat);

    sprite.scale.setScalar(size);

    return sprite;
  }

  /** One instanced mesh, added to the group, with an instance per placement. */
  instanced(
    geometry: THREE.BufferGeometry,
    mat: THREE.Material | Array<THREE.Material>,
    items: ReadonlyArray<Placement>,
  ) {
    const mesh = this.track(new THREE.InstancedMesh(geometry, mat, items.length));
    const dummy = new THREE.Object3D();
    const colour = new THREE.Color();

    for (const [i, { at, size, turn, shade }] of items.entries()) {
      dummy.position.copy(at);

      dummy.scale.copy(size ?? new THREE.Vector3(1, 1, 1));

      dummy.rotation.copy(turn ?? new THREE.Euler());

      dummy.updateMatrix();

      mesh.setMatrixAt(i, dummy.matrix);

      if (shade !== undefined) {
        mesh.setColorAt(i, colour.setScalar(shade));
      }
    }

    mesh.computeBoundingSphere();

    this.group.add(mesh);

    return mesh;
  }

  dispose() {
    for (const d of this.owned) {
      d.dispose();
    }
  }
}
