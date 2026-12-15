// Checks on a diagram, like the EER board's schema checks (eerChecks.ts): what
// makes it hard to read or likely wrong. Per board type, as each kind of diagram
// has its own rules (a decision needs two ways out, a state must be reachable, a
// class name is used once). A whiteboard is free-form: nothing is checked.
// Pure: the board in, the problems out.

import { parseClass } from "./classModel";
import { instanceParts } from "./umlInstance";
import { seqProblems } from "./umlMessages";
import { timingProblems } from "./timing";
import type { DiagramType, FlowEdge, FlowNode, NodeKind } from "../../../core/types";

export interface DesignProblem {
  /** The blocks it is about (to select and show them) */
  nodeIds: string[];
  message: string;
  /** warning: likely wrong; tip: worth a look */
  level: "warning" | "tip";
}

/** Blocks that are steps of a flow: they are meant to be joined by lines */
const STEPS: NodeKind[] = ["box", "diamond", "pill", "start", "end", "bar", "flowfinal", "object", "sendsignal", "receivesignal", "timeevent", "usecase", "actor", "topic", "interaction"];
/** Frames that group blocks */
const GROUPS: NodeKind[] = ["section", "lanes", "boundary", "package"];

/** More focal blocks than this, and nothing stands out */
export const MAX_FOCAL = 2;

/** More blocks than this in one group (or on a board without groups) is a lot to take in at once */
export const MAX_PER_GROUP = 12;

/** What a block without text is called, in the words of the board's type */
function unnamed(n: FlowNode, type: DiagramType): string {
  const state = type === "state";
  if (n.kind === "start") return state ? "the initial state" : "the start";
  if (n.kind === "end" || n.kind === "flowfinal") return state ? "a final state" : "an end";
  if (n.kind === "diamond") return state ? "a choice" : "a decision without text";
  // A state is a rounded block (a pill); a box drawn on it counts as one too
  if ((n.kind === "pill" || n.kind === "box") && state) return "a state without a name";
  return "a block without text";
}

const name = (n: FlowNode, type: DiagramType = "flowchart") => {
  const t = n.text.trim().split("\n")[0];
  return t ? `“${t.length > 40 ? `${t.slice(0, 39)}…` : t}”` : unnamed(n, type);
};

/** The same, starting a sentence */
const Name = (n: FlowNode, type?: DiagramType) => {
  const s = name(n, type);
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export function checkDesign(nodes: FlowNode[], edges: FlowEdge[], diagram: DiagramType | null | undefined): DesignProblem[] {
  const type = diagram ?? "whiteboard";
  if (type === "whiteboard" || !nodes.length) return [];
  const out: DesignProblem[] = [];
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const lines = edges.filter((e) => e.messageY == null);
  const outs = new Map<string, FlowEdge[]>();
  const ins = new Map<string, FlowEdge[]>();
  for (const e of lines) {
    if (byId.has(e.from)) outs.set(e.from, [...(outs.get(e.from) ?? []), e]);
    if (byId.has(e.to)) ins.set(e.to, [...(ins.get(e.to) ?? []), e]);
  }
  const degree = (id: string) => (outs.get(id)?.length ?? 0) + (ins.get(id)?.length ?? 0);

  // Focus works by contrast: with many in focus, none is
  const focal = nodes.filter((n) => n.focal);
  if (focal.length > MAX_FOCAL)
    out.push({ nodeIds: focal.map((n) => n.id), level: "tip", message: `${focal.length} blocks are in focus: one or two stand out, more do not` });

  if (type === "component" || type === "deployment" || type === "package") return checkArchitecture(nodes, lines, type, out, degree);
  if (type === "class") return checkClasses(nodes, out);
  if (type === "object" || type === "communication") return checkInstances(nodes, lines, type, out, degree);
  if (type === "timing") {
    for (const n of nodes.filter((x) => x.kind === "timing" && x.timing)) for (const message of timingProblems(n.timing!)) out.push({ nodeIds: [n.id], level: "warning", message });
    return out;
  }
  if (type === "sequence") return checkSequence(nodes, edges, out);

  const steps = nodes.filter((n) => STEPS.includes(n.kind));

  // Not joined to anything, while the rest is
  if (lines.length) {
    for (const n of steps) {
      if (degree(n.id) === 0) out.push({ nodeIds: [n.id], level: "tip", message: `${Name(n, type)} is not joined to anything` });
    }
  }

  if (type === "flowchart" || type === "activity" || type === "state" || type === "interaction") {
    for (const n of steps) {
      const o = outs.get(n.id) ?? [];
      const i = ins.get(n.id) ?? [];
      if (n.kind === "diamond") {
        // A merge (several in, one out) is fine; a decision needs two ways out
        const merge = i.length >= 2 && o.length === 1;
        if (!merge && o.length === 1) out.push({ nodeIds: [n.id], level: "warning", message: `${Name(n, type)} has only one way out: ${type === "state" ? "a choice" : "a decision"} needs two or more` });
        if (o.length >= 2 && o.some((e) => !e.label?.trim()) && type !== "state")
          out.push({ nodeIds: [n.id], level: "tip", message: `Say which way is which out of ${name(n, type)} (yes / no on its lines)` });
      }
      if (n.kind === "start" && i.length) out.push({ nodeIds: [n.id], level: "warning", message: "A line goes into the start" });
      if ((n.kind === "end" || n.kind === "flowfinal") && o.length) out.push({ nodeIds: [n.id], level: "warning", message: "A line leaves an end" });
      // A choice in a state machine has its conditions on its lines, not in it
      if (n.kind === "interaction" && !n.text.trim() && !n.diagramRef) out.push({ nodeIds: [n.id], level: "tip", message: "An interaction stands for no diagram: pick one under Diagram, or give it a name" });
      if (!n.text.trim() && ["box", "diamond", "pill", "usecase"].includes(n.kind) && !(type === "state" && n.kind === "diamond"))
        out.push({
          nodeIds: [n.id],
          level: "tip",
          message: type === "state" && (n.kind === "pill" || n.kind === "box") ? "A state has no name" : `A ${n.kind === "diamond" ? "decision" : "block"} has no text`,
        });
    }

    // What can be reached from the start (when there is one)
    const starts = nodes.filter((n) => n.kind === "start");
    if (starts.length) {
      const seen = new Set(starts.map((n) => n.id));
      const todo = [...seen];
      while (todo.length) {
        const id = todo.pop()!;
        // Its lines, and those of the frames it is in (a line out of a section
        // leaves each block in it); a line into a frame reaches what is in it
        const next = (outs.get(id) ?? []).map((e) => e.to);
        for (let p = byId.get(id)?.parent; p; p = byId.get(p)?.parent) next.push(...(outs.get(p) ?? []).map((e) => e.to));
        if (GROUPS.includes(byId.get(id)?.kind as NodeKind)) next.push(...nodes.filter((n) => n.parent === id).map((n) => n.id));
        for (const t of next) {
          if (!seen.has(t)) {
            seen.add(t);
            todo.push(t);
          }
        }
      }
      const unreachable = steps.filter((n) => !seen.has(n.id) && degree(n.id) > 0 && n.kind !== "start");
      if (unreachable.length)
        out.push({
          nodeIds: unreachable.map((n) => n.id),
          level: type === "state" ? "warning" : "tip",
          message:
            unreachable.length === 1
              ? `${Name(unreachable[0], type)} can't be reached from the start`
              : `${unreachable.length} ${type === "state" ? "states" : "blocks"} can't be reached from the start`,
        });
    }
  }

  // Too much in one group to read at a glance
  const groups = nodes.filter((n) => GROUPS.includes(n.kind));
  for (const g of groups) {
    const inside = steps.filter((n) => n.parent === g.id);
    if (inside.length > MAX_PER_GROUP)
      out.push({ nodeIds: [g.id], level: "tip", message: `${Name(g, type)} holds ${inside.length} blocks: split it, so each part reads at a glance` });
  }
  const loose = steps.filter((n) => !n.parent);
  if (!groups.length && loose.length > MAX_PER_GROUP * 2 && type !== "mindmap")
    out.push({ nodeIds: [], level: "tip", message: `${loose.length} blocks without sections: grouping them helps the eye` });

  return out;
}

/** Object and communication diagrams: each instance says its class, its values are
 *  "name = value", it is linked to something; messages are numbered without gaps */
function checkInstances(nodes: FlowNode[], lines: FlowEdge[], type: DiagramType, out: DesignProblem[], degree: (id: string) => number): DesignProblem[] {
  const instances = nodes.filter((n) => n.kind === "instance");
  const seen = new Map<string, FlowNode>();
  for (const n of instances) {
    const p = instanceParts(n.text);
    if (!p.head) out.push({ nodeIds: [n.id], level: "warning", message: "An instance has no name or class" });
    else if (!p.className) out.push({ nodeIds: [n.id], level: "tip", message: `Say the class of ${name(n)}: “${p.name} : Class”` });
    if (type === "object") {
      const loose = p.slots.filter((s) => !s.includes("="));
      if (loose.length) out.push({ nodeIds: [n.id], level: "tip", message: `${Name(n)} has a value without “=”: write “${loose[0]} = …”` });
    }
    // Two of the same name are the same object (anonymous ones are allowed twice)
    if (p.name) {
      const key = `${p.name}:${p.className}`.toLowerCase();
      const twin = seen.get(key);
      if (twin) out.push({ nodeIds: [twin.id, n.id], level: "warning", message: `There are two called ${name(n)}` });
      else seen.set(key, n);
    }
    if (lines.length && degree(n.id) === 0) out.push({ nodeIds: [n.id], level: "tip", message: `${Name(n)} is linked to nothing` });
  }
  if (type === "communication") {
    const byId = new Map(lines.map((e) => [e.id, e]));
    for (const p of seqProblems(lines)) out.push({ nodeIds: [...new Set(p.edgeIds.flatMap((id) => [byId.get(id)!.from, byId.get(id)!.to]))], level: "warning", message: p.message });
    if (lines.length && !lines.some((e) => e.messages?.length))
      out.push({ nodeIds: [], level: "tip", message: "No link carries a message yet: select a link, then Messages" });
    for (const e of lines) for (const m of e.messages ?? []) if (!m.text.trim()) out.push({ nodeIds: [e.from, e.to], level: "tip", message: `Message ${m.seq || "?"} says nothing` });
  }
  return out;
}

/** Component, deployment and package diagrams: names, what provides an interface, what runs where, circles of dependencies */
function checkArchitecture(nodes: FlowNode[], lines: FlowEdge[], type: DiagramType, out: DesignProblem[], degree: (id: string) => number): DesignProblem[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const named = (kind: FlowNode["kind"], what: string) => {
    for (const n of nodes.filter((x) => x.kind === kind)) if (!n.text.trim()) out.push({ nodeIds: [n.id], level: "warning", message: `${what} has no name` });
    // The same name twice: one of them is meant, or they need telling apart
    const seen = new Map<string, FlowNode>();
    for (const n of nodes.filter((x) => x.kind === kind && x.text.trim())) {
      const key = n.text.trim().split("\n")[0].toLowerCase();
      const twin = seen.get(key);
      if (twin) out.push({ nodeIds: [twin.id, n.id], level: "warning", message: `There are two called ${name(n)}` });
      else seen.set(key, n);
    }
  };

  if (type === "component") {
    named("component", "A component");
    named("interface", "An interface");
    for (const n of nodes.filter((x) => x.kind === "component" && degree(x.id) === 0))
      out.push({ nodeIds: [n.id], level: "tip", message: `${Name(n)} provides and uses nothing: join it to the interfaces it provides or needs` });
    for (const i of nodes.filter((x) => x.kind === "interface")) {
      const at = lines.filter((e) => e.from === i.id || e.to === i.id);
      if (!at.length) out.push({ nodeIds: [i.id], level: "tip", message: `${Name(i)} is joined to nothing` });
      // Provided: a solid line to it; needed: a dashed «use» line. Only needs and nothing provides it:
      else if (at.every((e) => e.pattern === "dashed")) out.push({ nodeIds: [i.id], level: "warning", message: `Nothing provides ${name(i)}: join the component that does with a solid line` });
    }
    // A port belongs on the border of a component
    for (const p of nodes.filter((x) => x.kind === "port")) {
      const cx = p.x + p.w / 2;
      const cy = p.y + p.h / 2;
      const onBorder = nodes.some(
        (c) => c.kind === "component" && cx >= c.x - 10 && cx <= c.x + c.w + 10 && cy >= c.y - 10 && cy <= c.y + c.h + 10 && !(cx > c.x + 10 && cx < c.x + c.w - 10 && cy > c.y + 10 && cy < c.y + c.h - 10),
      );
      if (!onBorder) out.push({ nodeIds: [p.id], level: "tip", message: "A port goes on the border of a component" });
    }
  }

  if (type === "deployment") {
    named("deploynode", "A node");
    // What runs somewhere is inside the node it runs on
    for (const n of nodes.filter((x) => (x.kind === "artifact" || x.kind === "component") && !x.parent))
      out.push({ nodeIds: [n.id], level: "tip", message: `${Name(n)} does not run on a node: put it inside the node it is deployed to` });
    for (const n of nodes.filter((x) => x.kind === "deploynode" && !nodes.some((c) => c.parent === x.id)))
      out.push({ nodeIds: [n.id], level: "tip", message: `Nothing runs on ${name(n)} yet` });
  }

  if (type === "package") {
    named("package", "A package");
    // Packages that depend on each other in a circle: neither can change alone
    const deps = new Map<string, string[]>();
    for (const e of lines) {
      const a = byId.get(e.from);
      const b = byId.get(e.to);
      if (a?.kind === "package" && b?.kind === "package" && a.id !== b.id) deps.set(a.id, [...(deps.get(a.id) ?? []), b.id]);
    }
    const reported = new Set<string>();
    for (const start of deps.keys()) {
      const path: string[] = [];
      const walk = (id: string): string[] | null => {
        if (path.includes(id)) return path.slice(path.indexOf(id));
        path.push(id);
        for (const next of deps.get(id) ?? []) {
          const loop = walk(next);
          if (loop) return loop;
        }
        path.pop();
        return null;
      };
      const loop = walk(start);
      const key = loop && [...loop].sort().join("|");
      if (loop && key && !reported.has(key)) {
        reported.add(key);
        out.push({ nodeIds: loop, level: "warning", message: `${loop.map((id) => name(byId.get(id)!)).join(" → ")} → ${name(byId.get(loop[0])!)}: packages that depend on each other in a circle cannot change on their own` });
      }
    }
  }
  return out;
}

function checkClasses(nodes: FlowNode[], out: DesignProblem[]): DesignProblem[] {
  const classes = nodes.filter((n) => n.kind === "class");
  const seen = new Map<string, FlowNode>();
  for (const n of classes) {
    const m = parseClass(n.text);
    const key = m.name.trim().toLowerCase();
    if (!key) {
      out.push({ nodeIds: [n.id], level: "warning", message: "A class has no name" });
      continue;
    }
    const twin = seen.get(key);
    if (twin) out.push({ nodeIds: [twin.id, n.id], level: "warning", message: `There are two classes called ${m.name}` });
    else seen.set(key, n);
    if (m.kind === "interface" && m.attributes.length) out.push({ nodeIds: [n.id], level: "tip", message: `The interface ${m.name} has attributes: interfaces usually only have operations` });
    if (m.kind === "enum" && !m.values.length) out.push({ nodeIds: [n.id], level: "tip", message: `The enum ${m.name} has no values` });
  }
  return out;
}

function checkSequence(nodes: FlowNode[], edges: FlowEdge[], out: DesignProblem[]): DesignProblem[] {
  const lifelines = nodes.filter((n) => n.kind === "lifeline");
  const messages = edges.filter((e) => e.messageY != null);
  const used = new Set(messages.flatMap((e) => [e.from, e.to]));
  if (messages.length) {
    for (const n of lifelines) if (!used.has(n.id)) out.push({ nodeIds: [n.id], level: "tip", message: `${Name(n, "sequence")} sends and gets no messages` });
  }
  const names = new Map<string, FlowNode>();
  for (const n of lifelines) {
    const key = n.text.trim().toLowerCase();
    if (!key) continue;
    const twin = names.get(key);
    if (twin) out.push({ nodeIds: [twin.id, n.id], level: "tip", message: `Two lifelines are called ${name(n)}` });
    else names.set(key, n);
  }
  const unnamed = messages.filter((e) => !e.label?.trim() && e.pattern !== "dashed");
  if (unnamed.length)
    out.push({
      nodeIds: [...new Set(unnamed.flatMap((e) => [e.from, e.to]))],
      level: "tip",
      message: unnamed.length === 1 ? "A call has no name" : `${unnamed.length} calls have no name`,
    });
  return out;
}
