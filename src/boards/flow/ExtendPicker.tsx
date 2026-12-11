// A line drawn out of a block and released on empty canvas: which kind of block to
// put there (ui.extending, set in interactions.ts). The board's step kinds
// (blockKinds.ts), the source block's own kind first and chosen. Arrows and Enter,
// a digit, or a click pick one; Escape or a click elsewhere puts nothing there.
// It closes when the view moves, as it would no longer be where the line ends.

import { createEffect, createMemo, createSignal, For, on, onCleanup, onMount, Show } from "solid-js";
import { Dynamic, Portal } from "solid-js/web";
import { toScreen, viewportRect } from "./camera";
import { extendWith } from "./interactions";
import { board, nodeById, setUi, ui } from "./store";
import { blockKinds } from "./Toolbar";

export function ExtendPicker() {
  return (
    <Show when={ui.extending} keyed>
      {(at) => <Picker from={at.from} x={at.x} y={at.y} />}
    </Show>
  );
}

function Picker(p: { from: string; x: number; y: number }) {
  let menu!: HTMLDivElement;
  const close = () => setUi("extending", null);
  // The source's own kind first: a step after a step, a decision after a decision
  const kinds = createMemo(() => {
    const all = blockKinds();
    const own = all.find((k) => k.kind === nodeById(p.from)?.kind);
    return own ? [own, ...all.filter((k) => k !== own)] : all;
  });
  const [active, setActive] = createSignal(0);
  const pick = (i: number) => {
    const k = kinds()[i];
    close();
    if (k) extendWith(k.kind, p.from, p.x, p.y);
  };

  // Where the line ends, on the screen; kept inside the window once its size is known
  const r = viewportRect();
  const s = toScreen(p.x, p.y);
  const [pos, setPos] = createSignal({ left: r.left + s.x + 8, top: r.top + s.y + 8 });
  onMount(() => {
    const m = menu.getBoundingClientRect();
    const { left, top } = pos();
    setPos({
      left: Math.max(8, Math.min(left, window.innerWidth - m.width - 8)),
      top: top + m.height > window.innerHeight - 8 ? Math.max(8, top - m.height - 16) : top,
    });
  });

  const onKey = (e: KeyboardEvent) => {
    const n = kinds().length;
    if (e.key === "Escape") close();
    else if (e.key === "ArrowDown") setActive((i) => (i + 1) % n);
    else if (e.key === "ArrowUp") setActive((i) => (i - 1 + n) % n);
    else if (e.key === "Enter") pick(active());
    else if (/^[1-9]$/.test(e.key) && Number(e.key) <= n) pick(Number(e.key) - 1);
    else return;
    // Not also for the board (Enter would edit the selected block, Escape clear it)
    e.preventDefault();
    e.stopPropagation();
  };
  const onDoc = (e: PointerEvent) => !menu.contains(e.target as Node) && close();
  window.addEventListener("keydown", onKey, true);
  document.addEventListener("pointerdown", onDoc, true);
  onCleanup(() => {
    window.removeEventListener("keydown", onKey, true);
    document.removeEventListener("pointerdown", onDoc, true);
  });
  // Panned, zoomed, or the block gone (undone, deleted by someone else): no longer here
  createEffect(on(() => [board.camera.x, board.camera.y, board.camera.zoom], close, { defer: true }));
  createEffect(() => !nodeById(p.from) && close());

  return (
    <Portal>
      <div ref={menu} class="menu panel extend-picker" role="menu" aria-label="Kind of block" style={{ left: `${pos().left}px`, top: `${pos().top}px` }}>
        <div class="menu-title">New block</div>
        <For each={kinds()}>
          {(k, i) => (
            <button
              class="menu-item"
              classList={{ active: i() === active() }}
              role="menuitem"
              onPointerEnter={() => setActive(i())}
              onClick={() => pick(i())}
            >
              <span class="with-icon">
                <Dynamic component={k.icon} /> {k.label}
              </span>
              <Show when={i() < 9}>
                <kbd>{i() + 1}</kbd>
              </Show>
            </button>
          )}
        </For>
      </div>
    </Portal>
  );
}
