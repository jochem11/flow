// Drawing a burn chart: the actual line in the accent series colour, the scope
// (burn-up) as a neutral step line, the ideal line dashed and recessive, a hairline
// on today. One y axis from zero; a legend; a tooltip per day with every value.
// Compact (the kanban Summary): no axes or legend, the tooltip stays.

import { createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import type { BurnKind, BurnUnit } from "../../core/types";
import { theme } from "../../core/theme";
import { DARK, LIGHT, formatNumber, niceTicks } from "../chart/render";
import { startOfDay } from "../../workspace/time/sums";
import { amount, type Burn } from "./burn";

const isDark = () => theme() === "dark" || (theme() === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);

const dateText = (t: number) => new Date(t).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
const shortDate = (t: number) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

export function BurnChart(p: { burn: Burn; kind: BurnKind; unit: BurnUnit; now: number; compact?: boolean }) {
  let area!: HTMLDivElement;
  const [width, setWidth] = createSignal(640);
  onMount(() => {
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(220, Math.floor(e.contentRect.width))));
    ro.observe(area);
    onCleanup(() => ro.disconnect());
  });
  const [osDark, setOsDark] = createSignal(window.matchMedia("(prefers-color-scheme: dark)").matches);
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  const onMq = () => setOsDark(mq.matches);
  mq.addEventListener("change", onMq);
  onCleanup(() => mq.removeEventListener("change", onMq));
  const t = () => (osDark(), isDark() ? DARK : LIGHT);

  const height = () => (p.compact ? 110 : 240);
  const pad = () => (p.compact ? { l: 4, r: 4, t: 8, b: 6 } : { l: 44, r: 16, t: 14, b: 28 });

  const geo = createMemo(() => {
    const days = p.burn.days;
    const P = pad();
    const w = width() - P.l - P.r;
    const h = height() - P.t - P.b;
    const top = Math.max(1, ...days.flatMap((d) => [d.value ?? 0, d.scope ?? 0, d.ideal ?? 0]));
    const ticks = niceTicks(0, top, p.compact ? 2 : 4);
    const max = ticks[ticks.length - 1];
    const n = Math.max(1, days.length - 1);
    const x = (i: number) => P.l + (days.length === 1 ? w / 2 : (w * i) / n);
    const y = (v: number) => P.t + h - (h * v) / max;
    return { P, w, h, ticks, x, y };
  });

  /** A line through the known days; a gap where a day is not known */
  const path = (pick: (i: number) => number | null, step = false) => {
    const g = geo();
    let d = "";
    let pen = false;
    p.burn.days.forEach((_, i) => {
      const v = pick(i);
      if (v == null) return void (pen = false);
      if (!pen) d += `M${g.x(i)},${g.y(v)}`;
      else if (step) d += `H${g.x(i)}V${g.y(v)}`;
      else d += `L${g.x(i)},${g.y(v)}`;
      pen = true;
    });
    return d;
  };

  const today = () => p.burn.days.findIndex((d) => d.day === startOfDay(p.now));
  /** Labels under the x axis: about one per 80px */
  const xLabels = () => {
    const n = p.burn.days.length;
    const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(geo().w / 80))));
    return p.burn.days.map((d, i) => ({ i, d })).filter(({ i }) => i % every === 0 || i === n - 1);
  };

  const [hover, setHover] = createSignal<number | null>(null);
  const hovered = () => (hover() == null ? undefined : p.burn.days[hover()!]);
  const onMove = (e: PointerEvent) => {
    const r = area.getBoundingClientRect();
    const g = geo();
    const n = p.burn.days.length;
    if (!n) return;
    const i = Math.round(((e.clientX - r.left - g.P.l) / Math.max(1, g.w)) * Math.max(1, n - 1));
    setHover(Math.min(n - 1, Math.max(0, i)));
  };

  const actualName = () => (p.kind === "down" ? "Left" : "Done");
  const c = () => ({ actual: t().series[0], scope: t().secondary, ideal: t().muted });

  return (
    <div class="burn-chart" classList={{ compact: !!p.compact }}>
      <Show when={!p.compact}>
        <div class="burn-legend">
          <span>
            <i style={{ background: c().actual }} /> {actualName()}
          </span>
          <Show when={p.kind === "up"}>
            <span>
              <i style={{ background: c().scope }} /> All the work
            </span>
          </Show>
          <Show when={p.burn.days.some((d) => d.ideal != null)}>
            <span>
              <i class="dashed" style={{ "border-color": c().ideal }} /> Ideal
            </span>
          </Show>
        </div>
      </Show>
      <div class="burn-area" ref={area} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        <svg width={width()} height={height()} role="img" aria-label={`${p.kind === "down" ? "Burn-down" : "Burn-up"} in ${p.unit}`}>
          <Show when={!p.compact}>
            <For each={geo().ticks}>
              {(v) => (
                <>
                  <line x1={geo().P.l} x2={geo().P.l + geo().w} y1={geo().y(v)} y2={geo().y(v)} stroke={v === 0 ? t().axis : t().grid} stroke-width="1" />
                  <text x={geo().P.l - 8} y={geo().y(v) + 4} text-anchor="end" font-size="11" fill={t().muted}>
                    {formatNumber(v)}
                  </text>
                </>
              )}
            </For>
            <For each={xLabels()}>
              {({ i, d }) => (
                <text x={geo().x(i)} y={height() - 8} text-anchor={i === 0 ? "start" : i === p.burn.days.length - 1 ? "end" : "middle"} font-size="11" fill={t().muted}>
                  {shortDate(d.day)}
                </text>
              )}
            </For>
          </Show>
          <Show when={today() >= 0}>
            <line x1={geo().x(today())} x2={geo().x(today())} y1={geo().P.t} y2={geo().P.t + geo().h} stroke={t().axis} stroke-width="1" />
            <Show when={!p.compact}>
              <text x={geo().x(today()) + 4} y={geo().P.t + 10} font-size="11" fill={t().muted}>
                Today
              </text>
            </Show>
          </Show>
          <path d={path((i) => p.burn.days[i].ideal)} fill="none" stroke={c().ideal} stroke-width="1.5" stroke-dasharray="5 4" />
          <Show when={p.kind === "up"}>
            <path d={path((i) => p.burn.days[i].scope, true)} fill="none" stroke={c().scope} stroke-width="2" stroke-linejoin="round" />
          </Show>
          <path d={path((i) => p.burn.days[i].value)} fill="none" stroke={c().actual} stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
          {/* (index 0 is a day too: not `when={hover()}`) */}
          <Show when={hovered()}>
            {(d) => (
              <>
                <line x1={geo().x(hover()!)} x2={geo().x(hover()!)} y1={geo().P.t} y2={geo().P.t + geo().h} stroke={t().muted} stroke-width="1" opacity="0.5" />
                <Show when={d().value != null}>
                  <circle cx={geo().x(hover()!)} cy={geo().y(d().value!)} r="4" fill={c().actual} stroke={t().surface} stroke-width="2" />
                </Show>
              </>
            )}
          </Show>
        </svg>
        <Show when={hovered()}>
          {(day) => {
            const d = () => day();
            return (
              <div class="chart-tooltip panel" style={{ left: `${Math.min(geo().x(hover()!) + 12, width() - 190)}px`, top: "8px" }}>
                <div class="tip-title">{dateText(d().day)}</div>
                <Show when={d().value != null} fallback={<div class="tip-row"><span>Not known yet</span></div>}>
                  <div class="tip-row">
                    <span class="tip-key" style={{ background: c().actual }} />
                    <strong>{amount(d().value!, p.unit)}</strong>
                    <span>{p.kind === "down" ? "left" : "done"}</span>
                  </div>
                  <div class="tip-row">
                    <span class="tip-key" style={{ background: c().scope }} />
                    <strong>{amount(d().scope!, p.unit)}</strong>
                    <span>in all</span>
                  </div>
                </Show>
                <Show when={d().ideal != null}>
                  <div class="tip-row">
                    <span class="tip-key" style={{ background: c().ideal }} />
                    <strong>{formatNumber(Math.round(d().ideal! * 10) / 10)}</strong>
                    <span>ideal</span>
                  </div>
                </Show>
              </div>
            );
          }}
        </Show>
      </div>
    </div>
  );
}
