import { createSignal, onCleanup, onMount, type JSX } from "solid-js";
import { Portal } from "solid-js/web";

/**
 * A panel under a button in the top bar. Rendered into <body> through a Portal
 * with `position: fixed`, like Menu: the top bar hides what sticks out of it
 * (it folds up to fit). Right-aligned with the button; when the button is folded
 * away (the panel opened from "…"), under the top bar at the right.
 * A click outside the button and the panel, or Escape, closes it.
 */
export function Popover(p: {
  /** What it opens from (the button, or a wrapper around it) */
  anchor: HTMLElement;
  onClose: () => void;
  class: string;
  label?: string;
  children: JSX.Element;
}) {
  let panel!: HTMLDivElement;
  const [at, setAt] = createSignal({ top: 0, right: 0 });

  const place = () => {
    const r = p.anchor.getBoundingClientRect();
    if (r.width || r.height) return setAt({ top: r.bottom + 6, right: window.innerWidth - r.right });
    const bar = document.querySelector(".doc-header")?.getBoundingClientRect();
    setAt({ top: (bar?.bottom ?? 52) + 6, right: bar ? window.innerWidth - bar.right + 8 : 8 });
  };
  place();

  const onDoc = (e: PointerEvent) => {
    const t = e.target as Node;
    if (!p.anchor.contains(t) && !panel.contains(t)) p.onClose();
  };
  const onKey = (e: KeyboardEvent) => e.key === "Escape" && p.onClose();
  onMount(() => {
    document.addEventListener("pointerdown", onDoc);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", place);
  });
  onCleanup(() => {
    document.removeEventListener("pointerdown", onDoc);
    window.removeEventListener("keydown", onKey);
    window.removeEventListener("resize", place);
  });

  return (
    <Portal>
      <div
        ref={panel}
        class={`${p.class} panel`}
        role="dialog"
        aria-label={p.label}
        style={{ top: `${at().top}px`, right: `${at().right}px` }}
      >
        {p.children}
      </div>
    </Portal>
  );
}
