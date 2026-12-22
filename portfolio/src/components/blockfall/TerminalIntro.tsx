"use client";

// The name in the top left, typed like an old terminal.
// First visit: a shell prompt, "cd portfolio", "load.sh", a fake loading bar, then onLoaded().
// Then: type → cursor blinks → "INSERT CARD" blinks → (card in) "^C" → screen cleared, "^C" alone → nothing.
// It starts over when the cartridge comes out again.
// While the name is shown, the language icon (top right) runs: "^C" → clear → `select-language.sh`
// → terminal popup → the site switches language and the name is typed again.

import { useLocale } from "next-intl";
import { useEffect, useRef, useState } from "react";
import LanguagePopup from "@/components/terminal/LanguagePopup";
import { usePathname, useRouter } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import styles from "./console.module.css";

type Stage = "type" | "blink" | "ready" | "ctrlc" | "cleared" | "gone" | "langCtrlc" | "langCleared" | "langRun";

const CHAR_MS = 75; // typing speed
const BLINK_MS = 1300; // cursor blinking before "INSERT CARD"
const CTRLC_MS = 450; // "^C" next to the text
const CLEARED_MS = 650; // "^C" alone after the clear
const SUBTITLE = "portfolio";
/** zsh-style prompt: the visitor is a guest on the Gamefolio, the folder changes after "cd" */
const prompt = (dir: string) => `guest@gamefolio ${dir} % `;
const COMMANDS = ["cd portfolio", "load.sh"];
const LANG_COMMAND = "select-language.sh";
/** set before switching language: the new page skips the shell prelude and goes straight to the name */
const SKIP_PRELUDE = "gamefolio:language-switched";
const LANGUAGES: { code: Locale; label: string }[] = [
  { code: "en", label: "English" },
  { code: "it", label: "Italiano" },
];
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
  onLanguage,
}: {
  owner: string;
  inserted: boolean;
  /** the fake loading is over: the console and the cartridge come in */
  onLoaded: () => void;
  /** the language selection starts (true) or ends (false): the console and the cartridge leave meanwhile */
  onLanguage?: (open: boolean) => void;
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
    const switched = sessionStorage.getItem(SKIP_PRELUDE) === "1";
    sessionStorage.removeItem(SKIP_PRELUDE);
    (async () => {
      if (!reduced && !switched) {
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

  /* ---------- Language: ^C, clear, select-language.sh, popup ---------- */
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const [langCmd, setLangCmd] = useState(0); // characters of the command typed so far
  const [langOut, setLangOut] = useState<string | null>(null); // the script's answer
  const [popup, setPopup] = useState(false);
  const [chosen, setChosen] = useState<Locale | null>(null); // picked in the popup
  const [setCmd, setSetCmd] = useState(0); // characters of `set-language.sh --lang xx` typed so far
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = (ms: number, fn: () => void) => timers.current.push(setTimeout(fn, ms));
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const openLanguage = () => {
    onLanguage?.(true);
    setLangCmd(0);
    setLangOut(null);
    setChosen(null);
    setSetCmd(0);
    setStage("langCtrlc");
    later(CTRLC_MS, () => setStage("langCleared"));
    later(CTRLC_MS + CLEARED_MS, () => setStage("langRun"));
  };
  // the command is typed, then the popup opens
  useEffect(() => {
    if (stage !== "langRun" || popup || langOut !== null || chosen) return;
    const timer =
      langCmd < LANG_COMMAND.length
        ? setTimeout(() => setLangCmd((n) => n + 1), 55 + (langCmd % 4 === 0 ? 60 : 0))
        : setTimeout(() => setPopup(true), 350);
    return () => clearTimeout(timer);
  }, [stage, langCmd, popup, langOut, chosen]);

  /** Back to the name, typed again (in the new language, if it changed) */
  const backToName = (code: Locale | null) => {
    if (code && code !== locale) {
      sessionStorage.setItem(SKIP_PRELUDE, "1");
      router.replace(pathname, { locale: code, scroll: false });
    }
    setTyped(0);
    setStage("type");
    onLanguage?.(false);
  };
  const setCommand = chosen ? `set-language.sh --lang ${chosen}` : "";
  // after the choice: `set-language.sh --lang xx` is typed and run, then the site switches language
  useEffect(() => {
    if (!chosen || langOut !== null) return;
    if (setCmd < setCommand.length) {
      const timer = setTimeout(() => setSetCmd((n) => n + 1), 45 + (setCmd % 5 === 0 ? 50 : 0));
      return () => clearTimeout(timer);
    }
    const label = LANGUAGES.find((l) => l.code === chosen)?.label ?? chosen;
    const timer = setTimeout(() => setLangOut(`language set: ${label}`), 300);
    return () => clearTimeout(timer);
  }, [chosen, setCmd, setCommand, langOut]);
  useEffect(() => {
    if (!chosen || langOut === null) return;
    const timer = setTimeout(() => backToName(chosen), 650);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per finished command
  }, [chosen, langOut]);

  const closeLanguage = (code: Locale | null) => {
    setPopup(false);
    if (code) return setChosen(code);
    setLangOut("^C"); // cancelled
    later(450, () => backToName(null));
  };
  const nameShown = phase === "name" && !inserted && (stage === "type" || stage === "blink" || stage === "ready");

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
      ) : stage === "cleared" || stage === "langCleared" ? (
        <p className={styles.ctrlc}>^C</p>
      ) : stage === "langRun" ? (
        <div className={styles.term} aria-hidden>
          <div>
            {prompt("portfolio") + LANG_COMMAND.slice(0, langCmd)}
            {!popup && !chosen && langOut === null && (
              <span className={styles.cursor} data-blink={langCmd >= LANG_COMMAND.length} />
            )}
          </div>
          {chosen && (
            <div>
              {prompt("portfolio") + setCommand.slice(0, setCmd)}
              {langOut === null && <span className={styles.cursor} data-blink={setCmd >= setCommand.length} />}
            </div>
          )}
          {langOut && <div>{langOut}</div>}
        </div>
      ) : stage === "gone" ? null : (
        <div aria-hidden>
          <div className={styles.introName}>
            {owner.slice(0, n1)}
            {cursor && !onLine2 && cursorEl}
          </div>
          <div className={styles.introSub}>
            {SUBTITLE.slice(0, n2)}
            {cursor && onLine2 && cursorEl}
            {(stage === "ctrlc" || stage === "langCtrlc") && <span className={styles.ctrlc}>^C</span>}
          </div>
          {stage === "ready" && <div className={styles.insertCard}>INSERT CARD</div>}
        </div>
      )}

      {/* language: only while the name is on screen */}
      {nameShown && (
        <button type="button" className={styles.langButton} onClick={openLanguage} aria-label="Lingua / Language">
          <svg viewBox="0 0 24 24" aria-hidden>
            <circle cx="12" cy="12" r="9" />
            <path d="M3 12h18M12 3c2.6 2.6 3.9 5.6 3.9 9s-1.3 6.4-3.9 9c-2.6-2.6-3.9-5.6-3.9-9S9.4 5.6 12 3z" />
          </svg>
          <span>{locale.toUpperCase()}</span>
        </button>
      )}
      {popup && (
        <LanguagePopup options={LANGUAGES} current={locale} onSelect={closeLanguage} onCancel={() => closeLanguage(null)} />
      )}
    </header>
  );
}
