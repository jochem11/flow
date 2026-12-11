-- What happened to the cards of a kanban board, kept when it is saved (and at
-- first worked out from its saved versions): added, moved, into another sprint,
-- done, reopened, removed. For the Daily Scrum, flow and cycle times.
CREATE TABLE card_events (
    id           bigserial PRIMARY KEY,
    document_id  text NOT NULL REFERENCES documents ON DELETE CASCADE,
    card_id      text NOT NULL,
    at           timestamptz NOT NULL DEFAULT now(),
    kind         text NOT NULL,                  -- added | moved | sprint | done | reopened | removed
    from_value   text,                           -- a column or sprint id
    to_value     text,
    user_id      text REFERENCES users ON DELETE SET NULL
);
CREATE INDEX card_events_document ON card_events (document_id, at);
