"use client";

import { animate, utils } from "animejs";
import type { JSAnimation } from "animejs";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import "./hero.css";
import { icons } from "./icons";
import { PROGRAMS, tokens } from "./programs";
import { finished, ignoreAbort, PROGRAM_RUNNERS, Run, showIdle } from "./runners";
import type { StationId } from "./stations";
import type { World } from "./world";

type Scene = {
  readonly id: StationId;
  readonly name: string;
  readonly caption: string;
  readonly icon: string;
};

const SCENES: ReadonlyArray<Scene> = [
  {
    id: "code",
    name: "Effect on CC",
    caption: "Write Effect programs in TypeScript. They run on CC: Tweaked computers.",
    icon: icons.prompt,
  },
  {
    id: "ui",
    name: "Effect UI",
    caption: "Monitor dashboards built from components, messages and subscriptions.",
    icon: icons.monitor,
  },
  {
    id: "peripherals",
    name: "Typed peripherals",
    caption: "Every peripheral is a typed Effect service. Scan every chest at once.",
    icon: icons.chest,
  },
  {
    id: "me",
    name: "Advanced Peripherals",
    caption:
      "Typed handles for every Advanced Peripherals block. Check stock and autocraft through an ME Bridge.",
    icon: icons.bridge,
  },
  {
    id: "rpc",
    name: "Modem RPC",
    caption: "Typed RPC between computers over modems, with typed errors and streams.",
    icon: icons.antenna,
  },
];

const DWELL_MS = 20_000;

const SUNRISE_MS = 2600;

const watchTheme = (onChange: () => void) => {
  const observer = new MutationObserver(onChange);

  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

  return () => {
    observer.disconnect();
  };
};

const useThemeDaylight = () =>
  useSyncExternalStore(
    watchTheme,
    () => (document.documentElement.classList.contains("dark") ? 0 : 1),
    () => null,
  );

/**
 * The docs homepage hero: a three.js world of CC: Tweaked computers, one scene per feature, with a
 * hotbar that flies the camera between them.
 */
export function Hero() {
  const [active, setActive] = useState(0);
  const [userDriven, setUserDriven] = useState(false);
  const [barHover, setBarHover] = useState(false);
  const [shown, setShown] = useState<StationId>(SCENES[0].id);

  const target = useThemeDaylight();
  const daylight = useRef<{ d: number } | null>(null);

  const heroRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const codeRef = useRef<HTMLDivElement>(null);
  const captionRef = useRef<HTMLParagraphElement>(null);
  const selRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const slotRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const progressAnim = useRef<JSAnimation | null>(null);

  const worldRef = useRef<World | null>(null);
  const ready = useRef<Promise<void> | null>(null);
  const prevScene = useRef<number | null>(null);

  useEffect(() => {
    let world: World | null = null;
    let disposed = false;
    let observer: ResizeObserver | null = null;

    ready.current = import("./world").then((mod) => {
      const canvas = canvasRef.current;
      const stage = stageRef.current;

      if (disposed || canvas === null || stage === null) {
        return;
      }

      const created = new mod.World(canvas, SCENES[0].id);

      const fit = () => {
        const box = canvas.getBoundingClientRect();
        const area = stage.getBoundingClientRect();

        created.setSize(
          { width: box.width, height: box.height },
          { x: area.left - box.left, y: area.top - box.top, width: area.width, height: area.height },
        );
      };

      world = created;

      worldRef.current = created;

      fit();

      if (daylight.current !== null) {
        created.setDaylight(daylight.current.d);
      }

      observer = new ResizeObserver(fit);

      observer.observe(stage);

      observer.observe(canvas);

      showIdle(created);
    });

    return () => {
      disposed = true;

      observer?.disconnect();

      world?.dispose();

      worldRef.current = null;
    };
  }, []);

  useEffect(() => {
    const from = prevScene.current;
    const run = new Run();
    const to = SCENES[active].id;
    const panel = panelRef.current;

    prevScene.current = active;

    if (panel === null) {
      return;
    }

    void (async () => {
      await ready.current;

      run.check();

      const world = worldRef.current;

      if (world === null) {
        return;
      }

      const dir = from === null ? 1 : Math.sign(active - from) || 1;
      const moving = from !== null && from !== active;

      if (moving) {
        animate(panel, { opacity: 0, x: -80 * dir, duration: 450, ease: "inCubic" });

        await run.step(world.flyTo(to));
      }

      setShown(to);

      await run.step(
        finished(
          animate(panel, {
            opacity: { from: 0, to: 1 },
            x: { from: 80 * dir, to: 0 },
            duration: moving ? 500 : 0,
            ease: "outCubic",
          }),
        ),
      );

      await PROGRAM_RUNNERS[to](run, world);
    })().catch(ignoreAbort);

    return () => {
      run.stop();
    };
  }, [active]);

  useEffect(() => {
    if (target === null) {
      return;
    }

    const apply = (d: number) => {
      heroRef.current?.style.setProperty("--day", d.toFixed(4));

      worldRef.current?.setDaylight(d);
    };

    const state = daylight.current;

    if (
      state === null ||
      state.d === target ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      daylight.current = { d: target };

      apply(target);

      return;
    }

    const sunrise = animate(state, {
      d: target,
      duration: SUNRISE_MS * Math.abs(target - state.d),
      ease: "inOutSine",
      onUpdate: () => apply(state.d),
    });

    return () => {
      sunrise.pause();
    };
  }, [target]);

  const go = useCallback((index: number, byUser: boolean) => {
    if (index < 0 || index >= SCENES.length) {
      return;
    }

    if (byUser) {
      setUserDriven(true);
    }

    setActive(index);
  }, []);

  useEffect(() => {
    const slot = slotRefs.current[active];
    const sel = selRef.current;
    const caption = captionRef.current;

    if (slot !== undefined && slot !== null && sel !== null) {
      animate(sel, { x: slot.offsetLeft - 4, duration: 320, ease: "outBack(1.2)" });
    }

    if (caption !== null) {
      animate(caption, { opacity: [0, 1], y: { from: 6, to: 0 }, duration: 380, ease: "outCubic" });
    }
  }, [active]);

  useEffect(() => {
    const bar = progressRef.current;

    if (bar === null) {
      return;
    }

    progressAnim.current?.pause();

    if (userDriven) {
      utils.set(bar, { scaleX: 0 });

      return;
    }

    progressAnim.current = animate(bar, {
      scaleX: { from: 0, to: 1 },
      duration: DWELL_MS,
      ease: "linear",
      onComplete: () => {
        go((active + 1) % SCENES.length, false);
      },
    });

    return () => {
      progressAnim.current?.pause();
    };
  }, [active, userDriven, go]);

  useEffect(() => {
    if (barHover) {
      progressAnim.current?.pause();
    } else if (!userDriven) {
      progressAnim.current?.play();
    }
  }, [barHover, userDriven]);

  useEffect(() => {
    codeRef.current?.scrollTo(0, 0);
  }, [shown]);

  const scene = SCENES[active];
  const program = PROGRAMS[shown];

  return (
    <section className="hb-hero" ref={heroRef}>
      <canvas className="hb-canvas" ref={canvasRef} aria-hidden />
      <div className="hb-vignette" aria-hidden />
      <header className="hb-head">
        <h1 className="hb-title">Effect for CC: Tweaked Computers</h1>
      </header>

      <div className="hb-stage" ref={stageRef} role="img" aria-label={`${scene.name}: ${scene.caption}`}>
        <div className="hb-overlay" aria-hidden>
          <div className="hb-panel-pos">
            <div className="hb-panel" ref={panelRef} style={{ opacity: 0 }}>
              <div className="hb-panel-tab">{program.file}</div>
              <div className="hb-code" ref={codeRef} tabIndex={-1}>
                {program.lines.map((line, i) => (
                  <div key={i} className="hb-line">
                    {tokens(line).map((t, j) =>
                      t.cls === undefined ? (
                        t.text
                      ) : (
                        <span key={j} className={t.cls}>
                          {t.text}
                        </span>
                      ),
                    )}
                    {line === "" ? " " : null}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      <footer className="hb-foot">
        <p className="hb-caption" ref={captionRef} aria-live="polite">
          {scene.caption}
        </p>
        <div
          className="hb-bar"
          role="tablist"
          aria-label="Features"
          onPointerEnter={() => setBarHover(true)}
          onPointerLeave={() => setBarHover(false)}
          onFocus={() => setBarHover(true)}
          onBlur={() => setBarHover(false)}
        >
          {SCENES.map((s, i) => (
            <button
              key={s.id}
              ref={(el) => {
                slotRefs.current[i] = el;
              }}
              type="button"
              role="tab"
              className="hb-slot"
              aria-selected={i === active}
              aria-label={s.name}
              title={s.name}
              onClick={() => go(i, true)}
            >
              <span className="hb-icon" style={{ backgroundImage: s.icon }} />
            </button>
          ))}
          <div className="hb-sel" ref={selRef}>
            <span className="hb-sel-label">{scene.name}</span>
            <div className="hb-progress" ref={progressRef} />
          </div>
        </div>
      </footer>
    </section>
  );
}
