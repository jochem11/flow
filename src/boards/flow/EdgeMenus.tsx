// The parts of the edge bar: line styles, arrowheads, UML relations, label sides, end texts.

import { For, Show, type JSX } from "solid-js";
import type { EdgeCap, EdgeMessage, EdgeStyle, FlowEdge, LabelSide, LinePattern } from "../../core/types";
import { board, checkpoint, DEFAULT_CAPS, nodeById, setEdgeMessages, setEdgeProps, setEndLabel, uid } from "./store";
import { nextSeq } from "./uml/umlMessages";
import { instanceParts } from "./uml/umlInstance";
import { Menu } from "../../ui/Menu";
import { IconCap, IconEndLabels, IconMessages, IconTrash, IconCurved, IconElbow, IconStraight } from "../../ui/icons";

export const STYLES: { style: EdgeStyle; title: string; icon: () => JSX.Element }[] = [
  { style: "curved", title: "Curved", icon: IconCurved },
  { style: "straight", title: "Straight", icon: IconStraight },
  { style: "elbow", title: "Right angles", icon: IconElbow },
];

export const PATTERN_NAMES: Record<LinePattern, string> = { solid: "solid", dashed: "dashed", dotted: "dotted" };
export const NEXT_PATTERN: Record<LinePattern, LinePattern> = { solid: "dashed", dashed: "dotted", dotted: "solid" };

export const CAPS: { cap: EdgeCap; name: string }[] = [
  { cap: "none", name: "Nothing" },
  { cap: "arrow", name: "Arrow" },
  { cap: "open", name: "Open arrow" },
  { cap: "triangle", name: "Hollow triangle" },
  { cap: "diamond", name: "Filled diamond" },
  { cap: "hollowDiamond", name: "Hollow diamond" },
  { cap: "dot", name: "Dot" },
];

type Relation = { name: string; hint: string; props: Partial<FlowEdge> };

/** UML relationships and messages: sets the line and both ends in one go. */
export const RELATIONS: Relation[][] = [
  [
    { name: "Association", hint: "class", props: { pattern: "solid", startCap: "none", endCap: "none" } },
    { name: "Directed association", hint: "class", props: { pattern: "solid", startCap: "none", endCap: "open" } },
    { name: "Generalization", hint: "inherits", props: { pattern: "solid", startCap: "none", endCap: "triangle" } },
    { name: "Realization", hint: "implements", props: { pattern: "dashed", startCap: "none", endCap: "triangle" } },
    { name: "Dependency", hint: "uses", props: { pattern: "dashed", startCap: "none", endCap: "open" } },
    { name: "Aggregation", hint: "has", props: { pattern: "solid", startCap: "hollowDiamond", endCap: "none" } },
    { name: "Composition", hint: "owns", props: { pattern: "solid", startCap: "diamond", endCap: "none" } },
  ],
  [
    { name: "Include", hint: "use case", props: { pattern: "dashed", startCap: "none", endCap: "open", label: "«include»" } },
    { name: "Extend", hint: "use case", props: { pattern: "dashed", startCap: "none", endCap: "open", label: "«extend»" } },
  ],
  [
    { name: "Provides", hint: "interface", props: { pattern: "solid", startCap: "none", endCap: "none" } },
    { name: "Requires", hint: "uses an interface", props: { pattern: "dashed", startCap: "none", endCap: "open", label: "«use»" } },
    { name: "Deploy", hint: "runs on a node", props: { pattern: "dashed", startCap: "none", endCap: "open", label: "«deploy»" } },
    { name: "Manifest", hint: "artifact of a component", props: { pattern: "dashed", startCap: "none", endCap: "open", label: "«manifest»" } },
    { name: "Communication path", hint: "between nodes", props: { pattern: "solid", startCap: "none", endCap: "none" } },
    { name: "Import", hint: "package", props: { pattern: "dashed", startCap: "none", endCap: "open", label: "«import»" } },
  ],
  [
    { name: "Synchronous message", hint: "sequence", props: { pattern: "solid", startCap: "none", endCap: "arrow", style: "straight" } },
    { name: "Asynchronous message", hint: "sequence", props: { pattern: "solid", startCap: "none", endCap: "open", style: "straight" } },
    { name: "Reply message", hint: "sequence", props: { pattern: "dashed", startCap: "none", endCap: "open", style: "straight" } },
  ],
  [
    { name: "Control flow", hint: "activity", props: { pattern: "solid", startCap: "none", endCap: "arrow" } },
    { name: "Note link", hint: "comment", props: { pattern: "dashed", startCap: "none", endCap: "none" } },
  ],
];

export const SIDE_NAMES: Record<LabelSide, string> = { on: "on the line", above: "above the line", below: "below the line" };
export const NEXT_SIDE: Record<LabelSide, LabelSide> = { on: "above", above: "below", below: "on" };

/** Texts at both ends of an edge: multiplicities ("1", "0..*") or role names. */
export function EndLabelsMenu(p: { edge: FlowEdge }) {
  const field = (end: "start" | "end") => (
    <label class="end-label-field">
      <span>{end === "start" ? "Start" : "End"}</span>
      <input
        class="rename-input"
        value={(end === "start" ? p.edge.startLabel : p.edge.endLabel) ?? ""}
        placeholder={end === "start" ? "1" : "0..*"}
        // Saved while typing, so nothing is lost when the menu closes; one undo step per field
        onFocus={checkpoint}
        onInput={(e) => setEndLabel(p.edge.id, end, e.currentTarget.value)}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      />
    </label>
  );
  return (
    <Menu
      button={(toggle, open) => (
        <button
          class="icon-btn"
          classList={{ pressed: open() }}
          title="Texts at the ends (multiplicity, role)"
          onClick={toggle}
        >
          <IconEndLabels />
        </button>
      )}
    >
      {() => (
        <>
          <div class="menu-title">Multiplicity or role</div>
          {field("start")}
          {field("end")}
        </>
      )}
    </Menu>
  );
}

/** The short name of a block at an end of a link: its own name, else its class */
function endName(id: string): string {
  const n = nodeById(id);
  if (!n) return "?";
  const p = instanceParts(n.text);
  return p.name || (p.className ? `:${p.className}` : n.text.split("\n")[0].trim() || "?");
}

/**
 * Communication diagram: the messages along a link, numbered in the order they are
 * sent over the whole diagram (1, 1.1, 2…). Each goes the way of the line, or back.
 */
export function MessagesMenu(p: { edge: FlowEdge }) {
  // By id, in the order they were added: a row stays while its message is typed in
  const ids = () => (p.edge.messages ?? []).map((m) => m.id);
  const byId = (id: string) => (p.edge.messages ?? []).find((m) => m.id === id);
  const change = (id: string, changes: Partial<EdgeMessage>) => setEdgeMessages(p.edge.id, (p.edge.messages ?? []).map((m) => (m.id === id ? { ...m, ...changes } : m)));
  const add = () => {
    checkpoint();
    setEdgeMessages(p.edge.id, [...(p.edge.messages ?? []), { id: uid(), seq: nextSeq(board.edges), text: "" }]);
    // Into its text, to type it
    queueMicrotask(() => [...document.querySelectorAll<HTMLInputElement>(".message-row .message-text")].pop()?.focus());
  };
  /** Where it goes (the way back: to the start of the line) */
  const way = (back?: boolean) => `to ${endName(back ? p.edge.from : p.edge.to)}`;
  return (
    <Menu
      button={(toggle, open) => (
        <button class="icon-btn" classList={{ pressed: open() }} title="Messages along this link (communication diagram)" onClick={toggle}>
          <IconMessages />
        </button>
      )}
    >
      {() => (
        <div class="messages-menu">
          <div class="menu-title">Messages</div>
          <Show when={ids().length} fallback={<p class="menu-note">None yet: each message gets a number in the order they are sent.</p>}>
            <For each={ids()}>
              {(id) => {
                const m = () => byId(id) ?? { id, seq: "", text: "" };
                return (
                  <div class="message-row">
                    <input class="rename-input message-seq" value={m().seq} aria-label="Number" onFocus={checkpoint} onInput={(e) => change(id, { seq: e.currentTarget.value })} />
                    <input
                      class="rename-input message-text"
                      value={m().text}
                      placeholder="placeOrder()"
                      aria-label="Message"
                      onFocus={checkpoint}
                      onInput={(e) => change(id, { text: e.currentTarget.value })}
                      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                    />
                    <button
                      class="text-btn message-way"
                      title="Which way it is sent: click to turn it around"
                      onClick={() => {
                        checkpoint();
                        change(id, { back: !m().back || undefined });
                      }}
                    >
                      {way(m().back)}
                    </button>
                    <button
                      class="icon-btn small"
                      title="Remove this message"
                      onClick={() => {
                        checkpoint();
                        setEdgeMessages(p.edge.id, (p.edge.messages ?? []).filter((x) => x.id !== id));
                      }}
                    >
                      <IconTrash />
                    </button>
                  </div>
                );
              }}
            </For>
          </Show>
          <button class="menu-item" onClick={add}>
            Add message {nextSeq(board.edges)}
          </button>
        </div>
      )}
    </Menu>
  );
}

/** Picks what is drawn at one end of an edge. */
export function CapMenu(p: { side: "start" | "end"; edge: FlowEdge }) {
  const cap = () => (p.side === "start" ? p.edge.startCap : p.edge.endCap) ?? DEFAULT_CAPS[p.side];
  return (
    <Menu
      button={(toggle, open) => (
        <button
          class="icon-btn"
          classList={{ pressed: open() }}
          title={p.side === "start" ? "Start of the line" : "End of the line"}
          onClick={toggle}
        >
          <IconCap cap={cap()} side={p.side} />
        </button>
      )}
    >
      {(close) => (
        <For each={CAPS}>
          {(c) => (
            <button
              class="menu-item with-icon"
              classList={{ current: c.cap === cap() }}
              onClick={() => {
                setEdgeProps(p.edge.id, p.side === "start" ? { startCap: c.cap } : { endCap: c.cap });
                close();
              }}
            >
              <IconCap cap={c.cap} side="end" />
              <span>{c.name}</span>
            </button>
          )}
        </For>
      )}
    </Menu>
  );
}
