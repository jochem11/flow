// Selection and the other edits: adding, moving, deleting, duplicating, opening a flowchart.

import { batch } from "solid-js";
import { produce, reconcile, unwrap } from "solid-js/store";
import { alignRects, bounds, distributeRects, intersects, portAt, type AlignTo, type Pt } from "../../../core/geometry";
import { cleanHex, type ColorChoice } from "../../../core/colors";
import type { Arranged, DiagramRef, DiagramType, FlowDoc, FlowEdge, FlowNode, ModelRef, NodeKind, TimingData } from "../../../core/types";
import { freeEndsIn, isBetweenLifelines, makeMessage, moveFreeEnds } from "./edges";
import { assignParents, frameAt, growFrames, updateFrames, withContents } from "./frames";
import { checkpoint, resetHistory } from "./history";
import { canBeFocal, createNode, hasText, isConnectable, isContainer, isResizable, minSize, SIZES, snap, uid } from "./nodes";
import { board, derived, nodeById, setBoard, setUi, touch, touchRemote, ui, type FlowSettings } from "./state";

// ---------- selection ----------

export function select(ids: string[]) {
  setUi({ selected: ids, selectedEdge: null });
}

export function toggleSelect(id: string) {
  setUi("selected", (s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  setUi("selectedEdge", null);
}

export function selectEdge(id: string) {
  setUi({ selected: [], selectedEdge: id });
}

export function clearSelection() {
  setUi({ selected: [], selectedEdge: null });
}

export function selectAll() {
  select(board.nodes.map((n) => n.id));
}

// ---------- mutations ----------

export function addNode(node: FlowNode) {
  checkpoint();
  setBoard("nodes", (ns) => [...ns, node]);
  // Added inside a section: it belongs to it (and the section grows to fit it). A new frame takes in what it covers.
  updateFrames([node.id]);
  growFrames([node.id]);
  select([node.id]);
  touch();
}

/**
 * A diagram from another tool (`api.importDiagram`), as one undo step: on an
 * empty board where it starts (and the board takes its type), else to the right
 * of what is there, or centred at `at` (pasted). Returns the bounds of what was added, selected.
 */
export function insertDiagram(imp: { nodes: FlowNode[]; edges: FlowEdge[]; diagram: DiagramType | null }, at?: { x: number; y: number }) {
  if (!imp.nodes.length && !imp.edges.length) return null;
  const empty = !board.nodes.length;
  // Pasted (`at`): centred there; else to the right of what is on the board
  const box = at && !empty ? bounds(imp.nodes) : null;
  const dx = box ? snap(at!.x - box.x - box.w / 2) : empty ? 0 : snap(Math.max(...board.nodes.map((n) => n.x + n.w)) + 160);
  const dy = box ? snap(at!.y - box.y - box.h / 2) : empty ? 0 : snap(Math.min(...board.nodes.map((n) => n.y)));
  const nodes = imp.nodes.map((n) => ({ ...n, x: n.x + dx, y: n.y + dy }));
  const move = (p: { x: number; y: number } | null | undefined) => (p ? { x: p.x + dx, y: p.y + dy } : p);
  const edges = imp.edges.map((e) => ({ ...e, fromPoint: move(e.fromPoint), toPoint: move(e.toPoint) }));
  checkpoint();
  batch(() => {
    setBoard("nodes", (ns) => [...ns, ...nodes]);
    setBoard("edges", (es) => [...es, ...edges]);
    if (empty && imp.diagram && board.diagram !== imp.diagram) setBoard("diagram", imp.diagram);
    select(nodes.map((n) => n.id));
  });
  touch();
  const pts = [...nodes.map((n) => [n.x, n.y, n.x + n.w, n.y + n.h]), ...edges.flatMap((e) => [e.fromPoint, e.toPoint].filter((p) => !!p).map((p) => [p!.x, p!.y, p!.x, p!.y]))];
  const x = Math.min(...pts.map((p) => p[0]));
  const y = Math.min(...pts.map((p) => p[1]));
  return { x, y, w: Math.max(...pts.map((p) => p[2])) - x, h: Math.max(...pts.map((p) => p[3])) - y };
}

/** Adds a node plus an edge to it, as a single undo step. */
export function addConnectedNode(node: FlowNode, from: string, extra?: Partial<FlowEdge>) {
  checkpoint();
  batch(() => {
    setBoard("nodes", (ns) => [...ns, node]);
    setBoard("edges", (es) => [...es, { id: uid(), from, to: node.id, style: ui.edgeStyle, ...extra }]);
    updateFrames([node.id]);
    // Drawn out of a block in a section: the new block is in that section too (unless it
    // was dropped in a smaller frame), also when it lies past its edge; the section grows
    const home = nodeById(from)?.parent;
    const fit = frameAt(node, new Set());
    const homeNode = home ? nodeById(home) : undefined;
    if (homeNode && (!fit || fit.w * fit.h >= homeNode.w * homeNode.h)) setBoard("nodes", (n) => n.id === node.id, "parent", home);
    growFrames([node.id]);
    select([node.id]);
  });
  touch();
}

/**
 * Alt+Arrow: a block like the selected one (kind, size, color) beside it in that
 * direction, joined to it by a line, its text ready to type. When something is in
 * the way it goes beside that, so several in a row from one block fan out.
 */
export function quickAdd(dir: "left" | "right" | "up" | "down") {
  const src = ui.selected.length === 1 ? nodeById(ui.selected[0]) : undefined;
  if (!src || !isConnectable(src.kind) || src.kind === "lifeline") return;
  const GAP = 80;
  const [ux, uy] = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[dir];
  // Start, end, pins and the like: a normal block follows them
  const proto = hasText(src.kind) && isResizable(src.kind) ? src : createNode("box", 0, 0);
  const w = proto.w;
  const h = proto.h;
  let x = ux > 0 ? src.x + src.w + GAP : ux < 0 ? src.x - GAP - w : src.x + src.w / 2 - w / 2;
  let y = uy > 0 ? src.y + src.h + GAP : uy < 0 ? src.y - GAP - h : src.y + src.h / 2 - h / 2;
  const taken = (r: { x: number; y: number; w: number; h: number }) =>
    board.nodes.some((n) => !isContainer(n.kind) && intersects(n, { x: r.x - 10, y: r.y - 10, w: r.w + 20, h: r.h + 20 }));
  for (let i = 0; i < 30 && taken({ x, y, w, h }); i++) {
    // Beside what is in the way: below it going across, to the right of it going up or down
    if (ux) y += h + GAP / 2;
    else x += w + GAP / 2;
  }
  const node: FlowNode = { ...createNode(proto.kind, 0, 0), x: snap(x), y: snap(y), w, h, color: proto.color };
  if (proto.kind === "class") node.text = "";
  addConnectedNode(node, src.id, src.kind === "class" ? { endCap: "open" } : undefined);
  setUi("editingNode", node.id);
}

export function moveNodesTo(pos: Map<string, { x: number; y: number }>) {
  setBoard(
    "nodes",
    (n) => pos.has(n.id),
    produce((n) => {
      const p = pos.get(n.id)!;
      n.x = p.x;
      n.y = p.y;
    }),
  );
  touch();
}

/** The block whose text is being typed live (its undo checkpoint is taken) */
let liveTextOf: string | null = null;

/** Finishes editing a block's text. */
export function setNodeText(id: string, text: string) {
  const live = liveTextOf === id;
  liveTextOf = null;
  const n = nodeById(id);
  if (!n || n.text === text) return;
  if (!live) checkpoint();
  setBoard("nodes", (x) => x.id === id, "text", text);
  touch();
}

/**
 * Typing in a block: the text goes onto the board with every key, so it is saved
 * and others editing together see it as it is typed. One undo step per edit.
 */
export function setNodeTextLive(id: string, text: string) {
  const n = nodeById(id);
  if (!n || n.text === text) return;
  if (liveTextOf !== id) {
    checkpoint();
    liveTextOf = id;
  }
  setBoard("nodes", (x) => x.id === id, "text", text);
  touch();
}

/** A named color for the selection, or a color of one's own (`tint`; a named color takes it away again). */
export function setSelectionColor(choice: ColorChoice) {
  const sel = derived.selectedSet();
  if (!sel.size) return;
  checkpoint();
  setBoard(
    "nodes",
    (n) => sel.has(n.id) && !n.locked,
    produce((n) => {
      if (choice.color) n.color = choice.color;
      if (choice.tint !== undefined) n.tint = cleanHex(choice.tint) ?? undefined;
    }),
  );
  touch();
}

/**
 * Another kind of block for the selection (a block becomes a decision, a terminal,
 * an end point): its middle stays where it is, its text, color, lines and section
 * stay. A block still at its kind's own size gets the new kind's; one made bigger
 * or smaller keeps its size (a kind of a fixed size gets that). Frames, labels and
 * notes, and locked blocks, are left as they are: only blocks of a kind in `from`
 * (the board's steps, blockKinds.ts) change.
 */
export function setSelectionKind(kind: NodeKind, from: readonly NodeKind[]) {
  const sel = derived.selectedSet();
  const changing = board.nodes.filter((n) => sel.has(n.id) && !n.locked && from.includes(n.kind) && n.kind !== kind);
  if (!changing.length || !isConnectable(kind)) return;
  checkpoint();
  batch(() => {
    for (const n of changing) {
      const old = SIZES[n.kind];
      const min = minSize(kind);
      const size = !isResizable(kind) || (n.w === old.w && n.h === old.h) ? SIZES[kind] : { w: Math.max(n.w, min.w), h: Math.max(n.h, min.h) };
      const cx = n.x + n.w / 2;
      const cy = n.y + n.h / 2;
      setBoard("nodes", (x) => x.id === n.id, { kind, w: size.w, h: size.h, x: snap(cx - size.w / 2), y: snap(cy - size.h / 2) });
    }
    const ids = changing.map((n) => n.id);
    updateFrames(ids);
    growFrames(ids);
  });
  touch();
}

/** Locks or unlocks the selection: a locked item is not moved, resized, changed or deleted. */
export function setSelectionLocked(locked: boolean) {
  const sel = derived.selectedSet();
  if (!sel.size) return;
  checkpoint();
  setBoard("nodes", (n) => sel.has(n.id), "locked", locked || undefined);
  touch();
}

/** The selected items that may be moved, without those inside another selected one (they go along with it). */
function movableSelected(): FlowNode[] {
  const sel = derived.selectedSet();
  const inside = new Set<string>();
  for (const id of sel) for (const d of withContents([id])) if (d !== id) inside.add(d);
  return board.nodes.filter((n) => sel.has(n.id) && !inside.has(n.id) && !n.locked);
}

/** Puts these nodes where given, with what is in them; their sections make room. One undo step. */
function placeWithContents(pos: Map<string, Pt>) {
  const all = new Map<string, Pt>();
  for (const [id, p] of pos) {
    const n = nodeById(id);
    if (!n || (p.x === n.x && p.y === n.y)) continue;
    for (const c of withContents([id])) {
      const m = nodeById(c);
      if (m && !m.locked) all.set(c, { x: m.x + p.x - n.x, y: m.y + p.y - n.y });
    }
  }
  if (!all.size) return;
  checkpoint();
  batch(() => {
    moveNodesTo(all);
    assignParents(pos.keys());
    growFrames(pos.keys());
  });
}

/** Lines up the selected items on their outer left, right, top or bottom edge, or their middle. */
export function alignSelection(to: AlignTo) {
  const items = movableSelected();
  if (items.length > 1) placeWithContents(alignRects(items, to));
}

/** Equal gaps between the selected items (at least three), across or down. */
export function distributeSelection(axis: "x" | "y") {
  placeWithContents(distributeRects(movableSelected(), axis));
}

/** Deletes the selection; a frame (section, swimlane, package, …) with what is in it. Locked items stay. */
export function deleteSelection() {
  const selected = new Set(ui.selected);
  const picked = board.nodes.filter((n) => selected.has(n.id) && !n.locked).map((n) => n.id);
  const sel = new Set([...withContents(picked)].filter((id) => !nodeById(id)?.locked));
  removeNodes(sel, ui.selectedEdge);
}

/** Takes the selected frames away, keeping what is in them (it moves to the frame around, if any). */
export function unwrapSelection() {
  const selected = new Set(ui.selected);
  const frames = new Set(board.nodes.filter((n) => selected.has(n.id) && !n.locked && isContainer(n.kind)).map((n) => n.id));
  removeNodes(frames, null);
}

function removeNodes(sel: Set<string>, edge: string | null) {
  if (!sel.size && !edge) return;
  checkpoint();
  batch(() => {
    setBoard("nodes", (ns) => ns.filter((n) => !sel.has(n.id)));
    setBoard("edges", (es) => es.filter((e) => e.id !== edge && !sel.has(e.from) && !sel.has(e.to)));
    // What was in a deleted frame and stays (locked, or unwrapped) belongs to the frame around it (if any)
    assignParents(board.nodes.filter((n) => n.parent && sel.has(n.parent)).map((n) => n.id));
    clearSelection();
  });
  touch();
}

export function duplicateSelection() {
  const sel = withContents(ui.selected);
  if (!sel.size) return;
  const nodes = board.nodes.filter((n) => sel.has(n.id)).map((n) => unwrap(n));
  const edges = board.edges.filter((e) => sel.has(e.from) && sel.has(e.to)).map((e) => unwrap(e));
  insertCopies(nodes, edges, 30, 30, ui.selected);
}

/**
 * Adds copies of these nodes, moved by (dx, dy), and of the edges between them, all
 * with new ids (as one undo step), and selects the copies of `picked` (default: those
 * not inside another copied frame). The copy of a frame holds the copies of its
 * contents; the others go into the frame where they land, which grows to fit them.
 * Returns the ids of the copies.
 */
export function insertCopies(nodes: FlowNode[], edges: FlowEdge[], dx: number, dy: number, picked?: Iterable<string>): string[] {
  if (!nodes.length) return [];
  const ids = new Map(nodes.map((n) => [n.id, uid()]));
  const copies: FlowNode[] = nodes.map((n) => {
    const c: FlowNode = { ...(JSON.parse(JSON.stringify(n)) as FlowNode), id: ids.get(n.id)!, x: n.x + dx, y: n.y + dy };
    if (n.parent && ids.has(n.parent)) c.parent = ids.get(n.parent);
    else delete c.parent;
    return c;
  });
  const lines: FlowEdge[] = edges
    .filter((e) => ids.has(e.from) && ids.has(e.to))
    .map((e) => ({ ...(JSON.parse(JSON.stringify(e)) as FlowEdge), id: uid(), from: ids.get(e.from)!, to: ids.get(e.to)! }));
  // The copies that stand on their own (not inside a copied frame)
  const top = copies.filter((c) => !c.parent).map((c) => c.id);
  const chosen = picked ? [...picked].map((id) => ids.get(id)).filter((id): id is string => !!id) : top;
  checkpoint();
  batch(() => {
    setBoard("nodes", (ns) => [...ns, ...copies]);
    setBoard("edges", (es) => [...es, ...lines]);
    assignParents(top);
    growFrames(top);
    select(chosen);
  });
  touch();
  return copies.map((c) => c.id);
}

export function nudgeSelection(dx: number, dy: number) {
  const ids = withContents(ui.selected);
  const sel = board.nodes.filter((n) => ids.has(n.id) && !n.locked);
  if (!sel.length) return;
  checkpoint();
  moveFreeEnds(freeEndsIn(ids), dx, dy);
  moveNodesTo(new Map(sel.map((n) => [n.id, { x: n.x + dx, y: n.y + dy }])));
  assignParents(ui.selected);
  growFrames(ui.selected);
}

/**
 * Arrange's result (crates/flow-core/src/arrange.rs), as one undo step: nodes to
 * their places, sections and swimlanes to their new sizes, and the lines between
 * them without their own routes (a loop goes around a side).
 */
export function applyLayout(r: Arranged) {
  if (!r.nodes.length) return;
  checkpoint();
  batch(() => {
    for (const p of r.nodes) {
      setBoard(
        "nodes",
        (n) => n.id === p.id,
        produce((n) => {
          n.x = p.x;
          n.y = p.y;
          if (p.w != null) n.w = p.w;
          if (p.h != null) n.h = p.h;
          if (p.lanes && n.lanes) p.lanes.forEach((size, i) => n.lanes![i] && (n.lanes![i].size = size));
        }),
      );
    }
    const ports = new Map(r.edges.map((e) => [e.id, e]));
    setBoard(
      "edges",
      (e) => ports.has(e.id),
      produce((e) => {
        const p = ports.get(e.id)!;
        e.bend = undefined;
        e.fromAngle = p.fromAngle ?? undefined;
        e.toAngle = p.toAngle ?? undefined;
      }),
    );
    // Notes that ended up in a section belong to it now
    assignParents(r.nodes.map((p) => p.id));
  });
  touch();
}

/** An older state of the flowchart (version history), as one change that can be undone and that everyone gets. */
export function restoreBoard(doc: FlowDoc) {
  checkpoint();
  batch(() => {
    setBoard("nodes", reconcile(doc.nodes ?? [], { key: "id" }));
    setBoard("edges", reconcile(doc.edges ?? [], { key: "id" }));
    setBoard("callColors", doc.callColors ?? undefined);
    setBoard("diagram", doc.diagram ?? undefined);
    setBoard("classDetail", doc.classDetail ?? undefined);
    setBoard("relaxed", doc.relaxed || undefined);
    setBoard("look", doc.look ?? undefined);
    setUi({ selected: [], selectedEdge: null, editingNode: null, editingEdge: null });
  });
  touch();
}

/** Replaces the whole flowchart (when opening a document). Does not count as a change. */
export function replaceBoard(b: FlowDoc) {
  batch(() => {
    setBoard(reconcile(b));
    // Saved before frames remembered their contents: take what lies inside them now
    if (!b.nodes.some((n) => n.parent) && b.nodes.some((n) => isContainer(n.kind))) {
      assignParents(board.nodes.map((n) => n.id));
    }
    // Lines between lifelines drawn before messages existed: make them messages
    // at the height where they leave their lifeline
    for (const e of board.edges) {
      const from = nodeById(e.from);
      if (e.messageY != null || !from || !isBetweenLifelines(e)) continue;
      makeMessage(e.id, e.fromAngle != null ? portAt(from, e.fromAngle).p.y : from.y + from.h / 2);
    }
    setUi({
      selected: [],
      selectedEdge: null,
      editingNode: null,
      editingEdge: null,
      editingLane: null,
      editingRow: null,
      tool: "select",
    });
  });
  resetHistory();
}

/** Lifelines as people (UML actors: a stick figure) or as boxes. One undo step. */
export function setPerson(ids: string[], on: boolean) {
  checkpoint();
  setBoard("nodes", (n) => ids.includes(n.id) && n.kind === "lifeline", "person", on || undefined);
  touch();
}

/** Makes blocks the focal point of the diagram (or not): drawn heavier, in the accent. */
export function setFocal(ids: string[], on: boolean) {
  checkpoint();
  setBoard("nodes", (n) => ids.includes(n.id) && canBeFocal(n.kind), "focal", on || undefined);
  touch();
}

/**
 * A chart block's drawing, refreshed from its chart board. Not an undo step;
 * saved (with `save`) when the one looking may change the board.
 */
export function setChartBlockSvg(id: string, svg: string, save: boolean) {
  setBoard("nodes", (n) => n.id === id && !!n.chart, "chart", (c) => (c ? { ...c, svg } : c));
  if (save) touch();
}

/** A block is one of a class (null: no longer), and its text says so. One undo step. */
export function setModelRef(id: string, ref: ModelRef | null, text: string) {
  checkpoint();
  setBoard("nodes", (n) => n.id === id, (n) => ({ ...n, modelRef: ref ?? undefined, text }));
  touch();
}

/**
 * The class a block is one of was renamed: its text follows. Not an undo step;
 * saved (with `save`) when the one looking may change the board.
 */
export function followModelName(id: string, text: string, save: boolean) {
  setBoard("nodes", (n) => n.id === id, "text", text);
  if (save) touch();
}

/** A timing diagram's content. `undoable`: a step of its own (else part of the one before, while typing) */
export function setTiming(id: string, timing: TimingData, undoable = false) {
  if (undoable) checkpoint();
  setBoard("nodes", (n) => n.id === id && n.kind === "timing", "timing", timing);
  touch();
}

/**
 * An interaction use stands for another diagram: its name and drawing go on the
 * block (null: it stands for none, its name stays). One undo step.
 */
export function linkInteraction(id: string, ref: DiagramRef | null, name?: string) {
  checkpoint();
  setBoard("nodes", (n) => n.id === id && n.kind === "interaction", (n) => ({ ...n, diagramRef: ref ?? undefined, text: name ?? n.text }));
  touch();
}

/**
 * An interaction use's diagram as it is now: its name and drawing, refreshed from
 * that board. Not an undo step; saved (with `save`) when the one looking may change the board.
 */
export function refreshInteraction(id: string, name: string, svg: string | undefined, save: boolean) {
  setBoard("nodes", (n) => n.id === id && !!n.diagramRef, (n) => ({ ...n, text: name, diagramRef: { ...n.diagramRef!, svg } }));
  if (save) touch();
}

/**
 * Changes from someone else (editing together, see collab/): the board's blocks
 * and lines as they are now, and its settings when the shared state has them.
 * Not a change of ours: no undo step, no autosave.
 */
export function applyRemoteFlow(nodes: FlowNode[], edges: FlowEdge[], settings: FlowSettings = {}) {
  touchRemote();
  batch(() => {
    if (settings.callColors !== undefined) setBoard("callColors", settings.callColors || undefined);
    if (settings.diagram !== undefined) setBoard("diagram", settings.diagram);
    if (settings.classDetail !== undefined) setBoard("classDetail", settings.classDetail ?? undefined);
    if (settings.relaxed !== undefined) setBoard("relaxed", settings.relaxed || undefined);
    if (settings.look !== undefined) setBoard("look", settings.look ?? undefined);
    setBoard("nodes", reconcile(nodes, { key: "id" }));
    setBoard("edges", reconcile(edges, { key: "id" }));
    const ids = new Set(nodes.map((n) => n.id));
    if (ui.selected.some((id) => !ids.has(id))) setUi("selected", (sel) => sel.filter((id) => ids.has(id)));
    if (ui.selectedEdge && !edges.some((e) => e.id === ui.selectedEdge)) setUi("selectedEdge", null);
    if (ui.editingNode && !ids.has(ui.editingNode)) setUi("editingNode", null);
  });
}

/**
 * Puts the selected blocks (with what is in selected frames) in a new section
 * around them, as one undo step. The section goes where they were (inside their
 * frame, if they shared one), becomes their frame, and its title is edited.
 */
export function wrapSelectionInSection() {
  const all = withContents(ui.selected);
  const nodes = board.nodes.filter((n) => all.has(n.id));
  const box = bounds(nodes);
  if (!box) return;
  // The selection's outer items: those not inside something else that is selected
  const outer = nodes.filter((n) => !n.parent || !all.has(n.parent));
  const levels = new Set(outer.map((n) => n.parent ?? null));
  const parent = levels.size === 1 ? ([...levels][0] ?? undefined) : undefined;
  // Room around them, and above for the section's title
  const PAD = 30;
  const TITLE = 50;
  const x = snap(box.x - PAD);
  const y = snap(box.y - TITLE);
  const section = createNode("section", 0, 0, {
    x,
    y,
    w: snap(box.x + box.w + PAD) - x,
    h: snap(box.y + box.h + PAD) - y,
    ...(parent ? { parent } : {}),
  });
  checkpoint();
  // Typing its title belongs to this same undo step
  liveTextOf = section.id;
  batch(() => {
    setBoard("nodes", (ns) => [section, ...ns]);
    const ids = new Set(outer.map((n) => n.id));
    setBoard("nodes", (n) => ids.has(n.id), "parent", section.id);
    select([section.id]);
    setUi("editingNode", section.id);
    // Wrapped inside a section: that one makes room for the new one
    growFrames([section.id]);
  });
  touch();
}

