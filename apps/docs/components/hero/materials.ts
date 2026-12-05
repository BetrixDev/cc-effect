import * as THREE from "three";
import type { BoxCanvases } from "./pixels";

const pixelTexture = (canvas: HTMLCanvasElement) => {
  const map = new THREE.CanvasTexture(canvas);

  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.NearestFilter;
  map.minFilter = THREE.NearestMipmapLinearFilter;
  map.anisotropy = 8;

  return map;
};

/** A matte material showing a pixel-art canvas with crisp pixels. */
export const faceMaterial = (canvas: HTMLCanvasElement) =>
  new THREE.MeshStandardMaterial({ map: pixelTexture(canvas), roughness: 0.88, metalness: 0 });

/** One {@link faceMaterial} per box face. */
export const boxMaterials = (faces: BoxCanvases) => faces.map(faceMaterial);

/** Unlit, self-illuminated screen material, nudged towards the camera so block seams can't show through. */
export const screenMaterial = (map: THREE.Texture) =>
  new THREE.MeshBasicMaterial({
    map,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
