// The list that opens while typing `[[` (a page or board to link) or `@` (a
// person to mention) in a wiki page: arrow keys and Enter pick, Esc closes.
// Drawn with Solid into a box next to the text, for Tiptap's Suggestion plugin.

import type { SuggestionKeyDownProps, SuggestionProps } from "@tiptap/suggestion";
import { createSignal, For, type JSX, Show } from "solid-js";
import { render } from "solid-js/web";

export interface SuggestItem {
  id: string;
  label: string;
  /** Small text after it (what kind of board, the project) */
  sub?: string;
  icon?: () => JSX.Element;
}

/** A `render` for Suggestion: the list, kept next to where one types */
export function suggestPopup<I extends SuggestItem>(empty: string) {
  return () => {
    let box: HTMLDivElement | null = null;
    let dispose: (() => void) | null = null;
    const [props, setProps] = createSignal<SuggestionProps<I, I> | null>(null);
    const [active, setActive] = createSignal(0);
    const place = (p: SuggestionProps<I, I>) => {
      const r = p.clientRect?.();
      if (!box || !r) return;
      const below = r.bottom + 6 + 260 < window.innerHeight;
      box.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - 300))}px`;
      box.style.top = below ? `${r.bottom + 6}px` : "";
      box.style.bottom = below ? "" : `${window.innerHeight - r.top + 6}px`;
    };
    const pick = (i: number) => {
      const p = props();
      const item = p?.items[i];
      if (p && item) p.command(item);
    };
    return {
      onStart: (p: SuggestionProps<I, I>) => {
        setProps(() => p);
        setActive(0);
        box = document.createElement("div");
        box.className = "suggest-list panel";
        document.body.appendChild(box);
        dispose = render(
          () => (
            <div role="listbox">
              <For each={props()?.items ?? []} fallback={<p class="suggest-empty">{empty}</p>}>
                {(item, i) => (
                  <button
                    class="suggest-item"
                    classList={{ active: i() === active() }}
                    role="option"
                    aria-selected={i() === active()}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      pick(i());
                    }}
                    onMouseEnter={() => setActive(i())}
                  >
                    <Show when={item.icon}>{(icon) => <span class="suggest-icon">{icon()()}</span>}</Show>
                    <span class="suggest-label">{item.label}</span>
                    <Show when={item.sub}>
                      <small>{item.sub}</small>
                    </Show>
                  </button>
                )}
              </For>
            </div>
          ),
          box,
        );
        place(p);
      },
      onUpdate: (p: SuggestionProps<I, I>) => {
        setProps(() => p);
        if (active() >= p.items.length) setActive(0);
        place(p);
      },
      onKeyDown: ({ event }: SuggestionKeyDownProps) => {
        const n = props()?.items.length ?? 0;
        if (event.key === "ArrowDown") return n ? (setActive((active() + 1) % n), true) : false;
        if (event.key === "ArrowUp") return n ? (setActive((active() - 1 + n) % n), true) : false;
        if (event.key === "Enter" || event.key === "Tab") {
          if (!n) return false;
          pick(active());
          return true;
        }
        if (event.key === "Escape") {
          box?.remove();
          return true;
        }
        return false;
      },
      onExit: () => {
        dispose?.();
        box?.remove();
        box = null;
        dispose = null;
      },
    };
  };
}
