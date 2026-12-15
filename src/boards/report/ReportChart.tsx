// A chart in a report block: a ChartDoc drawn by the chart boards' renderer
// (boards/chart/render.ts) at the block's width, in the light or dark theme, with a
// tooltip on hover. For blocks whose numbers are worked out, not typed in.

import { createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { theme } from "../../core/theme";
import type { ChartDoc } from "../../core/types";
import { DARK, LIGHT, renderChart, type Hit } from "../chart/render";

const isDark = () => theme() === "dark" || (theme() === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);

export function ReportChart(p: { doc: ChartDoc; height?: number }) {
  let area!: HTMLDivElement;
  const [width, setWidth] = createSignal(640);
  onMount(() => {
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(260, Math.floor(e.contentRect.width))));
    ro.observe(area);
    onCleanup(() => ro.disconnect());
  });
  const [osDark, setOsDark] = createSignal(window.matchMedia("(prefers-color-scheme: dark)").matches);
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  const onMq = () => setOsDark(mq.matches);
  mq.addEventListener("change", onMq);
  onCleanup(() => mq.removeEventListener("change", onMq));
  const drawing = createMemo(() => (osDark(), renderChart(p.doc, width(), p.height ?? 240, isDark() ? DARK : LIGHT)));

  const [hover, setHover] = createSignal<{ hit: Hit; x: number; y: number } | null>(null);
  const onMove = (e: PointerEvent) => {
    const r = area.getBoundingClientRect();
    const [x, y] = [e.clientX - r.left, e.clientY - r.top];
    const hit = drawing().hits.find((h) => x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h);
    setHover(hit ? { hit, x, y } : null);
  };
  return (
    <div class="time-chart-area" ref={area} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
      {/* render.ts escapes the labels */}
      <div class="chart-svg" innerHTML={drawing().svg} />
      <Show when={hover()}>
        {(h) => (
          <div class="chart-tooltip panel" style={{ left: `${Math.min(h().x + 14, width() - 200)}px`, top: `${Math.max(8, h().y - 12)}px` }}>
            <div class="tip-title">{h().hit.title}</div>
            <For each={h().hit.rows}>
              {(r) => (
                <div class="tip-row">
                  <span class="tip-key" style={{ background: r.color }} />
                  <strong>{r.value}</strong>
                  <span>{r.name}</span>
                </div>
              )}
            </For>
          </div>
        )}
      </Show>
    </div>
  );
}
