// The wiki switch on the project page: on, the project has pages (a "Pages"
// tree in the sidebar, starting with a home page); off, they are hidden (kept).

import { Show } from "solid-js";
import type { Project } from "../core/types";
import { IconWiki } from "../ui/icons";
import { openDocument } from "../workspace/workspace";
import { homeOf } from "./pages";
import { pages, publicLink, publishWiki, setWiki } from "./wikiStore";
import { roleOwns } from "../core/roles";
import { toast } from "../core/toast";

export function WikiSettings(p: { project: Project; editable: boolean }) {
  const on = () => !!p.project.wiki?.enabled;
  const home = () => homeOf(pages(p.project.id));
  return (
    <>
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
    {/* The public site: for the project's owners, on the server */}
    <Show when={on() && p.project.role}>
      <Publish project={p.project} />
    </Show>
    </>
  );
}

function Publish(p: { project: Project }) {
  const token = () => p.project.wiki?.publishedToken;
  const owns = () => roleOwns(p.project.role) || p.project.role === "coOwner";
  const published = () => pages(p.project.id).filter((x) => x.page.status === "published").length;
  return (
    <div class="wiki-publish">
      <div class="wiki-settings-text">
        <strong>Public site</strong>
        <span>
          {token()
            ? `Anyone with the link reads the ${published()} published ${published() === 1 ? "page" : "pages"}, and the boards shown in them.`
            : "Publish the wiki as a read-only website: only pages with the status Published, and the boards they embed."}
        </span>
        <Show when={token()}>
          {(t) => (
            <div class="wiki-publish-link">
              <a href={publicLink(t())} target="_blank" rel="noopener">
                {publicLink(t())}
              </a>
              <button class="text-btn small" onClick={() => void navigator.clipboard?.writeText(publicLink(t())).then(() => toast("Link copied"))}>
                Copy
              </button>
            </div>
          )}
        </Show>
      </div>
      <Show when={owns()} fallback={<span class="wiki-publish-state">{token() ? "Published" : "Not published"}</span>}>
        <label class="wiki-switch" title={token() ? "Stop publishing (the link stops working)" : "Publish the wiki"}>
          <input type="checkbox" checked={!!token()} onChange={(e) => void publishWiki(p.project.id, e.currentTarget.checked)} />
          <span>{token() ? "Published" : "Off"}</span>
        </label>
      </Show>
    </div>
  );
}
