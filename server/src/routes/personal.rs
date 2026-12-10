//! What is someone's own: starred projects and boards, the boards they opened
//! lately ("Recent", the same on every device), and searching inside the boards
//! they can see (Cmd+K).

use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::routing::{get, post, put};
use axum::{Json, Router};
use chrono::{DateTime, Utc};
use flow_core::models::{DocumentKind, ItemKind, RecentBoard, SearchHit, Star};
use serde::Deserialize;

use super::projects::ms;
use crate::access::{combine, require_document};
use crate::auth::Caller;
use crate::error::ApiResult;
use crate::state::AppState;
use flow_core::models::Role;

/// How many boards "Recent" shows.
const RECENT: i64 = 8;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/stars", get(stars))
        .route("/stars/{id}", put(star).delete(unstar))
        .route("/recent", get(recent))
        .route("/documents/{id}/opened", post(opened))
        .route("/search", get(search))
}

async fn stars(State(state): State<AppState>, caller: Caller) -> ApiResult<Json<Vec<Star>>> {
    let rows: Vec<(String, String)> = sqlx::query_as("SELECT item_id, kind FROM stars WHERE user_id = $1 ORDER BY created_at")
        .bind(&caller.user()?.id)
        .fetch_all(&state.db)
        .await?;
    Ok(Json(rows.into_iter().filter_map(|(item_id, kind)| Some(Star { item_id, kind: ItemKind::parse(&kind)? })).collect()))
}

#[derive(Deserialize)]
struct NewStar {
    kind: ItemKind,
}

/// Stars a project or board (one the caller can see; the sidebar hides stars of
/// things that are gone or no longer shared).
async fn star(State(state): State<AppState>, caller: Caller, Path(id): Path<String>, Json(s): Json<NewStar>) -> ApiResult<StatusCode> {
    let user = caller.user()?;
    sqlx::query("INSERT INTO stars (user_id, item_id, kind) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING")
        .bind(&user.id)
        .bind(&id)
        .bind(s.kind.as_str())
        .execute(&state.db)
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn unstar(State(state): State<AppState>, caller: Caller, Path(id): Path<String>) -> ApiResult<StatusCode> {
    sqlx::query("DELETE FROM stars WHERE user_id = $1 AND item_id = $2").bind(&caller.user()?.id).bind(&id).execute(&state.db).await?;
    Ok(StatusCode::NO_CONTENT)
}

/// The app says a board was opened (for "Recent").
async fn opened(State(state): State<AppState>, caller: Caller, Path(id): Path<String>) -> ApiResult<StatusCode> {
    let Some(user) = caller.user.as_ref() else { return Ok(StatusCode::NO_CONTENT) };
    require_document(&state, &caller, &id, Role::Viewer).await?;
    sqlx::query(
        "INSERT INTO document_opens (user_id, document_id) VALUES ($1, $2)
         ON CONFLICT (user_id, document_id) DO UPDATE SET opened_at = now()",
    )
    .bind(&user.id)
    .bind(&id)
    .execute(&state.db)
    .await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(sqlx::FromRow)]
struct RecentRow {
    id: String,
    project_id: String,
    name: String,
    kind: String,
    diagram: Option<String>,
    opened_at: DateTime<Utc>,
    project_role: Option<String>,
    board_role: Option<String>,
}

/// The boards the caller opened last that they can still see, newest first.
async fn recent(State(state): State<AppState>, caller: Caller) -> ApiResult<Json<Vec<RecentBoard>>> {
    let user = caller.user()?;
    let rows = sqlx::query_as::<_, RecentRow>(
        "SELECT d.id, d.project_id, d.name, d.kind, d.content->'data'->>'diagram' AS diagram, o.opened_at,
                pm.role AS project_role, dr.role AS board_role
         FROM document_opens o
         JOIN documents d ON d.id = o.document_id AND d.deleted_at IS NULL
         JOIN projects p ON p.id = d.project_id AND p.deleted_at IS NULL
         LEFT JOIN project_members pm ON pm.project_id = d.project_id AND pm.user_id = $1
         LEFT JOIN document_roles dr ON dr.document_id = d.id AND dr.user_id = $1
         WHERE o.user_id = $1
         ORDER BY o.opened_at DESC
         LIMIT $2",
    )
    .bind(&user.id)
    .bind(RECENT * 2)
    .fetch_all(&state.db)
    .await?;
    let boards = rows
        .into_iter()
        .filter(|r| combine(r.project_role.as_deref().and_then(Role::parse), r.board_role.as_deref().and_then(Role::parse)).can_view())
        .take(RECENT as usize)
        .map(|r| RecentBoard {
            document_id: r.id,
            project_id: r.project_id,
            name: r.name,
            kind: serde_json::from_value::<DocumentKind>(serde_json::Value::String(r.kind)).unwrap_or(DocumentKind::Flow),
            diagram: r.diagram.and_then(|t| serde_json::from_value(serde_json::Value::String(t)).ok()),
            opened_at: ms(r.opened_at) as u64,
        })
        .collect();
    Ok(Json(boards))
}

#[derive(Deserialize)]
struct SearchQuery {
    q: String,
}

#[derive(sqlx::FromRow)]
struct HitRow {
    id: String,
    project_id: String,
    name: String,
    kind: String,
    diagram: Option<String>,
    hit: String,
    project_role: Option<String>,
    board_role: Option<String>,
    page: bool,
}

/// How many boards a search returns.
const HITS: usize = 20;

/// Markdown as it reads: without table rules, HTML tags (`<br>` in table cells),
/// heading, quote and list marks, `**`, `` ` `` and link addresses (`[text](url)`: text).
/// Plain text (a block's or a card's) comes out the same.
fn plain(text: &str) -> String {
    let mut lines = Vec::new();
    for line in text.lines() {
        let t = line.trim();
        // A table's rule (| --- | :---: |) or a horizontal rule
        if t.contains("--") && t.chars().all(|c| matches!(c, '|' | '-' | ':' | ' ' | '*' | '_')) {
            continue;
        }
        let t = t.trim_start_matches(['#', '>']).trim_start();
        let t = t.strip_prefix("- ").or_else(|| t.strip_prefix("* ")).or_else(|| t.strip_prefix("+ ")).unwrap_or(t);
        let t = t.strip_prefix("[ ] ").or_else(|| t.strip_prefix("[x] ")).unwrap_or(t);
        lines.push(t);
    }
    let joined = lines.join(" ");
    let chars: Vec<char> = joined.chars().collect();
    let mut out = String::with_capacity(joined.len());
    let mut i = 0;
    while i < chars.len() {
        let c = chars[i];
        // A tag: < then a letter or /, up to > (not "a < b")
        if c == '<' && chars.get(i + 1).is_some_and(|n| n.is_ascii_alphabetic() || *n == '/') {
            if let Some(end) = chars[i..].iter().take(64).position(|&x| x == '>') {
                out.push(' ');
                i += end + 1;
                continue;
            }
        }
        // A link's address: "](...)" goes, its text stays
        if c == ']' && chars.get(i + 1) == Some(&'(') {
            if let Some(end) = chars[i..].iter().position(|&x| x == ')') {
                i += end + 1;
                continue;
            }
        }
        match c {
            '|' => out.push(' '),
            '*' | '`' => {}
            '[' if i == 0 || chars[i - 1] != '\\' => {}
            '!' if chars.get(i + 1) == Some(&'[') => {}
            _ => out.push(c),
        }
        i += 1;
    }
    out
}

/// The text around the first match, at most about 80 characters, on one line.
fn snippet(text: &str, q: &str) -> String {
    let flat = plain(text).split_whitespace().collect::<Vec<_>>().join(" ");
    let lower = flat.to_lowercase();
    let at = lower.find(&q.to_lowercase()).unwrap_or(0);
    // Character positions, so a cut never splits a letter
    let chars: Vec<char> = flat.chars().collect();
    let start_char = lower[..at].chars().count().saturating_sub(30);
    let end_char = (start_char + 80).min(chars.len());
    let mut out: String = chars[start_char..end_char].iter().collect();
    if start_char > 0 {
        out.insert(0, '…');
    }
    if end_char < chars.len() {
        out.push('…');
    }
    out
}

/// Boards the caller can see with `q` in a block, a card, a table or the text:
/// one hit per board, the first matching text as its snippet.
async fn search(State(state): State<AppState>, caller: Caller, Query(sq): Query<SearchQuery>) -> ApiResult<Json<Vec<SearchHit>>> {
    let user = caller.user()?;
    let q = sq.q.trim();
    if q.chars().count() < 2 {
        return Ok(Json(vec![]));
    }
    // `label:how-to`: the wiki pages with that label
    let label = q.strip_prefix("label:").map(|l| l.trim().to_lowercase()).filter(|l| !l.is_empty());
    // ILIKE with the user's text taken literally
    let pattern = format!("%{}%", q.replace('\\', "\\\\").replace('%', "\\%").replace('_', "\\_"));
    let rows = sqlx::query_as::<_, HitRow>(
        "SELECT d.id, d.project_id, d.name, d.kind, d.content->'data'->>'diagram' AS diagram, m.hit,
                pm.role AS project_role, dr.role AS board_role, d.page IS NOT NULL AS page
         FROM documents d
         JOIN projects p ON p.id = d.project_id AND p.deleted_at IS NULL
         LEFT JOIN project_members pm ON pm.project_id = d.project_id AND pm.user_id = $1
         LEFT JOIN document_roles dr ON dr.document_id = d.id AND dr.user_id = $1
         CROSS JOIN LATERAL (
           SELECT t #>> '{}' AS hit FROM jsonb_path_query(d.content, 'lax $.data.nodes[*].text') t
           UNION ALL SELECT t #>> '{}' FROM jsonb_path_query(d.content, 'lax $.data.columns[*].cards[*].title') t
           UNION ALL SELECT t #>> '{}' FROM jsonb_path_query(d.content, 'lax $.data.entities[*].name') t
           UNION ALL SELECT d.content->'data'->>'markdown'
         ) m
         WHERE d.deleted_at IS NULL AND (pm.user_id IS NOT NULL OR dr.user_id IS NOT NULL)
           AND (CASE WHEN $3::text IS NULL THEN m.hit ILIKE $2 ELSE d.page->'labels' ? $3 END)
         ORDER BY d.updated_at DESC
         LIMIT 200",
    )
    .bind(&user.id)
    .bind(&pattern)
    .bind(&label)
    .fetch_all(&state.db)
    .await?;
    let mut seen = std::collections::HashSet::new();
    let hits = rows
        .into_iter()
        .filter(|r| combine(r.project_role.as_deref().and_then(Role::parse), r.board_role.as_deref().and_then(Role::parse)).can_view())
        .filter(|r| seen.insert(r.id.clone()))
        .take(HITS)
        .map(|r| SearchHit {
            snippet: if label.is_some() { format!("label: {}", label.as_deref().unwrap_or("")) } else { snippet(&r.hit, q) },
            document_id: r.id,
            project_id: r.project_id,
            name: r.name,
            kind: serde_json::from_value::<DocumentKind>(serde_json::Value::String(r.kind)).unwrap_or(DocumentKind::Flow),
            diagram: r.diagram.and_then(|t| serde_json::from_value(serde_json::Value::String(t)).ok()),
            page: r.page,
        })
        .collect();
    Ok(Json(hits))
}

#[cfg(test)]
mod tests {
    use super::snippet;

    #[test]
    fn snippet_around_the_match() {
        assert_eq!(snippet("Check stock", "stock"), "Check stock");
        let long = format!("{} needle {}", "a ".repeat(40), "b ".repeat(40));
        let s = snippet(&long, "NEEDLE");
        assert!(s.starts_with('…') && s.ends_with('…') && s.contains("needle"), "{s}");
        // Letters beyond ASCII are never cut in half
        assert!(snippet(&"é".repeat(200), "é").chars().count() <= 82);
    }

    #[test]
    fn snippet_of_markdown_reads_as_text() {
        let table = "## Kopje\n\n| | |\n| --- | :---: |\n| <br>celtekst<br> | cel2<br> |";
        assert_eq!(snippet(table, "celtekst"), "Kopje celtekst cel2");
        assert_eq!(snippet("See **the [spec](https://example.com/a_b)** now", "spec"), "See the spec now");
        assert_eq!(snippet("- [ ] buy `milk`\n> quoted", "milk"), "buy milk quoted");
        // Plain text stays as it is
        assert_eq!(snippet("a < b and c > d", "b"), "a < b and c > d");
    }
}
