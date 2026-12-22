"use client";

// Terminal-style dialog to pick the site language, opened by `select-language.sh`.
// Arrow keys / numbers to move, Enter to confirm, Esc to cancel; mouse and touch work too.

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import styles from "./languagePopup.module.css";

const FLASH_MS = 480; // the chosen row blinks this long before the popup closes

export type LanguageOption<C extends string = string> = { code: C; label: string };

export default function LanguagePopup<C extends string>({
  options,
  current,
  onSelect,
  onCancel,
}: {
  options: LanguageOption<C>[];
  current: string;
  onSelect: (code: C) => void;
  onCancel: () => void;
}) {
  const [sel, setSel] = useState(() => Math.max(0, options.findIndex((o) => o.code === current)));
  const [picked, setPicked] = useState<number | null>(null);

  /** The chosen row flashes, then the popup closes */
  const pick = (k: number) => {
    if (picked !== null) return;
    setSel(k);
    setPicked(k);
    setTimeout(() => onSelect(options[k].code), FLASH_MS);
  };
  const box = useRef<HTMLDivElement>(null);

  // keyboard focus goes into the dialog, so its keys don't reach the console
  useEffect(() => box.current?.focus(), []);

  const onKeyDown = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (picked !== null) return e.preventDefault();
    const n = options.length;
    if (e.key === "ArrowDown" || e.key === "ArrowRight" || e.key === "Tab") setSel((v) => (v + 1) % n);
    else if (e.key === "ArrowUp" || e.key === "ArrowLeft") setSel((v) => (v - 1 + n) % n);
    else if (e.key === "Enter" || e.key === " ") pick(sel);
    else if (e.key === "Escape") onCancel();
    else if (/^[1-9]$/.test(e.key) && Number(e.key) <= n) pick(Number(e.key) - 1);
    else return;
    e.preventDefault();
  };

  // straight into <body>: above the console, the cartridge and everything else on the page
  return createPortal(
    <div className={styles.backdrop} onPointerDown={(e) => e.target === e.currentTarget && picked === null && onCancel()}>
      <div
        ref={box}
        className={styles.window}
        role="dialog"
        aria-modal="true"
        aria-labelledby="language-popup-title"
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        <div className={styles.titleBar}>
          <span className={styles.dots} aria-hidden>
            <i />
            <i />
            <i />
          </span>
          <span id="language-popup-title">select-language.sh</span>
        </div>
        <div className={styles.body}>
          <p className={styles.question}>? Language / Lingua</p>
          <ul role="listbox" aria-label="Language / Lingua" className={styles.list}>
            {options.map((o, k) => (
              <li
                key={o.code}
                role="option"
                aria-selected={k === sel}
                className={styles.option}
                data-active={k === sel}
                data-flash={k === picked}
                onPointerEnter={() => picked === null && setSel(k)}
                onClick={() => pick(k)}
              >
                <span className={styles.caret} aria-hidden>
                  {k === sel ? "❯" : " "}
                </span>
                <span>{`${k + 1}) ${o.label}`}</span>
                {o.code === current && <span className={styles.current}> (current)</span>}
              </li>
            ))}
          </ul>
          <p className={styles.help} aria-hidden>
            ↑↓ move · enter / click select · esc cancel
          </p>
        </div>
      </div>
    </div>,
    document.body,
  );
}
