// The wiki switch on the project page: on, the project has pages (a "Pages"
// tree in the sidebar, starting with a home page); off, they are hidden (kept).

import { Show } from "solid-js";
import type { Project } from "../core/types";
import { IconWiki } from "../ui/icons";
import { openDocument } from "../workspace/workspace";
import { homeOf } from "./pages";
import { pages, setWiki } from "./wikiStore";

export function WikiSettings(p: { project: Project; editable: boolean }) {
  const on = () => !!p.project.wiki?.enabled;
  const home = () => homeOf(pages(p.project.id));
  return (
    <div class="wiki-settings">
      <span class="wiki-settings-icon">
        <IconWiki />
      </span>
      <div class="wiki-settings-text">
        <strong>Wiki</strong>
        <span>
          {on()
            ? `${pages(p.project.id).length} ${pages(p.project.id).length === 1 ? "page" : "pages"}, under Pages in the sidebar.`
            : "Pages for what the team knows, next to the boards: nested pages that link and embed boards and tickets."}
        </span>
      </div>
      <Show when={on() && home()}>
        {(h) => (
          <button class="text-btn small" onClick={() => openDocument(p.project.id, h().id)}>
            Open the wiki
          </button>
        )}
      </Show>
      <Show when={p.editable}>
        <label class="wiki-switch" title={on() ? "Hide the pages (they are kept)" : "Switch the wiki on"}>
          <input type="checkbox" checked={on()} onChange={(e) => void setWiki(p.project.id, e.currentTarget.checked)} />
          <span>{on() ? "On" : "Off"}</span>
        </label>
      </Show>
    </div>
  );
}
