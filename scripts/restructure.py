#!/usr/bin/env python3
"""Moves the frontend files into feature folders and rewrites every relative
import to match (git mv, so history follows). Run from the repo root.

    python3 scripts/restructure.py          # moves
    python3 scripts/restructure.py --dry    # only prints the plan

A file that exists but has no place below stops the run (nothing is moved), so
the same script can be used on another branch with a few more files."""

import os, re, subprocess, sys

# Folder for each file (path relative to src/). A folder ending in "/" keeps the name.
PLAN = {
    # ---- app: the shell around everything ----
    "App.tsx": "app/", "components/Gate.tsx": "app/", "components/LoginScreen.tsx": "app/",
    "components/Shortcuts.tsx": "app/", "lib/route.ts": "app/", "lib/layout.ts": "app/",
    # (renamed: next to Shortcuts.tsx, and macOS does not tell the two apart by case)
    "lib/shortcuts.ts": "app/shortcutList.ts", "lib/topActions.ts": "app/", "lib/inView.ts": "app/",
    # ---- core: services and data, no screens ----
    **{f"lib/{n}": "core/" for n in [
        "api.ts", "server.ts", "offline.ts", "auth.ts", "events.ts", "types.ts", "toast.ts", "roles.ts",
        "access.ts", "files.ts", "people.ts", "brand.ts", "match.ts", "match.test.ts", "colors.ts",
        "colors.test.ts", "geometry.ts", "geometry.test.ts", "snapping.ts", "snapping.test.ts",
        "version.ts", "theme.ts"]},
    # ---- collab: editing together ----
    **{f"lib/collab/{n}": "collab/" for n in ["index.ts", "merge.ts", "merge.test.ts", "snap.ts", "snap.test.ts", "ylist.ts", "ylist.test.ts"]},
    "components/Presence.tsx": "collab/",
    # ---- ui: building blocks used everywhere ----
    **{f"components/{n}": "ui/" for n in ["Menu.tsx", "Dialog.tsx", "ConfirmButton.tsx", "ColorPicker.tsx", "FloatingBar.tsx", "icons.tsx",
                                          "Toasts.tsx", "CodeView.tsx", "PreviewDialog.tsx", "IconPanel.tsx"]},
    "lib/highlight.ts": "ui/", "lib/highlight.test.ts": "ui/",
    "components/Markdown.tsx": "ui/markdown/", "lib/markdown.ts": "ui/markdown/renderMarkdown.ts", "lib/mdFormat.ts": "ui/markdown/",
    # ---- workspace: projects, boards, sidebar, top bar ----
    "lib/workspace.ts": "workspace/", "lib/personal.ts": "workspace/", "lib/boardTypes.ts": "workspace/",
    **{f"components/{n}": "workspace/" for n in ["kinds.tsx", "editors.tsx", "Sidebar.tsx", "TopBar.tsx", "BoardDialogs.tsx",
                                                 "CommandPalette.tsx", "ProjectActivity.tsx", "ProjectLook.tsx"]},
    "lib/history.ts": "workspace/history/", "lib/versionDiff.ts": "workspace/history/", "lib/versionDiff.test.ts": "workspace/history/",
    "components/ShareDialog.tsx": "workspace/sharing/",
    "lib/comments.ts": "workspace/comments/commentStore.ts", "components/Comments.tsx": "workspace/comments/",
    "lib/inbox.ts": "workspace/comments/", "components/InboxButton.tsx": "workspace/comments/",
    "lib/present.ts": "workspace/present/", "components/Presenter.tsx": "workspace/present/",
    # ---- account ----
    **{f"components/{n}": "account/" for n in ["AccountDialog.tsx", "AccountMenu.tsx", "UploadDialog.tsx"]},
    # ---- boards: one folder per kind ----
    **{f"components/{n}": "boards/flow/" for n in ["Canvas.tsx", "NodeView.tsx", "Edges.tsx", "EdgeMenus.tsx", "ContextBar.tsx",
                                                   "Toolbar.tsx", "AlignMenu.tsx", "ZoomControls.tsx", "FindAndMap.tsx",
                                                   "DiagramImportDialog.tsx", "MermaidDialog.tsx"]},
    **{f"lib/{n}": "boards/flow/" for n in ["camera.ts", "interactions.ts", "touch.ts", "edgePan.ts", "edgePan.test.ts", "a11y.ts",
                                            "pasteDiagram.ts", "pasteFormat.ts", "pasteFormat.test.ts"]},
    **{f"lib/store/{n}": "boards/flow/store/" for n in ["clipboard.ts", "delete.test.ts", "edges.ts", "edit.ts", "fragments.ts", "frames.ts",
                                                        "history.ts", "index.ts", "lanes.ts", "nodes.ts", "state.ts"]},
    "components/ClassPanel.tsx": "boards/flow/uml/", "components/TypePicker.tsx": "boards/flow/uml/",
    "components/DesignChecks.tsx": "boards/flow/uml/DesignChecksPanel.tsx",
    **{f"lib/{n}": "boards/flow/uml/" for n in ["classModel.ts", "classModel.test.ts", "classRelations.ts", "classRelations.test.ts",
                                                "umlClass.ts", "umlClass.test.ts", "designChecks.ts", "designChecks.test.ts"]},
    **{f"lib/{n}": "boards/flow/diagrams/" for n in ["sequence.ts", "sequence.test.ts", "mindmap.ts", "mindmap.test.ts"]},
    **{f"components/{n}": "boards/kanban/" for n in ["KanbanEditor.tsx", "KanbanBacklog.tsx", "KanbanCardDialog.tsx", "KanbanSummary.tsx",
                                                     "KanbanTimeline.tsx", "KanbanViews.tsx", "CardLinks.tsx",
                                                     "CardLinksMenu.tsx", "TimerIndicator.tsx"]},
    "components/Planning.tsx": "boards/kanban/PlanningFields.tsx",
    **{f"lib/{n}": "boards/kanban/" for n in ["kanban.ts", "kanbanView.ts", "planning.ts", "planning.test.ts", "tickets.ts",
                                              "tickets.test.ts", "timer.ts", "links.ts"]},
    "components/EerEditor.tsx": "boards/eer/", "components/SqlDialog.tsx": "boards/eer/", "components/SqlImportDialog.tsx": "boards/eer/",
    "lib/eer.ts": "boards/eer/", "lib/eerChecks.ts": "boards/eer/", "lib/eerChecks.test.ts": "boards/eer/",
    "components/RichTextEditor.tsx": "boards/text/", "components/WordToolbar.tsx": "boards/text/",
    "lib/textComments.ts": "boards/text/", "lib/textComments.test.ts": "boards/text/",
    "components/ChartEditor.tsx": "boards/chart/",
    **{f"lib/chart/{n}": "boards/chart/" for n in ["render.ts", "render.test.ts", "store.ts"]},
}

# Files that stay where they are
STAY = {"index.tsx", "bindings.ts", "vite-env.d.ts", "lucide-icons.d.ts", "styles.css"}

SRC = "src"
CODE = (".ts", ".tsx")
IMPORT = re.compile(r'''((?:from|import)\s*\(?\s*)(["'])(\.{1,2}/[^"']*)\2''')


def target(rel):
    dest = PLAN[rel]
    return dest + os.path.basename(rel) if dest.endswith("/") else dest


def resolve(base_dir, spec, exists):
    """The file a relative import means, with how it was written (extension, /index).
    Also one outside src/ (the fixtures): that one does not move."""
    p = os.path.normpath(os.path.join(base_dir, spec))
    for suffix in ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]:
        if (p + suffix) in exists or os.path.isfile(os.path.join(SRC, p + suffix)):
            return p + suffix, suffix
    return None, None


def main():
    dry = "--dry" in sys.argv
    files = sorted(os.path.relpath(os.path.join(d, f), SRC) for d, _, fs in os.walk(SRC) for f in fs if f.endswith(CODE))
    code_dirs = ("components/", "lib/")
    missing = [f for f in files if f.startswith(code_dirs) or f in ("App.tsx",) if f not in PLAN]
    extra = [f for f in PLAN if f not in files]
    if missing or extra:
        for f in missing:
            print("no place for", f)
        for f in extra:
            print("in the plan, not on this branch:", f)
        if missing:
            sys.exit(1)
    moves = {f: target(f) for f in files if f in PLAN}
    new_of = lambda f: moves.get(f, f)
    # macOS (and Windows) do not tell Foo.tsx from foo.ts apart in an import: none of those in one folder
    seen = {}
    for f in files:
        n = new_of(f)
        key = (os.path.dirname(n), os.path.splitext(os.path.basename(n))[0].lower())
        if key in seen and seen[key] != n:
            print("same name but for case:", seen[key], "and", n)
            sys.exit(1)
        seen[key] = n
    everything = set(os.path.relpath(os.path.join(d, f), SRC) for d, _, fs in os.walk(SRC) for f in fs)
    # Rewrite imports (in the old places, before moving)
    changed = 0
    for f in files:
        path = os.path.join(SRC, f)
        text = open(path, encoding="utf-8").read()
        old_dir = os.path.dirname(f)
        new_dir = os.path.dirname(new_of(f))

        def fix(m):
            spec = m.group(3)
            file, suffix = resolve(old_dir, spec, everything)
            if file is None:
                return m.group(0)  # not a file of ours (or already broken): left as it is
            dest = new_of(file)
            if suffix:  # written without the extension (or as a folder)
                dest = dest[: -len(suffix)] if dest.endswith(suffix) else os.path.splitext(dest)[0]
            rel = os.path.relpath(dest, new_dir or ".")
            if not rel.startswith("."):
                rel = "./" + rel
            return f"{m.group(1)}{m.group(2)}{rel}{m.group(2)}"

        out = IMPORT.sub(fix, text)
        if out != text:
            changed += 1
            if not dry:
                open(path, "w", encoding="utf-8").write(out)
    print(f"imports rewritten in {changed} files")
    for old, new in moves.items():
        if old == new:
            continue
        print(f"  {old} -> {new}" if dry else "", end="\n" if dry else "")
        if not dry:
            os.makedirs(os.path.join(SRC, os.path.dirname(new)), exist_ok=True)
            subprocess.run(["git", "mv", os.path.join(SRC, old), os.path.join(SRC, new)], check=True)
    if not dry:
        for d in ["components", "lib/chart", "lib/collab", "lib/store", "lib"]:
            p = os.path.join(SRC, d)
            if os.path.isdir(p) and not os.listdir(p):
                os.rmdir(p)
    print(f"{len(moves)} files moved" if not dry else f"{len(moves)} files to move")


if __name__ == "__main__":
    main()
