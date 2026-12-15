import { FlowPresence, trackPointer as trackPresence } from "../../collab/Presence";
import { FlowCommentPins, PlacingOverlay } from "../../workspace/comments/Comments";
import { canEdit } from "../../core/access";
import { createMemo, For, onCleanup, onMount, Show } from "solid-js";
import { panBy, setPointer, setViewport, toWorld, zoomAt } from "./camera";
import { beginLine, beginMarquee, beginPan, blurActive } from "./interactions";
import { addNode, board, createNode, isContainer, select, setUi, ui } from "./store";
import { EdgeEnds, EdgeLabels, EdgesLayer, MessagesLayer } from "./Edges";
import { currentFlowType } from "./Toolbar";
import { MOD } from "../../app/shortcutList";
import { FragmentConditions, FRAMES, NodeView } from "./NodeView";
import { addImages } from "../../core/files";
import { ContextBar } from "./ContextBar";
import { ExtendPicker } from "./ExtendPicker";
import { BRAND_FONTS, isColor } from "../../core/brand";
import { installTouch } from "./touch";
import { selectionText } from "./a11y";
import { openDoc, projectById } from "../../workspace/workspace";

/** The strip at the top of a section where a double-click renames it */
const FRAME_HEADER = 48;

export function Canvas() {
  let el!: HTMLDivElement;

  onMount(() => {
    setViewport(el);
    // The camera moves the board; the viewport itself never scrolls. A browser does
    // scroll it to show something that gets focus past its edge (on a phone, after a
    // tap), and then what is placed by the camera (the context bar) is off by that much
    const unscroll = () => (el.scrollLeft || el.scrollTop) && el.scrollTo(0, 0);
    el.addEventListener("scroll", unscroll);
    onCleanup(() => el.removeEventListener("scroll", unscroll));
    // The wheel listener must be non-passive to prevent browser zoom/scroll
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : 1;
      if (e.ctrlKey || e.metaKey) {
        // A trackpad pinch arrives as ctrl+wheel
        const dy = Math.max(-25, Math.min(25, e.deltaY * unit));
        zoomAt(e.clientX, e.clientY, Math.exp(-dy * 0.01));
      } else if (e.shiftKey && !e.deltaX) {
        panBy(-e.deltaY * unit, 0);
      } else {
        panBy(-e.deltaX * unit, -e.deltaY * unit);
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    onCleanup(installTouch(el));
    trackPresence(el, toWorld);
    onCleanup(() => el.removeEventListener("wheel", onWheel));
  });

  const onPointerDown = (e: PointerEvent) => {
    blurActive();
    if (e.button === 1 || (e.button === 0 && ui.spaceDown)) {
      e.preventDefault();
      beginPan(e);
      return;
    }
    if (e.button !== 0) return;
    // Viewing only: dragging the canvas moves it
    if (!canEdit()) {
      beginPan(e);
      return;
    }
    if (ui.tool === "line") {
      beginLine(e);
      return;
    }
    // A finger on the empty canvas moves it (a selection box is for a mouse)
    if (ui.tool === "select" && e.pointerType === "touch") {
      beginPan(e);
      return;
    }
    if (ui.tool !== "select") {
      // No focus change from the press itself: it would close the new block's text field at once
      e.preventDefault();
      const w = toWorld(e.clientX, e.clientY);
      const node = createNode(ui.tool, w.x, w.y);
      addNode(node);
      setUi({ tool: "select", editingNode: node.id });
      return;
    }
    beginMarquee(e);
  };

  const onDblClick = (e: MouseEvent) => {
    if (!canEdit()) return;
    const w = toWorld(e.clientX, e.clientY);
    // In the strip along the top of a section (beside its title): rename it
    const frame = board.nodes
      .filter((n) => FRAMES.includes(n.kind) && w.x >= n.x && w.x <= n.x + n.w && w.y >= n.y && w.y <= n.y + FRAME_HEADER)
      .sort((a, b) => a.w * a.h - b.w * b.h)[0];
    if (frame) {
      select([frame.id]);
      setUi("editingNode", frame.id);
      return;
    }
    const node = createNode("box", w.x, w.y);
    addNode(node);
    setUi("editingNode", node.id);
  };

  // Sections and swimlanes go in a layer below the edges, the largest at the back
  const containers = createMemo(() =>
    board.nodes.filter((n) => isContainer(n.kind)).sort((a, b) => b.w * b.h - a.w * a.h),
  );
  const blocks = createMemo(() => board.nodes.filter((n) => !isContainer(n.kind)));

  const worldTransform = () =>
    `translate(${board.camera.x}px, ${board.camera.y}px) scale(${board.camera.zoom})`;

  const grid = () => {
    const c = board.camera;
    const size = 20 * c.zoom;
    return {
      "background-size": `${size}px ${size}px`,
      "background-position": `${c.x}px ${c.y}px`,
    };
  };

  // The project's look (accent, typeface) and the board's (clean or a sketch)
  const brandStyle = () => {
    const b = projectById(openDoc()?.projectId ?? "")?.brand;
    const font = b?.font ? BRAND_FONTS[b.font] : undefined;
    return {
      ...grid(),
      ...(b?.accent && isColor(b.accent) ? { "--brand": b.accent } : {}),
      ...(font ? { "--brand-font": font } : {}),
    };
  };

  return (
    <div
      ref={el}
      class="viewport"
      // For a keyboard and a screen reader: the board is one place to be in;
      // Tab goes through its blocks, and what is selected is said (below)
      tabIndex={0}
      role="application"
      aria-roledescription="board"
      aria-label={`${openDoc()?.name ?? "Board"}: ${board.nodes.length} ${board.nodes.length === 1 ? "block" : "blocks"}. Tab goes through them.`}
      classList={{
        "look-sketch": board.look === "sketch",
        "tool-place": ui.tool !== "select",
        "can-pan": ui.spaceDown,
        panning: ui.panning,
        connecting: !!ui.connecting,
      }}
      style={brandStyle()}
      onPointerDown={onPointerDown}
      onPointerMove={(e) => setPointer(toWorld(e.clientX, e.clientY))}
      // Pictures dropped from the computer
      onDragOver={(e) => {
        if (canEdit() && e.dataTransfer?.types.includes("Files")) e.preventDefault();
      }}
      onDrop={(e) => {
        const files = [...(e.dataTransfer?.files ?? [])];
        if (!canEdit() || !files.length) return;
        e.preventDefault();
        void addImages(files, toWorld(e.clientX, e.clientY));
      }}
      onPointerLeave={() => setPointer(null)}
      onDblClick={onDblClick}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* A sketch's wobble (src/styles/: .look-sketch) */}
      <svg class="sketch-defs" aria-hidden="true">
        <filter id="flow-rough" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="7" />
          <feDisplacementMap in="SourceGraphic" scale="3.2" />
        </filter>
      </svg>
      <div class="world" style={{ transform: worldTransform() }}>
        <For each={containers()}>{(n) => <NodeView node={n} />}</For>
      </div>
      <EdgesLayer />
      <div class="world" style={{ transform: worldTransform() }}>
        <For each={blocks()}>{(n) => <NodeView node={n} />}</For>
      </div>
      {/* Messages above the lifelines, so stacked activation bars never hide their ends */}
      <MessagesLayer />
      {/*
        On top of everything: labels (never hidden), the ends of the selected line,
        comments and the others' cursors. A layer of its own, because each layer
        stacks by itself (its transform), so a z-index cannot lift things out of it.
      */}
      <div class="world" style={{ transform: worldTransform() }}>
        <EdgeLabels />
        <FragmentConditions />
        <EdgeEnds />
        <FlowCommentPins />
        <FlowPresence />
      </div>
      <Show when={canEdit()}>
        <ContextBar />
        <ExtendPicker />
      </Show>
      {/* An empty board: what to do first, for its type */}
      <Show when={canEdit() && board.nodes.length === 0 && !ui.connecting}>
        <div class="empty-hint">
          <strong>{currentFlowType().label}</strong>
          <p>{currentFlowType().hint}</p>
          <small>Press ? for all shortcuts, or {MOD}+K for commands.</small>
        </div>
      </Show>
      <PlacingOverlay kind="flow" />
      <div class="sr-only" aria-live="polite" aria-atomic="true">
        {selectionText()}
      </div>
    </div>
  );
}
