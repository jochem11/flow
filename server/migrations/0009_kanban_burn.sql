-- Burn-up and burn-down: how much work a kanban board had, and each of its
-- sprints, and how much of it was done. A row each time that changed (kept when
-- a board is saved; at first also worked out from the board's saved versions):
-- "from `at` on it was so". sprint_id '' is the whole board.
CREATE TABLE kanban_burn (
    document_id   text NOT NULL REFERENCES documents ON DELETE CASCADE,
    sprint_id     text NOT NULL,
    at            timestamptz NOT NULL,
    cards_total   integer NOT NULL,
    cards_done    integer NOT NULL,
    points_total  double precision NOT NULL,
    points_done   double precision NOT NULL,
    hours_total   double precision NOT NULL,
    hours_done    double precision NOT NULL,
    PRIMARY KEY (document_id, sprint_id, at)
);
