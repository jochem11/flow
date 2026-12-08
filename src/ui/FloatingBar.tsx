// The bar above a selection: placed so it never covers what is selected.

import { createMemo, createSignal, onCleanup, onMount, type JSX } from "solid-js";
import { viewportRect } from "../boards/flow/camera";
import type { Rect } from "../core/geometry";
import { board } from "../boards/flow/store";
import type { Camera } from "../core/types";

export const grow = (r: Rect, d: number): Rect => ({ x: r.x - d, y: r.y - d, w: r.w + 2 * d, h: r.h + 2 * d });

/** Space between the bar and the edge of the canvas */
const MARGIN = 8;

/**
 * Where the bar goes so it does not cover `box` (screen coordinates): above it,
 * else below, else to the right or left. The first of those that also keeps clear
 * of `avoid` (other things it should not hide, such as the blocks a selected line
 * runs between); when none does, the first that fits. Only when none of those fit
 * (the selection fills the screen) it sits at the top of the canvas.
 */
function placeBar(box: Rect, size: { w: number; h: number }, view: { w: number; h: number }, avoid: Rect[] = []) {
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  const centerX = clamp(box.x + box.w / 2 - size.w / 2, MARGIN, view.w - size.w - MARGIN);
  const centerY = clamp(box.y + box.h / 2 - size.h / 2, MARGIN, view.h - size.h - MARGIN);
  const spots = [
    { fits: box.y - size.h >= MARGIN, at: { x: centerX, y: box.y - size.h } },
    { fits: box.y + box.h + size.h <= view.h - MARGIN, at: { x: centerX, y: box.y + box.h } },
    { fits: box.x + box.w + size.w <= view.w - MARGIN, at: { x: box.x + box.w, y: centerY } },
    { fits: box.x - size.w >= MARGIN, at: { x: box.x - size.w, y: centerY } },
  ].filter((s) => s.fits);
  const covers = (at: { x: number; y: number }) =>
    avoid.some((r) => at.x < r.x + r.w && at.x + size.w > r.x && at.y < r.y + r.h && at.y + size.h > r.y);
  return (spots.find((s) => !covers(s.at)) ?? spots[0])?.at ?? { x: centerX, y: MARGIN };
}

/**
 * The bar itself: measures its own size and keeps clear of the selection (`box`, world coordinates).
 * On another canvas than the flowchart's, give its camera and its viewport.
 */
export function FloatingBar(p: { box: Rect; avoid?: Rect[]; children: JSX.Element; camera?: Camera; view?: () => DOMRect }) {
  let el!: HTMLDivElement;
  const [size, setSize] = createSignal({ w: 0, h: 0 });
  onMount(() => {
    const ro = new ResizeObserver(() => setSize({ w: el.offsetWidth, h: el.offsetHeight }));
    ro.observe(el);
    onCleanup(() => ro.disconnect());
  });

  const pos = createMemo(() => {
    // Reads the camera, so this follows panning and zooming
    const cam = p.camera ?? board.camera;
    const z = cam.zoom;
    const view = (p.view ?? viewportRect)();
    const screen = (r: Rect): Rect => ({ x: r.x * z + cam.x, y: r.y * z + cam.y, w: r.w * z, h: r.h * z });
    return placeBar(screen(p.box), size(), { w: view.width, h: view.height }, (p.avoid ?? []).map(screen));
  });

  return (
    <div
      ref={el}
      class="context-bar"
      // Hidden until measured, so it never shows in the wrong spot first
      style={{ left: `${pos().x}px`, top: `${pos().y}px`, visibility: size().w ? "visible" : "hidden" }}
      onPointerDown={(e) => e.stopPropagation()}
      onDblClick={(e) => e.stopPropagation()}
    >
      {p.children}
    </div>
  );
}
