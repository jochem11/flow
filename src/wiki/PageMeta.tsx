// A page's status (draft, in review, published), labels and owner, in its
// header. Everyone sees them; those who may edit the page change them.

import { createResource, createSignal, For, Show } from "solid-js";
import { Avatar } from "../account/AccountMenu";
import { me } from "../core/auth";
import { people, personById } from "../core/people";
import { roleCanEdit } from "../core/roles";
import { del, get, put } from "../core/server";
import { toast } from "../core/toast";
import { errMsg } from "../core/api";
import type { PageStatus } from "../core/types";
import { Menu } from "../ui/Menu";
import type { PageDoc } from "./pages";
import { pages, updatePage } from "./wikiStore";

export const STATUSES: { value: PageStatus; label: string }[] = [
  { value: "draft", label: "Draft" },
  { value: "inReview", label: "In review" },
  { value: "published", label: "Published" },
];
export const statusLabel = (s: PageStatus | undefined) => STATUSES.find((x) => x.value === (s ?? "draft"))!.label;

/** Every label used on the project's pages, most used first */
export function labelsIn(projectId: string): string[] {
  const count = new Map<string, number>();
  for (const p of pages(projectId)) for (const l of p.page.labels ?? []) count.set(l, (count.get(l) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([l]) => l);
}

export function PageMetaBar(p: { page: PageDoc }) {
  const edits = () => roleCanEdit(p.page.role);
  const status = () => p.page.page.status ?? "draft";
  const labels = () => p.page.page.labels ?? [];
  const owner = () => (p.page.page.ownerId ? personById(p.page.page.ownerId) : undefined);
  const [adding, setAdding] = createSignal(false);
  const addLabel = (text: string) => {
    const l = text.trim().toLowerCase();
    setAdding(false);
    if (l && !labels().includes(l)) void updatePage(p.page, { labels: [...labels(), l] });
  };
  return (
    <div class="wiki-meta">
      <Menu
        button={(toggle, open) => (
          <button class={`page-status ${status()}`} classList={{ pressed: open() }} disabled={!edits()} title={edits() ? "Change the status" : "Status"} onClick={toggle}>
            {statusLabel(status())}
          </button>
        )}
      >
        {(close) => (
          <For each={STATUSES}>
            {(s) => (
              <button
                class="menu-item"
                classList={{ checked: s.value === status() }}
                onClick={() => {
                  close();
                  if (s.value !== status()) void updatePage(p.page, { status: s.value });
                }}
              >
                <span class={`page-status-dot ${s.value}`} /> {s.label}
              </button>
            )}
          </For>
        )}
      </Menu>
      <For each={labels()}>
        {(l) => (
          <span class="page-label">
            {l}
            <Show when={edits()}>
              <button class="page-label-x" title={`Take off the label ${l}`} onClick={() => void updatePage(p.page, { labels: labels().filter((x) => x !== l) })}>
                ×
              </button>
            </Show>
          </span>
        )}
      </For>
      <Show when={edits()}>
        <Show
          when={adding()}
          fallback={
            <button class="kd-link page-label-add" onClick={() => setAdding(true)}>
              + Label
            </button>
          }
        >
          <input
            class="page-label-input"
            list={`labels-${p.page.projectId}`}
            placeholder="label"
            maxLength={40}
            ref={(el) => queueMicrotask(() => el.focus())}
            onKeyDown={(e) => {
              if (e.key === "Enter") addLabel(e.currentTarget.value);
              if (e.key === "Escape") setAdding(false);
            }}
            onBlur={(e) => addLabel(e.currentTarget.value)}
          />
          <datalist id={`labels-${p.page.projectId}`}>
            <For each={labelsIn(p.page.projectId).filter((l) => !labels().includes(l))}>{(l) => <option value={l} />}</For>
          </datalist>
        </Show>
      </Show>
      <WatchButton page={p.page} />
      <Menu
        button={(toggle, open) => (
          <button class="page-owner" classList={{ pressed: open() }} disabled={!edits() || !people().length} title="Who looks after this page" onClick={toggle}>
            <Show when={owner()} fallback={<span class="page-owner-none">{edits() ? "+ Owner" : "No owner"}</span>}>
              {(o) => (
                <>
                  <Avatar name={o().name} url={o().avatarUrl} size={18} />
                  <span>{o().name}</span>
                </>
              )}
            </Show>
          </button>
        )}
      >
        {(close) => (
          <>
            <div class="menu-title">Who looks after this page</div>
            <For each={people()}>
              {(u) => (
                <button
                  class="menu-item"
                  classList={{ checked: u.id === p.page.page.ownerId }}
                  onClick={() => {
                    close();
                    void updatePage(p.page, { ownerId: u.id });
                  }}
                >
                  <span class="assign-option">
                    <Avatar name={u.name} url={u.avatarUrl} size={20} />
                    {u.name}
                    <Show when={u.id === me()?.user.id}> (you)</Show>
                  </span>
                </button>
              )}
            </For>
            <Show when={p.page.page.ownerId}>
              <button
                class="menu-item"
                onClick={() => {
                  close();
                  const { ownerId: _, ...rest } = p.page.page;
                  void updatePage({ ...p.page, page: rest }, {});
                }}
              >
                No owner
              </button>
            </Show>
          </>
        )}
      </Menu>
    </div>
  );
}

/** Watch: told in the inbox when the page changes (who made it watches it already) */
function WatchButton(p: { page: PageDoc }) {
  const [state, { mutate }] = createResource(
    () => (p.page.role && me() ? p.page.id : null),
    (id) => get<{ watching: boolean }>(`/documents/${id}/watch`).then((r) => r.watching).catch(() => false),
  );
  const flip = async () => {
    const on = !state();
    mutate(on);
    try {
      await (on ? put(`/documents/${p.page.id}/watch`, {}) : del(`/documents/${p.page.id}/watch`));
      toast(on ? "Watching: you are told when this page changes" : "No longer watching this page");
    } catch (e) {
      mutate(!on);
      toast(errMsg(e), "error");
    }
  };
  return (
    <Show when={state() !== undefined}>
      <button class="page-watch" classList={{ on: !!state() }} title={state() ? "Stop being told when this page changes" : "Be told in your inbox when this page changes"} onClick={() => void flip()}>
        {state() ? "Watching" : "Watch"}
      </button>
    </Show>
  );
}
