-- Time spent in a project that is not on a kanban card: research, meetings,
-- reviews, support. (Time on cards stays in the card, in the board's content.)
-- A session without `ended_at` is a running timer; each person has at most one.
CREATE TABLE time_entries (
    id           text PRIMARY KEY,
    project_id   text NOT NULL REFERENCES projects ON DELETE CASCADE,
    user_id      text REFERENCES users ON DELETE SET NULL,
    user_name    text NOT NULL,                -- their name then, so it still reads after they leave
    started_at   timestamptz NOT NULL,
    ended_at     timestamptz,
    activity     text NOT NULL DEFAULT '',     -- what was done: "Compared three payment providers"
    category     text NOT NULL DEFAULT '',     -- what kind of work: Research, Meeting, ...
    document_id  text REFERENCES documents ON DELETE SET NULL,  -- a board it was about, if any
    created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX time_entries_project ON time_entries (project_id, started_at);
CREATE INDEX time_entries_running ON time_entries (user_id) WHERE ended_at IS NULL;
