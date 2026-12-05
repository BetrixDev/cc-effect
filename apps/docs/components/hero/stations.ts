import * as THREE from "three";

/** A scene's spot in the world. Scenes are all built and running; switching only moves the camera. */
export type StationId = "code" | "lua" | "ui" | "peripherals" | "rpc";

/** A computer in the world, each with its own terminal. */
export type ComputerId = "code" | "lua" | "ui" | "peripherals" | "rpcClient" | "rpcServer";

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

const STATIONS: Readonly<Record<StationId, THREE.Vector3>> = {
  code: v(0, 0, 0),
  lua: v(14, 0, -7),
  ui: v(28, 0, -14),
  peripherals: v(42, 0, -21),
  rpc: v(56, 0, -28),
};

const SUBJECT: Readonly<Record<StationId, THREE.Vector3>> = {
  code: v(0, 0, 0),
  lua: v(0.5, 0, 0),
  ui: v(1.5, 0.45, 0),
  peripherals: v(0, 0.45, 0),
  rpc: v(2.3, 0.35, 0),
};

type Extent = readonly [height: number, width: number];

const FRAME: Readonly<Record<StationId, { landscape: Extent; portrait: Extent }>> = {
  code: { landscape: [2.7, 6.2], portrait: [4.2, 2.4] },
  lua: { landscape: [2.9, 7], portrait: [4.4, 3.2] },
  ui: { landscape: [4.1, 10.2], portrait: [5.6, 5.2] },
  peripherals: { landscape: [3.6, 7.6], portrait: [5.2, 4] },
  rpc: { landscape: [3.9, 12.5], portrait: [5.6, 6.4] },
};

/** Every computer: the station it belongs to and its block offset there. */
export const COMPUTERS: ReadonlyArray<{ id: ComputerId; station: StationId; at: THREE.Vector3 }> = [
  { id: "code", station: "code", at: v(0, 0, 0) },
  { id: "lua", station: "lua", at: v(0, 0, 0) },
  { id: "ui", station: "ui", at: v(0, 0, 0) },
  { id: "peripherals", station: "peripherals", at: v(0, 0, 0) },
  { id: "rpcClient", station: "rpc", at: v(0, 0, 0) },
  { id: "rpcServer", station: "rpc", at: v(3, 0, 0) },
];

/** The camera's vertical field of view, in degrees. */
export const FOV = 28;

const AZIMUTH = THREE.MathUtils.degToRad(32);
const ELEVATION = THREE.MathUtils.degToRad(19);

const VIEW_DIR = v(
  Math.sin(AZIMUTH) * Math.cos(ELEVATION),
  Math.sin(ELEVATION),
  Math.cos(AZIMUTH) * Math.cos(ELEVATION),
);

const SCREEN_RIGHT = v(Math.cos(AZIMUTH), 0, -Math.sin(AZIMUTH));

/** A point at a station, offset in blocks. */
export const stationPoint = (id: StationId, offset: THREE.Vector3) => STATIONS[id].clone().add(offset);

/**
 * Where the camera sits to frame a station at this aspect ratio, leaving room for the code panel:
 * to the left in landscape, above in portrait.
 */
export const shotFor = (id: StationId, aspect: number) => {
  const portrait = aspect < 1;
  const [needH, needW] = FRAME[id][portrait ? "portrait" : "landscape"];
  const visH = Math.max(needH, needW / aspect);
  const visW = visH * aspect;
  const target = STATIONS[id].clone().add(SUBJECT[id]);

  if (portrait) {
    target.y += visH * 0.22;
  } else {
    target.addScaledVector(SCREEN_RIGHT, -visW * 0.2);
  }

  const dist = visH / (2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)));

  return { target, pos: target.clone().addScaledVector(VIEW_DIR, dist) };
};
