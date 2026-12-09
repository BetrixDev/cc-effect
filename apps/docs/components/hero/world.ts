import { animate, stagger } from "animejs";
import * as THREE from "three";
import { Environment } from "./environment/environment";
import { boxMaterials, screenMaterial } from "./materials";
import { MeNetwork } from "./me";
import { chestKit } from "./models";
import { finished } from "./runners";
import { FOG, HAZE } from "./environment/sky";
import { Dashboard, Terminal } from "./screens";
import type { DashState } from "./screens";
import { COMPUTERS, FOV, isStacked, shotFor, stationPoint } from "./stations";
import type { ComputerId, StationId } from "./stations";
import { computerFaces, MONITOR_FRAME, monitorFaces, SCREEN_WELL } from "./textures";

type RpcComputer = "rpcClient" | "rpcServer";

type Shot = ReturnType<typeof shotFor>;

const TIP_IDLE = 0x5a_60_70;

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

const pause = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/** The three.js world: every scene built at its own station, and a camera that flies between them. */
export class World {
  /** Each computer's terminal, for programs to print to. */
  readonly terminals: Readonly<Record<ComputerId, Terminal>> = {
    code: new Terminal(),
    ui: new Terminal(),
    peripherals: new Terminal(),
    me: new Terminal(),
    rpcClient: new Terminal(),
    rpcServer: new Terminal(),
  };

  /** The UI scene's monitor. */
  readonly dashboard = new Dashboard();

  /** What the monitor shows; redraw {@link dashboard} after changing it. */
  readonly dash: DashState = { uptime: 0, storage: 50, generator: true, touch: -1 };

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 1, 400);
  private readonly sun = new THREE.DirectionalLight(0xff_d9_b8, 2.1);
  private readonly env = new Environment();
  private readonly cam: Shot = { pos: new THREE.Vector3(), target: new THREE.Vector3() };
  private readonly screens = new Map<ComputerId, THREE.MeshBasicMaterial>();
  private readonly lids: Array<THREE.Object3D> = [];
  private readonly tips = new Map<
    RpcComputer,
    { position: THREE.Vector3; material: THREE.MeshBasicMaterial }
  >();
  /** The Advanced Peripherals scene's ME Bridge and drive. */
  readonly me = new MeNetwork(stationPoint("me", v(1, 0, 0)));

  private readonly disposables: Array<{ dispose: () => void }> = [];
  private readonly boxGeo = new THREE.BoxGeometry(1, 1, 1);

  private station: StationId;
  private flying = false;
  private raf = 0;
  private blinkAt = 0;
  private aspect = 1;
  private stacked = false;

  constructor(canvas: HTMLCanvasElement, first: StationId) {
    this.station = first;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.renderer.toneMapping = THREE.NeutralToneMapping;

    this.scene.fog = new THREE.Fog(HAZE, FOG.near, FOG.far);

    this.disposables.push(this.boxGeo);

    this.addLights();

    this.disposables.push(this.env);

    this.scene.add(this.env.group);

    this.addComputers();

    this.addMeNetwork();

    this.addMonitor();

    this.addChests();

    this.addAntennas();

    this.raf = requestAnimationFrame(this.tick);
  }

  private addLights() {
    this.scene.add(new THREE.HemisphereLight(0xb4_c2_f0, 0x2a_22_1e, 1.05));

    const rim = new THREE.DirectionalLight(0x7d_95_ff, 0.7);

    rim.position.set(6, 4, -9);

    this.scene.add(rim);

    this.sun.castShadow = true;

    this.sun.shadow.mapSize.set(2048, 2048);

    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;

    const sc = this.sun.shadow.camera;

    sc.left = -7;
    sc.right = 7;
    sc.top = 7;
    sc.bottom = -7;
    sc.near = 0.5;
    sc.far = 40;

    this.scene.add(this.sun, this.sun.target);
  }

  private block(materials: Array<THREE.Material>, at: THREE.Vector3) {
    const mesh = new THREE.Mesh(this.boxGeo, materials);

    mesh.castShadow = true;
    mesh.receiveShadow = true;

    mesh.position.copy(at);

    this.scene.add(mesh);
  }

  private addComputers() {
    const mats = boxMaterials(computerFaces());
    const { x0, y0, x1, y1 } = SCREEN_WELL;
    const w = (x1 - x0 + 1) / 16;
    const h = (y1 - y0 + 1) / 16;
    const screenGeo = new THREE.PlaneGeometry(w, h);

    this.disposables.push(...mats, screenGeo);

    for (const { id, station, at } of COMPUTERS) {
      const pos = stationPoint(station, at);

      this.block(mats, pos);

      const term = this.terminals[id];
      const mat = screenMaterial(term.texture);
      const screen = new THREE.Mesh(screenGeo, mat);

      screen.position.copy(pos).add(v(x0 / 16 + w / 2 - 0.5, 0.5 - y0 / 16 - h / 2, 0.506));

      const glow = new THREE.PointLight(0xcf_e7_ff, 0.9, 2.6, 2);

      glow.position.copy(pos).add(v(0, 0.1, 0.9));

      this.scene.add(screen, glow);

      this.disposables.push(mat, term.texture);

      this.screens.set(id, mat);
    }
  }

  private addMeNetwork() {
    this.disposables.push(this.me);

    this.scene.add(this.me.group);
  }

  private addMonitor() {
    for (const x of [0, 1, 2]) {
      for (const y of [0, 1]) {
        const mats = boxMaterials(monitorFaces(x, y, 3, 2));

        this.disposables.push(...mats);

        this.block(mats, stationPoint("ui", v(x + 1, y, 0)));
      }
    }

    const mat = screenMaterial(this.dashboard.texture);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(3 - MONITOR_FRAME * 2, 2 - MONITOR_FRAME * 2), mat);

    screen.position.copy(stationPoint("ui", v(2, 0.5, 0.515)));

    const glow = new THREE.PointLight(0xf3_e9_b0, 1.4, 4.5, 2);

    glow.position.copy(stationPoint("ui", v(2, 0.5, 1.4)));

    this.scene.add(screen, glow);

    this.disposables.push(screen.geometry, mat, this.dashboard.texture);

    this.dashboard.draw(this.dash);
  }

  private addChests() {
    const kit = chestKit();

    this.disposables.push(...kit.disposables);

    const place = (at: THREE.Vector3) => {
      const { body, hinge } = kit.make(at);

      this.scene.add(body, hinge);

      return hinge;
    };

    this.lids.push(
      place(stationPoint("peripherals", v(-1, 0, 0))),
      place(stationPoint("peripherals", v(1, 0, 0))),
      place(stationPoint("peripherals", v(0, 1, 0))),
    );

    place(stationPoint("rpc", v(6, 0, 0)));
  }

  private addAntennas() {
    const mastMat = new THREE.MeshStandardMaterial({ color: 0x9a_a0_a8, roughness: 0.7 });
    const mastGeo = new THREE.BoxGeometry(2 / 16, 6 / 16, 2 / 16);
    const tipGeo = new THREE.BoxGeometry(4 / 16, 4 / 16, 4 / 16);

    this.disposables.push(mastMat, mastGeo, tipGeo);

    for (const { id, station, at } of COMPUTERS) {
      if (id !== "rpcClient" && id !== "rpcServer") {
        continue;
      }

      const base = stationPoint(station, at);
      const mast = new THREE.Mesh(mastGeo, mastMat);

      mast.position.copy(base).add(v(0, 0.5 + 3 / 16, 0));

      mast.castShadow = true;

      const material = new THREE.MeshBasicMaterial({ color: TIP_IDLE, toneMapped: false });
      const tip = new THREE.Mesh(tipGeo, material);

      tip.position.copy(base).add(v(0, 0.5 + 8 / 16, 0));

      this.disposables.push(material);

      this.scene.add(mast, tip);

      this.tips.set(id, { position: tip.position, material });
    }
  }

  /**
   * Resize the renderer to the canvas, framing the current station within the stage: the part of
   * the canvas, offset by `stage.x` and `stage.y`, that the code panel and scene are laid out in.
   * The rest of the canvas shows more of the world around it.
   */
  setSize(
    canvas: { width: number; height: number },
    stage: { x: number; y: number; width: number; height: number },
  ) {
    this.aspect = stage.width / stage.height;
    this.stacked = isStacked(stage.width, stage.height);

    this.renderer.setSize(canvas.width, canvas.height, false);

    this.env.setViewport(stage.height * this.renderer.getPixelRatio(), FOV);

    this.camera.aspect = this.aspect;

    this.camera.setViewOffset(stage.width, stage.height, -stage.x, -stage.y, canvas.width, canvas.height);

    this.camera.updateProjectionMatrix();

    if (!this.flying) {
      this.place(shotFor(this.station, this.aspect, this.stacked));
    }
  }

  private place(s: Shot) {
    this.cam.pos.copy(s.pos);

    this.cam.target.copy(s.target);
  }

  /** Fly the camera to a station, pulling back and rising mid-flight. */
  flyTo(id: StationId) {
    this.station = id;

    const from: Shot = { pos: this.cam.pos.clone(), target: this.cam.target.clone() };
    const travel = from.target.distanceTo(shotFor(id, this.aspect, this.stacked).target);
    const reach = Math.min(travel, 14);
    const back = new THREE.Vector3();
    const p = { t: 0 };

    this.flying = true;

    return finished(
      animate(p, {
        t: 1,
        duration: 1700 + Math.min(travel, 60) * 12,
        ease: "inOutCubic",
        onUpdate: () => {
          const end = shotFor(id, this.aspect, this.stacked);

          this.cam.target.lerpVectors(from.target, end.target, p.t);

          this.cam.pos.lerpVectors(from.pos, end.pos, p.t);

          const lift = Math.sin(Math.PI * p.t);

          back.subVectors(this.cam.pos, this.cam.target).normalize();

          this.cam.pos.addScaledVector(back, lift * reach * 0.35);

          this.cam.pos.y += lift * reach * 0.12;
        },
      }),
    ).finally(() => {
      this.flying = false;
    });
  }

  /** Brief screen flicker, like a reboot. */
  flicker(id: ComputerId) {
    const mat = this.screens.get(id);

    if (mat === undefined) {
      return Promise.resolve();
    }

    const b = { v: 1 };

    return finished(
      animate(b, {
        v: [1, 0.15, 0.9, 0.05, 1],
        duration: 380,
        ease: "linear",
        onUpdate: () => mat.color.setScalar(b.v),
      }),
    );
  }

  /** A touch ripple on the dashboard's toggle button. */
  touch() {
    const r = { t: 0 };

    return finished(
      animate(r, {
        t: 1,
        duration: 480,
        ease: "outQuad",
        onUpdate: () => {
          this.dash.touch = r.t;

          this.dashboard.draw(this.dash);
        },
      }),
    ).then(() => {
      this.dash.touch = -1;

      this.dashboard.draw(this.dash);
    });
  }

  /** The storage scan: every chest opens at once (the scan is concurrent), then closes. */
  async scanChests() {
    const hinges = this.lids.map((l) => l.rotation);

    await finished(animate(hinges, { x: -0.75, duration: 260, ease: "outQuad", delay: stagger(40) }));

    await pause(450);

    await finished(animate(hinges, { x: 0, duration: 320, ease: "outBounce" }));
  }

  /** A packet flying between the RPC computers' antennas. */
  async packet(from: RpcComputer, color: string) {
    const source = this.tips.get(from);
    const dest = this.tips.get(from === "rpcClient" ? "rpcServer" : "rpcClient");

    if (source === undefined || dest === undefined) {
      return;
    }

    const flash = (tip: { material: THREE.MeshBasicMaterial }) => {
      tip.material.color.set(color);

      setTimeout(() => tip.material.color.set(TIP_IDLE), 220);
    };

    flash(source);

    const mat = new THREE.MeshBasicMaterial({ color, toneMapped: false });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.16), mat);
    const light = new THREE.PointLight(color, 1.2, 2.5, 2);

    mesh.add(light);

    this.scene.add(mesh);

    const p = { t: 0 };

    await finished(
      animate(p, {
        t: 1,
        duration: 650,
        ease: "inOutQuad",
        onUpdate: () => {
          mesh.position.lerpVectors(source.position, dest.position, p.t);

          mesh.position.y += Math.sin(Math.PI * p.t) * 1.6;

          mesh.rotation.set(p.t * 4, p.t * 6, 0);
        },
      }),
    );

    this.scene.remove(mesh);

    mesh.geometry.dispose();

    mat.dispose();

    light.dispose();

    flash(dest);
  }

  private readonly tick = (now: number) => {
    this.raf = requestAnimationFrame(this.tick);

    if (now - this.blinkAt > 500) {
      this.blinkAt = now;

      for (const { id, station } of COMPUTERS) {
        if (station === this.station) {
          this.terminals[id].blink();
        }
      }
    }

    const t = now / 1000;

    this.camera.position.copy(this.cam.pos);

    this.camera.position.x += Math.sin(t * 0.45) * 0.1;
    this.camera.position.y += Math.sin(t * 0.62) * 0.05;

    this.camera.lookAt(this.cam.target);

    this.env.update(t, this.camera.position);

    this.sun.position.copy(this.cam.target).add(v(-4, 9, 6));

    this.sun.target.position.copy(this.cam.target);

    this.renderer.render(this.scene, this.camera);
  };

  /** Stop rendering and free every GPU resource. */
  dispose() {
    cancelAnimationFrame(this.raf);

    for (const d of this.disposables) {
      d.dispose();
    }

    this.renderer.dispose();
  }
}
