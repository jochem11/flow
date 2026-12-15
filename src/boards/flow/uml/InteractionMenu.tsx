// The diagram an interaction use (interaction overview) stands for: one of the
// project's other diagrams, a new sequence diagram, or none (then only its name).
// Its name and drawing go on the block; they follow that diagram (workspace.ts).

import { For, Show } from "solid-js";
import type { FlowNode } from "../../../core/types";
import { Menu } from "../../../ui/Menu";
import { BoardIcon } from "../../../workspace/kinds";
import { docsOf, linkInteractionTo, linkInteractionToNew, openDoc, openDocumentById } from "../../../workspace/workspace";
import { linkInteraction } from "../store";

/** Sequence diagrams first (what an interaction usually is), then by name */
const ORDER = ["sequence", "communication", "interaction", "activity"];
const rank = (d?: string | null) => {
  const i = ORDER.indexOf(d ?? "");
  return i < 0 ? ORDER.length : i;
};

export function InteractionMenu(p: { node: FlowNode }) {
  const diagrams = () => {
    const d = openDoc();
    if (!d) return [];
    return docsOf(d.projectId)
      .filter((x) => x.kind === "flow" && x.id !== d.id && !x.page)
      .sort((a, b) => rank(a.diagram) - rank(b.diagram) || a.name.localeCompare(b.name));
  };
  const linked = () => p.node.diagramRef?.documentId;
  return (
    <Menu
      button={(toggle, open) => (
        <button class="icon-btn" classList={{ pressed: open() }} title="The diagram this interaction stands for" onClick={toggle}>
          <span>Diagram</span>
        </button>
      )}
    >
      {(close) => (
        <div class="interaction-menu">
          <Show when={linked()}>
            {(id) => (
              <button
                class="menu-item"
                onClick={() => {
                  close();
                  void openDocumentById(id());
                }}
              >
                <span>Open “{p.node.text.trim() || "the diagram"}”</span>
              </button>
            )}
          </Show>
          <div class="menu-title">Stands for</div>
          <div class="interaction-list">
            <For each={diagrams()} fallback={<p class="menu-note">No other diagrams in this project yet.</p>}>
              {(d) => (
                <button
                  class="menu-item with-icon"
                  classList={{ current: d.id === linked() }}
                  onClick={() => {
                    close();
                    void linkInteractionTo(p.node.id, d.id);
                  }}
                >
                  <BoardIcon kind="flow" diagram={d.diagram} />
                  <span>{d.name}</span>
                </button>
              )}
            </For>
          </div>
          <button
            class="menu-item"
            onClick={() => {
              close();
              void linkInteractionToNew(p.node.id, "sequence", p.node.text.trim() || "Sequence diagram");
            }}
          >
            <span>New sequence diagram{p.node.text.trim() ? ` “${p.node.text.trim()}”` : ""}</span>
          </button>
          <Show when={linked()}>
            <button
              class="menu-item"
              onClick={() => {
                close();
                linkInteraction(p.node.id, null);
              }}
            >
              <span class="muted">None: only its name</span>
            </button>
          </Show>
        </div>
      )}
    </Menu>
  );
}
