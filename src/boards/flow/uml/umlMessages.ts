// The messages of a communication diagram: numbered ("1", "1.1", "2") along the
// links between instances, each with an arrow the way it goes. Pure: numbering,
// order and the arrow; drawn in Edges.tsx, edited in EdgeMenus.tsx, and the same
// arrows in the SVG export (flow_svg.rs, arrow_char).

import type { EdgeMessage, FlowEdge } from "../../../core/types";

const ARROWS = ["→", "↘", "↓", "↙", "←", "↖", "↑", "↗"];

/** An arrow pointing the way (dx, dy), one of eight (y grows downwards) */
export function arrowChar(dx: number, dy: number): string {
  const turn = (Math.atan2(dy, dx) + 2 * Math.PI) % (2 * Math.PI);
  return ARROWS[Math.round(turn / (Math.PI / 4)) % 8];
}

/** The middle of a polyline, and which way it runs there (a unit vector) */
export function halfway(points: { x: number; y: number }[]): { x: number; y: number; dx: number; dy: number } | null {
  const lengths = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.y - points[i].y));
  let left = lengths.reduce((s, l) => s + l, 0) / 2;
  if (!left) return null;
  for (let i = 0; i < lengths.length; i++) {
    if (left <= lengths[i] && lengths[i] > 0) {
      const [a, b] = [points[i], points[i + 1]];
      const t = left / lengths[i];
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, dx: (b.x - a.x) / lengths[i], dy: (b.y - a.y) / lengths[i] };
    }
    left -= lengths[i];
  }
  return null;
}

/**
 * Where the messages go beside a line: to the left of the way it runs, as in the
 * SVG export. Beside a line that runs up or down; above or below one that runs across.
 */
export function messagesPlace(dx: number, dy: number): "left" | "right" | "above" | "below" {
  const [nx, ny] = [dy, -dx];
  if (Math.abs(nx) > Math.abs(ny)) return nx > 0 ? "right" : "left";
  return ny < 0 ? "above" : "below";
}

/** "1.10" → [1, 10]; null when it is not numbers with dots */
export function seqParts(seq: string): number[] | null {
  const s = seq.trim();
  return /^\d+(\.\d+)*$/.test(s) ? s.split(".").map(Number) : null;
}

/** Order of two numbers: 1 < 1.1 < 1.2 < 2 < 10; others last, as text */
export function compareSeq(a: string, b: string): number {
  const pa = seqParts(a);
  const pb = seqParts(b);
  if (!pa || !pb) return pa ? -1 : pb ? 1 : a.localeCompare(b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if (pa[i] == null) return -1;
    if (pb[i] == null) return 1;
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

/** All the messages on a board, in the order they are sent */
export function allMessages(edges: FlowEdge[]): { edge: FlowEdge; message: EdgeMessage }[] {
  return edges.flatMap((edge) => (edge.messages ?? []).map((message) => ({ edge, message }))).sort((a, b) => compareSeq(a.message.seq, b.message.seq));
}

/** The number a new message gets: one after the highest top-level number on the board */
export function nextSeq(edges: FlowEdge[]): string {
  const top = allMessages(edges).flatMap((m) => seqParts(m.message.seq)?.[0] ?? []);
  return String(top.length ? Math.max(...top) + 1 : 1);
}

/**
 * What is wrong with the numbering: a number used twice, or one missing before
 * the next (2 without 1; 1.2 without 1.1). Each problem with the numbers it is about.
 */
export function seqProblems(edges: FlowEdge[]): { message: string; edgeIds: string[] }[] {
  const out: { message: string; edgeIds: string[] }[] = [];
  const list = allMessages(edges);
  const bySeq = new Map<string, FlowEdge[]>();
  for (const { edge, message } of list) {
    const key = seqParts(message.seq)?.join(".") ?? message.seq.trim();
    if (!key) {
      out.push({ message: `A message has no number: ${message.text ? `“${message.text}”` : "an empty one"}`, edgeIds: [edge.id] });
      continue;
    }
    bySeq.set(key, [...(bySeq.get(key) ?? []), edge]);
  }
  for (const [seq, at] of bySeq) if (at.length > 1) out.push({ message: `Message ${seq} is there ${at.length} times`, edgeIds: at.map((e) => e.id) });
  const has = new Set(bySeq.keys());
  for (const seq of has) {
    const p = seqParts(seq);
    if (!p) continue;
    const last = p[p.length - 1];
    // The one before it at the same depth, and for 1.1 the 1 it is part of
    const before = last > 1 ? [...p.slice(0, -1), last - 1].join(".") : p.length > 1 ? p.slice(0, -1).join(".") : null;
    if (before && !has.has(before)) out.push({ message: `Message ${seq} comes without ${before}`, edgeIds: bySeq.get(seq)!.map((e) => e.id) });
  }
  return out;
}
