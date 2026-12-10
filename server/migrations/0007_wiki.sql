-- The wiki (switched on per project): pages are text documents with page data
-- (their place in the page tree, status, labels, owner). See flow-core models/wiki.rs.
ALTER TABLE documents ADD COLUMN page jsonb;
ALTER TABLE projects ADD COLUMN wiki jsonb;
CREATE INDEX documents_pages ON documents (project_id) WHERE page IS NOT NULL;

-- Following a page: told in the inbox when it changes.
CREATE TABLE page_watches (
    user_id     text NOT NULL REFERENCES users ON DELETE CASCADE,
    document_id text NOT NULL REFERENCES documents ON DELETE CASCADE,
    created_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, document_id)
);

-- A notice about a page (changed, or a mention in its text) has no comment.
ALTER TABLE notifications ALTER COLUMN comment_id DROP NOT NULL;
