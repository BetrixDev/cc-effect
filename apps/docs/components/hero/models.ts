import * as THREE from "three";
import { boxMaterials, faceMaterial } from "./materials";
import { chestFaces } from "./textures";

/**
 * Shared geometry and materials for chests: a 14/16 body, a lid hinged on the back edge of the
 * body's top, and a latch. `make` returns the body and the hinge to rotate the lid open.
 */
export const chestKit = () => {
  const faces = chestFaces();
  const bodyMats = boxMaterials(faces.body);
  const lidMats = boxMaterials(faces.lid);
  const latchMat = faceMaterial(faces.latch);
  const bodyGeo = new THREE.BoxGeometry(14 / 16, 10 / 16, 14 / 16);
  const lidGeo = new THREE.BoxGeometry(14 / 16, 4 / 16, 14 / 16);
  const latchGeo = new THREE.BoxGeometry(2 / 16, 4 / 16, 1 / 16);

  const make = (at: THREE.Vector3) => {
    const body = new THREE.Mesh(bodyGeo, bodyMats);

    body.position.copy(at).add(new THREE.Vector3(0, -0.5 + 5 / 16, 0));

    const hinge = new THREE.Group();

    hinge.position.copy(at).add(new THREE.Vector3(0, -0.5 + 10 / 16, -7 / 16));

    const lid = new THREE.Mesh(lidGeo, lidMats);

    lid.position.set(0, 2 / 16, 7 / 16);

    const latch = new THREE.Mesh(latchGeo, latchMat);

    latch.position.set(0, 0, 14 / 16 + 0.5 / 16);

    hinge.add(lid, latch);

    for (const m of [body, lid, latch]) {
      m.castShadow = true;
      m.receiveShadow = true;
    }

    return { body, hinge };
  };

  return { make, disposables: [...bodyMats, ...lidMats, latchMat, bodyGeo, lidGeo, latchGeo] };
};
