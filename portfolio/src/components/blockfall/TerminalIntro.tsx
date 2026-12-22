"use client";

// The name in the top left, typed like an old terminal.
// First visit: a shell prompt, "cd portfolio", "load.sh", a fake loading bar, then onLoaded().
// Then: type → cursor blinks → "INSERT CARD" blinks → (card in) "^C" → screen cleared, "^C" alone → nothing.
// It starts over when the cartridge comes out again.

import { useEffect, useRef, useState } from "react";
import styles from "./console.module.css";

type Stage = "type" | "blink" | "ready" | "ctrlc" | "cleared" | "gone";

const CHAR_MS = 75; // typing speed
const BLINK_MS = 1300; // cursor blinking before "INSERT CARD"
const CTRLC_MS = 450; // "^C" next to the text
const CLEARED_MS = 650; // "^C" alone after the clear
const SUBTITLE = "portfolio";
/** zsh-style prompt: the visitor is a guest on the Gamefolio, the folder changes after "cd" */
const prompt = (dir: string) => `guest@gamefolio ${dir} % `;
const COMMANDS = ["cd portfolio", "load.sh"];
const LOADING_STEPS = [0, 6, 14, 23, 31, 38, 52, 61, 67, 79, 88, 93, 100]; // irregular, like a real one

const bar = (pct: number, width = 20) => {
  const full = Math.round((pct / 100) * width);
  return `[${"#".repeat(full)}${".".repeat(width - full)}] ${String(pct).padStart(3)}%`;
};

type Term = { lines: string[]; current: string };

export default function TerminalIntro({
  owner,
  inserted,
  onLoaded,
}: {
  owner: string;
  inserted: boolean;
  /** the fake loading is over: the console and the cartridge come in */
  onLoaded: () => void;
}) {
  const [phase, setPhase] = useState<"prelude" | "name">("prelude");
  const [term, setTerm] = useState<Term>({ lines: [], current: prompt("~") });
  const loaded = useRef(onLoaded);
  useEffect(() => {
    loaded.current = onLoaded;
  }, [onLoaded]);

  // The shell prelude, once per page load
  useEffect(() => {
    let dead = false;
    const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    (async () => {
      if (!reduced) {
        const lines: string[] = [];
        const show = (current: string) => !dead && setTerm({ lines: [...lines], current });
        await sleep(900); // the prompt waits, cursor blinking
        let dir = "~";
        for (const cmd of COMMANDS) {
          const p = prompt(dir);
          for (let i = 1; i <= cmd.length; i++) {
            if (dead) return;
            show(p + cmd.slice(0, i));
            await sleep(65 + (i % 4 === 0 ? 70 : 0));
          }
          await sleep(280);
          lines.push(p + cmd);
          if (cmd.startsWith("cd ")) dir = cmd.slice(3);
          show(cmd === "load.sh" ? "" : prompt(dir));
          await sleep(cmd === "load.sh" ? 120 : 600);
        }
        for (const pct of LOADING_STEPS) {
          if (dead) return;
          show(`loading ${bar(pct)}`);
          await sleep(90 + ((pct * 7) % 5) * 45);
        }
        await sleep(380);
      }
      if (dead) return;
      setPhase("name");
      loaded.current();
    })();
    return () => {
      dead = true;
    };
  }, []);

  const total = owner.length + SUBTITLE.length;
  const [typed, setTyped] = useState(0);
  const [stage, setStage] = useState<Stage>("type");

  // Card in: ^C, clear, gone. Card out (or first load): type again from the start.
  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    const at = (ms: number, fn: () => void) => timers.push(setTimeout(fn, ms));
    if (inserted) {
      at(0, () => setStage("ctrlc"));
      at(CTRLC_MS, () => setStage("cleared"));
      at(CTRLC_MS + CLEARED_MS, () => setStage("gone"));
    } else {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      at(0, () => {
        setTyped(reduced ? total : 0);
        setStage(reduced ? "ready" : "type");
      });
    }
    return () => timers.forEach(clearTimeout);
  }, [inserted, total]);

  // Typing, one character at a time (a little irregular, like a person), then the cursor blinks
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (phase !== "name") return;
    if (stage === "type") {
      if (typed < total) {
        const pause = typed === owner.length ? 260 : (typed * 37) % 5 === 0 ? 120 : 0;
        timer = setTimeout(() => setTyped((n) => n + 1), CHAR_MS + pause);
      } else {
        timer = setTimeout(() => setStage("blink"), 0);
      }
    } else if (stage === "blink") {
      timer = setTimeout(() => setStage("ready"), BLINK_MS);
    }
    return () => clearTimeout(timer);
  }, [phase, stage, typed, total, owner.length]);

  const n1 = Math.min(typed, owner.length);
  const n2 = Math.max(0, typed - owner.length);
  const onLine2 = typed > owner.length || (stage !== "type" && typed >= owner.length);
  const cursor = stage === "type" || stage === "blink";
  const cursorEl = <span className={styles.cursor} data-blink={stage === "blink"} aria-hidden />;

  return (
    <header className={styles.intro}>
      {/* the real heading, for screen readers and search engines */}
      <h1 className={styles.srOnly}>{`${owner} – ${SUBTITLE}`}</h1>
      {phase === "prelude" ? (
        <div className={styles.term} aria-hidden>
          {term.lines.map((line, k) => (
            <div key={k}>{line}</div>
          ))}
          <div>
            {term.current}
            {!term.current.startsWith("loading") && <span className={styles.cursor} data-blink="true" />}
          </div>
        </div>
      ) : stage === "cleared" ? (
        <p className={styles.ctrlc}>^C</p>
      ) : stage === "gone" ? null : (
        <div aria-hidden>
          <div className={styles.introName}>
            {owner.slice(0, n1)}
            {cursor && !onLine2 && cursorEl}
          </div>
          <div className={styles.introSub}>
            {SUBTITLE.slice(0, n2)}
            {cursor && onLine2 && cursorEl}
            {stage === "ctrlc" && <span className={styles.ctrlc}>^C</span>}
          </div>
          {stage === "ready" && <div className={styles.insertCard}>INSERT CARD</div>}
        </div>
      )}
    </header>
  );
}
