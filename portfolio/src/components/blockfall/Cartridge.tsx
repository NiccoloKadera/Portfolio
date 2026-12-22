"use client";

// A cartridge that can be grabbed, swung and thrown. It's a single rigid body:
// - parked: it floats at its home position (and drops back there after a respawn)
// - dragged: the grab point is pulled towards the pointer by a spring, so gravity makes it swing
// - free: gravity and air drag; if it leaves the screen it respawns at home
// Near the console's slot it snaps in, slides down behind the plastic and calls onInserted.

import Image from "next/image";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import styles from "./cartridge.module.css";

export type CartridgeHandle = {
  /** Flies to the slot and inserts itself (keyboard, START button, tap) */
  insert: () => void;
  /** Pops out of the slot and floats back home (power off) */
  eject: () => void;
};

type Props = {
  /** Slot position in viewport px (top centre of the console) and the console width */
  getSlot: () => { x: number; y: number; width: number } | null;
  /** 0..1, how close the cartridge is to the slot */
  onApproach: (p: number) => void;
  onInserted: () => void;
  photo: string;
  owner: string;
  /** accessible name, in the page language */
  label: string;
  hidden: boolean;
  /** false until the intro is over: the cartridge waits above the screen */
  active: boolean;
  /** out of the way (language selection): flies up off screen, then comes back */
  away?: boolean;
};

const ASPECT = 1.14; // height / width
const SIZE = 0.62; // width, as a share of the console width
const SUBSTEPS = 4;

type Phase = "parked" | "dragged" | "free" | "align" | "slide" | "inside" | "eject";

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

const Cartridge = forwardRef<CartridgeHandle, Props>(function Cartridge(
  { getSlot, onApproach, onInserted, photo, owner, label, hidden, active, away = false },
  ref,
) {
  const el = useRef<HTMLDivElement>(null);
  const props = useRef({ getSlot, onApproach, onInserted, active, away });
  useEffect(() => {
    props.current = { getSlot, onApproach, onInserted, active, away };
  }, [getSlot, onApproach, onInserted, active, away]);

  const body = useRef({
    phase: "parked" as Phase,
    x: 0, y: 0, vx: 0, vy: 0, a: 0, va: 0,
    w: 200, h: 228,
    home: { x: 0, y: 0 },
    // grab point in the body's own frame, and where the pointer is
    grab: { x: 0, y: 0 },
    pointer: { x: 0, y: 0 },
    down: { x: 0, y: 0, t: 0 },
    anim: { t: 0, x0: 0, y0: 0, a0: 0 },
    started: false,
    reduced: false,
  });

  useImperativeHandle(ref, () => ({
    insert() {
      const b = body.current;
      if (b.phase === "align" || b.phase === "slide" || b.phase === "inside") return;
      startAlign();
    },
    eject() {
      const b = body.current;
      const slot = props.current.getSlot();
      if (b.phase !== "inside" || !slot) return;
      // starts inside the console, rises out of the slot behind the plastic
      b.phase = "eject";
      b.x = slot.x;
      b.y = slot.y + b.h * 0.6;
      b.a = 0;
      b.vx = b.vy = b.va = 0;
      b.anim = { t: 0, x0: b.x, y0: b.y, a0: 0 };
    },
  }));

  const startAlign = () => {
    const b = body.current;
    if (b.reduced) {
      b.phase = "inside";
      props.current.onInserted();
      return;
    }
    b.phase = "align";
    b.anim = { t: 0, x0: b.x, y0: b.y, a0: b.a };
  };

  useEffect(() => {
    const b = body.current;
    b.reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const layout = () => {
      const slot = props.current.getSlot();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      b.w = Math.round(Math.min((slot?.width ?? 300) * SIZE, vw * 0.42));
      b.h = Math.round(b.w * ASPECT);
      b.home = {
        x: vw >= 900 ? vw * 0.75 : vw * 0.62,
        y: Math.max(vh * 0.3, b.h / 2 + vh * 0.13),
      };
      if (!b.started) {
        b.started = true;
        b.x = b.home.x;
        b.y = -b.h; // drops in on first load
        b.a = 0.25;
      }
      el.current?.style.setProperty("--cw", `${b.w}px`);
    };
    layout();
    window.addEventListener("resize", layout);

    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(1 / 30, (now - last) / 1000);
      last = now;
      const vh = window.innerHeight;
      const vw = window.innerWidth;
      const slot = props.current.getSlot();

      if (!props.current.active) {
        // waiting for the intro: just above the top edge, ready to drop in
        Object.assign(b, { phase: "parked", x: b.home.x, y: -b.h * 0.8, vx: 0, vy: 0, a: 0.25, va: 0 });
      } else if (b.phase === "parked" || b.phase === "dragged" || b.phase === "free") {
        // sent away: let go of it and float it up and out
        if (props.current.away && b.phase !== "parked") b.phase = "parked";
        const g = vh * 2.6;
        const inertia = (b.w * b.w + b.h * b.h) / 12;
        const h = dt / SUBSTEPS;
        for (let k = 0; k < SUBSTEPS; k++) {
          let fx = 0;
          let fy = 0;
          let torque = 0;
          if (b.phase === "parked") {
            // floats at home, bobbing a little
            const tx = b.home.x;
            const ty = props.current.away ? -b.h * 1.4 : b.home.y + Math.sin(now / 650) * 4;
            fx = 70 * (tx - b.x) - 9 * b.vx;
            fy = 70 * (ty - b.y) - 9 * b.vy;
            torque = (40 * (-0.06 - b.a) - 7 * b.va) * inertia;
          } else {
            fy = g;
            if (b.phase === "dragged") {
              // spring between the grab point and the pointer: the torque makes it swing
              const c = Math.cos(b.a), s = Math.sin(b.a);
              const rx = b.grab.x * c - b.grab.y * s;
              const ry = b.grab.x * s + b.grab.y * c;
              const gvx = b.vx - b.va * ry;
              const gvy = b.vy + b.va * rx;
              const k = 420, damp = 26;
              const sx = k * (b.pointer.x - (b.x + rx)) - damp * gvx;
              const sy = k * (b.pointer.y - (b.y + ry)) - damp * gvy;
              fx += sx;
              fy += sy;
              torque = rx * sy - ry * sx;
            }
            fx -= 0.6 * b.vx; // air drag
            fy -= 0.6 * b.vy;
            torque -= 1.5 * b.va * inertia;
          }
          b.vx += fx * h;
          b.vy += fy * h;
          b.va += (torque / inertia) * h;
          b.x += b.vx * h;
          b.y += b.vy * h;
          b.a += b.va * h;
        }
        b.va = clamp(b.va, -14, 14);

        // Thrown off screen: respawn at home, dropping in from above
        const m = Math.max(b.w, b.h);
        if (b.phase === "free" && (b.x < -m || b.x > vw + m || b.y < -m * 2 || b.y > vh + m)) {
          Object.assign(b, { phase: "parked", x: b.home.x, y: -b.h, vx: 0, vy: 0, a: 0.25, va: 0 });
        }

        // Near the slot, upright enough and moving down (or held there): snap in
        if (slot && (b.phase === "dragged" || (b.phase === "free" && b.vy > 0))) {
          // generous zone: the cartridge's bottom edge reaches the slot, anywhere over the top of the console
          const bottom = b.y + b.h / 2;
          const near =
            Math.abs(b.x - slot.x) < slot.width * 0.3 &&
            bottom > slot.y - b.h * 0.25 &&
            b.y < slot.y + slot.width * 0.55;
          if (near && Math.abs(b.a) < 0.75) startAlign();
        }
      } else if (b.phase === "align" && slot) {
        // line up with the slot, straighten
        b.anim.t += dt / 0.35;
        const e = smooth(b.anim.t);
        const tx = slot.x;
        const ty = slot.y - b.h / 2 - b.h * 0.04;
        b.x = b.anim.x0 + (tx - b.anim.x0) * e;
        b.y = b.anim.y0 + (ty - b.anim.y0) * e;
        b.a = b.anim.a0 * (1 - e);
        b.vx = b.vy = b.va = 0;
        if (b.anim.t >= 1) {
          b.phase = "slide";
          b.anim = { t: 0, x0: b.x, y0: b.y, a0: 0 };
        }
      } else if (b.phase === "slide" && slot) {
        // pushed down behind the plastic
        b.anim.t += dt / 0.5;
        const e = b.anim.t * b.anim.t;
        b.x = slot.x;
        b.y = b.anim.y0 + e * b.h * 1.1;
        if (b.anim.t >= 1) {
          b.phase = "inside";
          props.current.onInserted();
        }
      } else if (b.phase === "eject" && slot) {
        // springs up out of the slot, then floats back to its home with a little spin
        b.anim.t += dt / 0.4;
        const e = 1 - (1 - Math.min(1, b.anim.t)) ** 2;
        b.x = slot.x;
        b.y = slot.y + b.h * 0.6 - e * b.h * 1.25;
        if (b.anim.t >= 1) Object.assign(b, { phase: "parked", vy: -vh * 0.9, vx: (b.home.x - b.x) * 1.5, va: 2.5 });
      }

      // How close it is to the slot: the console rises to meet it
      if (slot) {
        const d = Math.hypot(b.x - slot.x, b.y + b.h / 2 - slot.y);
        props.current.onApproach(b.phase === "inside" ? 1 : smooth(1 - d / (vh * 0.55)));
      }

      const node = el.current;
      if (node) {
        const tiltY = clamp(b.vx * 0.012, -22, 22);
        const tiltX = clamp(-b.vy * 0.008, -18, 18);
        node.style.transform =
          `translate3d(${(b.x - b.w / 2).toFixed(1)}px, ${(b.y - b.h / 2).toFixed(1)}px, 0) ` +
          `perspective(900px) rotate(${b.a.toFixed(4)}rad) rotateX(${tiltX.toFixed(2)}deg) rotateY(${tiltY.toFixed(2)}deg)`;
        node.dataset.phase = b.phase;
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", layout);
    };
  }, []);

  /* ---------- Pointer ---------- */
  const onPointerDown = (e: React.PointerEvent) => {
    const b = body.current;
    if (b.phase !== "parked" && b.phase !== "free") return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const dx = e.clientX - b.x;
    const dy = e.clientY - b.y;
    const c = Math.cos(-b.a), s = Math.sin(-b.a);
    b.grab = { x: dx * c - dy * s, y: dx * s + dy * c };
    b.pointer = { x: e.clientX, y: e.clientY };
    b.down = { x: e.clientX, y: e.clientY, t: performance.now() };
    b.phase = "dragged";
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const b = body.current;
    if (b.phase === "dragged") b.pointer = { x: e.clientX, y: e.clientY };
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const b = body.current;
    if (b.phase !== "dragged") return;
    b.phase = "free";
    // a quick tap inserts it
    const moved = Math.hypot(e.clientX - b.down.x, e.clientY - b.down.y);
    if (moved < 6 && performance.now() - b.down.t < 300) startAlign();
  };

  return (
    <div
      ref={el}
      className={styles.cart}
      data-hidden={hidden}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      role="button"
      aria-label={label}
    >
      <div className={styles.shell}>
        <div className={styles.ridges} />
        <div className={styles.label}>
          <Image src={photo} alt={`Portfolio di ${owner}`} fill sizes="(max-width: 900px) 40vw, 300px" priority draggable={false} />
        </div>
        <div className={styles.arrow}>▼</div>
      </div>
    </div>
  );
});

export default Cartridge;
