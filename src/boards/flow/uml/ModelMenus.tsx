// One model over the project's diagrams (model.ts): which class a lifeline,
// instance or object is one of; where a class is used; and a card for a use case.

import { createSignal, For, Show } from "solid-js";
import type { FlowNode } from "../../../core/types";
import { toast } from "../../../core/toast";
import { Menu } from "../../../ui/Menu";
import { openDoc } from "../../../workspace/workspace";
import { boardDocs, createLinkedCard, openLinkedNode } from "../../kanban/links";
import { setModelRef } from "../store";
import { classNamed, classOf, textWithClass, type ModelClass } from "./model";
import { classesOf, loadClasses } from "./modelData";

/** The class a lifeline, instance or object is one of: picked from the project's class diagrams */
export function ClassMenu(p: { node: FlowNode }) {
  const projectId = () => openDoc()?.projectId ?? "";
  const [query, setQuery] = createSignal("");
  const current = () => classOf(classesOf(projectId()), p.node);
  const list = () => {
    const q = query().trim().toLowerCase();
    return classesOf(projectId()).filter((c) => !(c.documentId === openDoc()?.id && c.nodeId === p.node.id) && (!q || c.name.toLowerCase().includes(q)));
  };
  const pick = (c: ModelClass | null) => setModelRef(p.node.id, c ? { documentId: c.documentId, nodeId: c.nodeId } : null, c ? textWithClass(p.node, c.name) : p.node.text);
  return (
    <Menu
      button={(toggle, open) => (
        <button
          class="icon-btn"
          classList={{ pressed: open(), linked: !!p.node.modelRef }}
          title="The class this is one of (from a class diagram of the project)"
          onClick={() => {
            void loadClasses(projectId());
            toggle();
          }}
        >
          <span>{p.node.modelRef ? `Class: ${current()?.name ?? classNamed(p.node) ?? "…"}` : "Class"}</span>
        </button>
      )}
    >
      {(close) => (
        <div class="model-menu">
          <Show when={current()}>
            {(c) => (
              <button
                class="menu-item"
                onClick={() => {
                  close();
                  void openLinkedNode(c().documentId, c().nodeId);
                }}
              >
                <span>Open {c().name} in “{c().documentName}”</span>
              </button>
            )}
          </Show>
          <div class="menu-title">One of</div>
          <input class="kd-input model-search" placeholder="Search classes…" value={query()} onInput={(e) => setQuery(e.currentTarget.value)} onKeyDown={(e) => e.stopPropagation()} />
          <div class="model-list">
            <For each={list()} fallback={<p class="menu-note">{classesOf(projectId()).length ? "No class by that name" : "No classes in this project yet: draw them on a class diagram."}</p>}>
              {(c) => (
                <button
                  class="menu-item"
                  classList={{ current: current() === c }}
                  onClick={() => {
                    close();
                    pick(c);
                  }}
                >
                  <span>{c.name}</span>
                  <small>{c.documentName}</small>
                </button>
              )}
            </For>
          </div>
          <Show when={p.node.modelRef}>
            <button
              class="menu-item"
              onClick={() => {
                close();
                pick(null);
              }}
            >
              <span class="muted">None: its name is its own</span>
            </button>
          </Show>
        </div>
      )}
    </Menu>
  );
}

/** Where a class is used: the lifelines, instances and objects on other boards that are one of it */
export function UsedInMenu(p: { node: FlowNode }) {
  const projectId = () => openDoc()?.projectId ?? "";
  const uses = () => classesOf(projectId()).find((c) => c.documentId === openDoc()?.id && c.nodeId === p.node.id)?.usedIn ?? [];
  return (
    <Menu
      button={(toggle, open) => (
        <button
          class="icon-btn"
          classList={{ pressed: open() }}
          title="The diagrams with a lifeline, instance or object of this class"
          onClick={() => {
            void loadClasses(projectId());
            toggle();
          }}
        >
          <span>Used in{uses().length ? ` (${uses().length})` : ""}</span>
        </button>
      )}
    >
      {(close) => (
        <div class="model-menu">
          <div class="menu-title">Used in</div>
          <For each={uses()} fallback={<p class="menu-note">Nothing yet: pick this class under Class on a lifeline or instance elsewhere.</p>}>
            {(u) => (
              <button
                class="menu-item"
                onClick={() => {
                  close();
                  void openLinkedNode(u.documentId, u.nodeId);
                }}
              >
                <span>{u.documentName}</span>
              </button>
            )}
          </For>
        </div>
      )}
    </Menu>
  );
}

/** A use case becomes work: a card on the project's kanban board, linked to it */
export function MakeCardButton(p: { node: FlowNode }) {
  const target = () => boardDocs()[0];
  return (
    <button
      class="icon-btn"
      disabled={!target() || !p.node.text.trim()}
      title={target() ? `A card for this use case, on “${target()!.name}” (linked to it)` : "There is no kanban board in this project"}
      onClick={async () => {
        const b = target();
        if (!b) return;
        await createLinkedCard(b.id, p.node.text.trim().split("\n")[0], p.node.id);
        toast(`A card on “${b.name}”, linked to this use case`);
      }}
    >
      <span>Make a card</span>
    </button>
  );
}
