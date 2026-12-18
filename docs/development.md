# For developers

[← Flow](../README.md) · [Running a server](self-hosting.md) · **For developers**

## The parts

```text
crates/flow-core   the documents (models) and everything made from them: SQL for 5 databases,
                   Mermaid, SVG/PNG, auto-layout, SQL import, card history, the UML model
server             Rust (Axum + PostgreSQL): accounts, projects and boards, rights, invites,
                   share links, comments, editing together (WebSocket, Yjs), and the web version
src-tauri          the desktop app (Tauri 2): a window for the same frontend, the tools from
                   flow-core run locally, the session token in the system keychain
src                the frontend (SolidJS), for the desktop app and the web version alike
```

## Running it locally

Needs Rust, Node and PostgreSQL (or Docker, see [Running a server](self-hosting.md)).

```bash
npm install
createdb flow
cp server/.env.example server/.env       # set DATABASE_URL; mail goes to server/outbox
(cd server && cargo run)                 # the server, on http://localhost:8080
npm run dev                              # the web version on http://localhost:1420 (talks to the server
                                         # through Vite's proxy; FLOW_SERVER=<url> for another one)
npm run app:dev                          # the desktop app, Flow Dev (talks to http://localhost:8080)
```

The desktop app uses `VITE_SERVER_URL` (default `http://localhost:8080`); its login screen can
switch to another server.

Before accounts existed, the desktop app kept projects on disk. You can upload those from the
account menu (bottom left): *Upload projects from this computer*. The files stay where they are.

## Tests

```bash
npm test                                                     # frontend (Vitest)
cargo test -p flow-core -p flowapp                           # documents, exports, imports; desktop app
DATABASE_URL=postgres://<user>@localhost/postgres cargo test -p flow-server   # the API, on a fresh database per test
```

Rules that exist in both TypeScript and Rust have shared cases in `fixtures/`, checked by both
sides: line routing, sequence activations, and UML rows. Some geometry is computed the same way
on both sides, so the app and the SVG export draw the same: the timing diagram (`timing.ts` and
`timing.rs`) and message arrows.

## Types between Rust and TypeScript

`src/bindings.ts` is generated from the Rust models (`crates/flow-core/src/models/`) and the
desktop commands (`src-tauri/src/commands/`) by tauri-specta: `npm run bindings` (also on
`npm run tauri dev`). Never edit it by hand. The server's API uses the same types.

## Rights

The rules are in [Working together](working-together.md#who-may-do-what). All of them are decided
in one place, `server/src/access.rs`. Every request and the co-editing WebSocket go through it.
The app hides what you cannot do (`src/core/access.ts`), and the server refuses it anyway.

## Editing together

While a board from the server is open, its content also lives in a shared Yjs document, synced
through the server (`server/src/collab.rs`, y-websocket protocol).

- **Item by item.** The editors keep working on their own stores. `src/collab/` mirrors them into
  the shared document item by item and field by field. So when two people change different
  things, both keep their change, and moving an item never loses or doubles it.
- **Undo.** Undo only undoes your own changes.
- **Votes.** Planning poker votes go through the board's presence, not its content, so they are
  never saved.
- **Text documents** use Tiptap's collaboration extension.
- **Read-only people.** The server drops changes from viewers, commenters and guests.

## Code map

```text
crates/flow-core/src/
  models/            project, document, flow (blocks, lines, messages, timing, model links),
                     text, kanban (sprints, Scrum commitments, retros, epics, releases), eer,
                     chart, wiki, report (blocks), time (sessions, the time report), burn (work
                     over time), card_events (what happened to each card), access (roles,
                     comments), inbox, history, personal
  uml/               UML class rows (Mermaid and SVG read them)
  model.rs           one model: a project's classes, and where each is used
  timing.rs          the geometry of a timing diagram (the app has the same in timing.ts)
  eer.rs             EER → SQL                 sql_import.rs  SQL → EER
  dbml.rs            EER ↔ DBML (dbdiagram.io)
  mermaid.rs         documents → Mermaid       flow.rs        layout, export files
  flow_svg.rs        flowchart → SVG           folders.rs     the folder tree
server/src/
  auth.rs            sessions, password, Google, mail links
  access.rs          who may do what
  collab.rs          rooms for editing together
  events.rs          live notices to the app (a project changed, a new mention)
  routes/            projects, documents, members (invites, Scrum roles), sharing (links,
                     guests), comments, inbox (mentions), activity, history (versions),
                     templates, files (images), trash, personal (stars, recent), wiki (pages,
                     the published site, board drawings), time (the time report, time not on a
                     card), burn (a kanban board's work over time), card_events (each card's
                     history), model (the project's classes), tools (flow-core for the web
                     version)
  migrations/        the database tables, applied on start
src/
  app/               the shell: App (keys, copy/paste), Gate (login, link pages), routes
  core/              services and data: api.ts and server.ts (the server, or the desktop
                     app's own Rust), auth, access (what you may do), offline, types, toast,
                     geometry and snapping, colors, files (images on boards), Scrum roles
  ui/                building blocks: Menu, Dialog, ColorPicker, icons, markdown, code views
  workspace/         projects, the open board and autosave (workspace.ts), board types
                     (boardTypes.ts), Sidebar, TopBar, the board menu, quick open
                     (CommandPalette), the project's look and activity, history/ (versions),
                     comments/ (and the inbox), sharing/ (also People and Scrum roles),
                     present/, time/ (the time overview, logging time, the sidebar's Time row)
  wiki/              the page tree, a page with its links and embeds, the published site
  account/           account settings and menu
  collab/            editing together (Yjs), and the people on the board
  boards/
    registry.ts      every kind of board: how its content is loaded, saved, restored,
                     copied and pasted (add a kind here, not as a switch elsewhere)
    flow/            flowcharts and diagrams: Canvas, blocks, lines, store/ (the editor's
                     state), diagrams/ (sequence, mind map), uml/ (class diagrams, design
                     checks, instances, messages, interaction uses, timing, the shared model)
    kanban/          columns, backlog and sprints, summary, board, list, timeline, ticket ids,
                     the timer; Scrum: planning, daily, refinement (poker), retro, Definition
                     of Done and Ready, epics, releases and the roadmap (scrum.ts, events.ts,
                     roadmap.ts and poker.ts hold the rules)
    eer/             EER diagrams, SQL and DBML     text/   documents (Word-like editor)
    chart/           charts
    report/          report boards: the blocks (blocks.tsx is the registry of kinds), time,
                     burn, sprint cards, velocity and flow (flow.ts: cumulative flow, cycle times)
  styles/            the styles, one file per part, in the order they apply (index.css)
  templates/         the built-in templates
```
