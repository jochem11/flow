//! The wiki of a project (switched on per project): pages are text documents
//! with page data (`documents.page`, see flow-core models/wiki.rs) in a page tree
//! of their own. Reading and saving a page is reading and saving a document
//! (routes/documents.rs); this is about the wiki itself and a page's place in it.

use axum::extract::{Path, Query, State};
use axum::http::{header, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, put};
use axum::{Json, Router};
use flow_core::models::{makes_loop, ActivityKind, Backlink, DocContent, PageMeta, PageStatus, Project, Role, TextDoc, TicketRef, Wiki};
use serde::{Deserialize, Serialize};
use sqlx::types::Json as Db;
use std::collections::HashMap;

use super::projects::load;
use crate::access::{combine, require_document, require_project};
use crate::auth::Caller;
use crate::error::{ApiResult, AppError};
use crate::state::AppState;
use crate::tokens;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/projects/{id}/wiki", put(set_wiki))
        .route("/documents/{id}/page", put(set_page))
        .route("/documents/{id}/backlinks", get(backlinks))
        .route("/documents/{id}/drawing", get(drawing))
        .route("/projects/{id}/ticket-keys", get(ticket_keys))
        .route("/projects/{id}/tickets", get(tickets))
}

const HOME: &str = "# Home\n\nThis is the wiki of this project: pages with what the team knows, next to the boards.\n\n- Add pages (and pages under pages) in the sidebar, under **Pages**.\n- Type `[[` to link a board or another page, and use **Embed board** to show one here.\n- A ticket id such as `SB-12` links to its kanban card.\n";

/// The project's pages: id → parent
async fn parents(state: &AppState, project_id: &str) -> ApiResult<HashMap<String, Option<String>>> {
    let rows: Vec<(String, Option<Db<PageMeta>>)> =
        sqlx::query_as("SELECT id, page FROM documents WHERE project_id = $1 AND page IS NOT NULL AND deleted_at IS NULL").bind(project_id).fetch_all(&state.db).await?;
    Ok(rows.into_iter().map(|(id, p)| (id, p.and_then(|p| p.0.parent_id))).collect())
}

async fn wiki_of(state: &AppState, project_id: &str) -> ApiResult<Option<Wiki>> {
    let (w,): (Option<Db<Wiki>>,) = sqlx::query_as("SELECT wiki FROM projects WHERE id = $1").bind(project_id).fetch_one(&state.db).await?;
    Ok(w.map(|w| w.0))
}

/// The page data of a new page, checked: the wiki is on, its parent is a page of
/// the project, and it is not a second home page.
pub async fn checked_new_page(state: &AppState, project_id: &str, mut page: PageMeta) -> ApiResult<PageMeta> {
    if !wiki_of(state, project_id).await?.is_some_and(|w| w.enabled) {
        return Err(AppError::bad("This project's wiki is off"));
    }
    if let Some(parent) = &page.parent_id {
        if !parents(state, project_id).await?.contains_key(parent) {
            return Err(AppError::bad("The page to put it under is not in this wiki"));
        }
    }
    page.home = false;
    page.labels = clean_labels(page.labels);
    Ok(page)
}

/// Where a new page goes among its siblings: last
pub async fn next_page_order(state: &AppState, project_id: &str, parent: Option<&str>) -> ApiResult<f64> {
    let (max,): (Option<f64>,) = sqlx::query_as(
        "SELECT max(sort_order) FROM documents WHERE project_id = $1 AND page IS NOT NULL AND deleted_at IS NULL AND page->>'parentId' IS NOT DISTINCT FROM $2",
    )
    .bind(project_id)
    .bind(parent)
    .fetch_one(&state.db)
    .await?;
    Ok(max.map_or(1.0, |m| m.floor() + 1.0))
}

/// Labels as kept: trimmed, lower case, each once, at most 20 of 40 characters
fn clean_labels(labels: Vec<String>) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for l in labels {
        let l: String = l.trim().to_lowercase().chars().take(40).collect();
        if !l.is_empty() && !out.contains(&l) && out.len() < 20 {
            out.push(l);
        }
    }
    out
}

#[derive(Deserialize)]
struct SetWiki {
    enabled: bool,
}

/// Switches the wiki on (the first time with a home page) or off (the pages stay).
async fn set_wiki(State(state): State<AppState>, caller: Caller, Path(id): Path<String>, Json(w): Json<SetWiki>) -> ApiResult<Json<Project>> {
    require_project(&state, &caller, &id, Role::Editor).await?;
    let wiki = Wiki { enabled: w.enabled, ..wiki_of(&state, &id).await?.unwrap_or_default() };
    sqlx::query("UPDATE projects SET wiki = $2, updated_at = now() WHERE id = $1").bind(&id).bind(Db(&wiki)).execute(&state.db).await?;
    let has_home: Option<(String,)> =
        sqlx::query_as("SELECT id FROM documents WHERE project_id = $1 AND deleted_at IS NULL AND (page->>'home')::boolean").bind(&id).fetch_optional(&state.db).await?;
    if w.enabled && has_home.is_none() {
        let doc_id = tokens::new_id();
        let page = PageMeta { status: PageStatus::Published, home: true, ..Default::default() };
        let content = DocContent::Text(TextDoc { markdown: HOME.into(), html: None });
        sqlx::query("INSERT INTO documents (id, project_id, folder_id, sort_order, name, kind, content, page) VALUES ($1, $2, NULL, 0, 'Home', 'text', $3, $4)")
            .bind(&doc_id)
            .bind(&id)
            .bind(Db(&content))
            .bind(Db(&page))
            .execute(&state.db)
            .await?;
        super::activity::record(&state, &id, &caller, ActivityKind::Created, Some((&doc_id, "Home")), None).await;
    }
    crate::events::project_changed(&state, &id).await;
    Ok(Json(load(&state, &caller.user()?.id, &id).await?))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SetPage {
    /// The page data (none: the document leaves the wiki and is a document again)
    page: Option<PageMeta>,
    /// Its place among the pages under the same parent (kept when missing)
    #[serde(default)]
    order: Option<f64>,
}

/// A page's place in the tree, status, labels and owner; or a document into (or out of) the wiki.
async fn set_page(State(state): State<AppState>, caller: Caller, Path(id): Path<String>, Json(s): Json<SetPage>) -> ApiResult<StatusCode> {
    let (project_id, _) = require_document(&state, &caller, &id, Role::Editor).await?;
    let (kind, old, name): (String, Option<Db<PageMeta>>, String) = sqlx::query_as("SELECT kind, page, name FROM documents WHERE id = $1").bind(&id).fetch_one(&state.db).await?;
    if kind != "text" {
        return Err(AppError::bad("Only a document can be a wiki page"));
    }
    let old = old.map(|p| p.0);
    let page = match s.page {
        None => {
            if old.as_ref().is_some_and(|p| p.home) {
                return Err(AppError::bad("The home page stays in the wiki"));
            }
            None
        }
        Some(mut p) => {
            if old.is_none() && !wiki_of(&state, &project_id).await?.is_some_and(|w| w.enabled) {
                return Err(AppError::bad("This project's wiki is off"));
            }
            let tree = parents(&state, &project_id).await?;
            if let Some(parent) = &p.parent_id {
                if !tree.contains_key(parent) {
                    return Err(AppError::bad("The page to put it under is not in this wiki"));
                }
            }
            if makes_loop(&id, p.parent_id.as_deref(), |x| tree.get(x).and_then(|p| p.as_deref())) {
                return Err(AppError::bad("A page cannot go under itself or under one of its own pages"));
            }
            // Which page is home is not changed from here
            p.home = old.as_ref().is_some_and(|o| o.home);
            p.labels = clean_labels(p.labels);
            Some(p)
        }
    };
    // Under another parent and no place given: last there
    let moved = page.as_ref().map(|p| p.parent_id.clone()) != old.as_ref().map(|p| p.parent_id.clone());
    let order = match (s.order, &page) {
        (Some(o), _) => Some(o),
        (None, Some(p)) if moved => Some(next_page_order(&state, &project_id, p.parent_id.as_deref()).await?),
        _ => None,
    };
    sqlx::query("UPDATE documents SET page = $2, sort_order = coalesce($3, sort_order), folder_id = CASE WHEN $2 IS NULL THEN folder_id ELSE NULL END WHERE id = $1")
        .bind(&id)
        .bind(page.as_ref().map(Db))
        .bind(order)
        .execute(&state.db)
        .await?;
    // A page that leaves the wiki takes its pages along to the top of the tree (they stay pages)
    if page.is_none() && old.is_some() {
        sqlx::query("UPDATE documents SET page = page - 'parentId' WHERE project_id = $1 AND page->>'parentId' = $2").bind(&project_id).bind(&id).execute(&state.db).await?;
    }
    if page.as_ref().map(|p| p.status) != old.as_ref().map(|p| p.status) && page.is_some() {
        super::activity::record(&state, &project_id, &caller, ActivityKind::Edited, Some((&id, &name)), None).await;
    }
    crate::events::project_changed(&state, &project_id).await;
    Ok(StatusCode::NO_CONTENT)
}

/// The pages that link to a board or page (`<a data-doc="id">`, see wiki/editor/docLink.tsx),
/// and the kanban boards with a card linked to it; only those the caller may see.
async fn backlinks(State(state): State<AppState>, caller: Caller, Path(id): Path<String>) -> ApiResult<Json<Vec<Backlink>>> {
    let (project_id, _) = require_document(&state, &caller, &id, Role::Viewer).await?;
    let rows: Vec<(String, String, String, bool, Option<String>, Option<String>)> = sqlx::query_as(
        "SELECT d.id, d.name, d.kind, d.page IS NOT NULL, pm.role, dr.role
         FROM documents d
         LEFT JOIN project_members pm ON pm.project_id = d.project_id AND pm.user_id = $3
         LEFT JOIN document_roles dr ON dr.document_id = d.id AND dr.user_id = $3
         WHERE d.project_id = $1 AND d.id <> $2 AND d.deleted_at IS NULL AND (
           (d.kind = 'text' AND strpos(d.content->'data'->>'html', 'data-doc=\"' || $2 || '\"') > 0)
           OR (d.kind = 'kanban' AND jsonb_path_exists(d.content, '$.data.columns[*].cards[*].links[*] ? (@.docId == $id)', jsonb_build_object('id', $2::text)))
         )
         ORDER BY d.page IS NULL, d.name",
    )
    .bind(&project_id)
    .bind(&id)
    .bind(caller.user.as_ref().map(|u| u.id.as_str()))
    .fetch_all(&state.db)
    .await?;
    Ok(Json(
        rows.into_iter()
            .filter(|(.., p, b)| combine(p.as_deref().and_then(Role::parse), b.as_deref().and_then(Role::parse)).can_view())
            .map(|(document_id, name, kind, page, ..)| Backlink { document_id, name, kind: super::documents::parse_kind(&kind), page })
            .collect(),
    ))
}

/// A board as a picture (SVG), to embed in a page: a flowchart drawn with the
/// project's look, a chart as it keeps its drawing. Other kinds are shown by the
/// page itself, from their content.
pub async fn drawing_of(state: &AppState, id: &str) -> ApiResult<String> {
    let doc = super::documents::load_document(state, id).await?;
    match &doc.content {
        DocContent::Flow(flow) => {
            let (brand,): (Option<Db<flow_core::models::Brand>>,) = sqlx::query_as("SELECT brand FROM projects WHERE id = $1").bind(&doc.project_id).fetch_one(&state.db).await?;
            Ok(flow_core::flow_svg::to_svg_with(flow, brand.as_ref().map(|b| &b.0)))
        }
        DocContent::Chart(chart) => chart.svg.clone().ok_or_else(|| AppError::not_found("This chart's drawing (open it once)")),
        _ => Err(AppError::bad("Only flowcharts and charts have a drawing")),
    }
}

async fn drawing(State(state): State<AppState>, caller: Caller, Path(id): Path<String>) -> ApiResult<Response> {
    require_document(&state, &caller, &id, Role::Viewer).await?;
    svg_response(drawing_of(&state, &id).await?)
}

pub fn svg_response(svg: String) -> ApiResult<Response> {
    let mut res = svg.into_response();
    res.headers_mut().insert(header::CONTENT_TYPE, HeaderValue::from_static("image/svg+xml"));
    // Drawn as an image (no scripts), and never as a page of this site
    res.headers_mut().insert(header::CONTENT_SECURITY_POLICY, HeaderValue::from_static("default-src 'none'; style-src 'unsafe-inline'; img-src data:"));
    Ok(res)
}

/// The kanban boards of a project the caller may see, with their content
async fn visible_boards(state: &AppState, caller: &Caller, project_id: &str) -> ApiResult<Vec<(String, String, Db<DocContent>)>> {
    require_project(state, caller, project_id, Role::None).await?;
    let rows: Vec<(String, String, Db<DocContent>, Option<String>, Option<String>)> = sqlx::query_as(
        "SELECT d.id, d.name, d.content, pm.role, dr.role
         FROM documents d
         LEFT JOIN project_members pm ON pm.project_id = d.project_id AND pm.user_id = $2
         LEFT JOIN document_roles dr ON dr.document_id = d.id AND dr.user_id = $2
         WHERE d.project_id = $1 AND d.kind = 'kanban' AND d.deleted_at IS NULL",
    )
    .bind(project_id)
    .bind(caller.user.as_ref().map(|u| u.id.as_str()))
    .fetch_all(&state.db)
    .await?;
    Ok(rows
        .into_iter()
        .filter(|(.., p, b)| combine(p.as_deref().and_then(Role::parse), b.as_deref().and_then(Role::parse)).can_view())
        .map(|(id, name, content, ..)| (id, name, content))
        .collect())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct TicketKey {
    key: String,
    board_id: String,
    board_name: String,
}

/// The ticket keys of the project's kanban boards (`SB` in `SB-12`), to know a ticket id when one is typed
async fn ticket_keys(State(state): State<AppState>, caller: Caller, Path(id): Path<String>) -> ApiResult<Json<Vec<TicketKey>>> {
    Ok(Json(
        visible_boards(&state, &caller, &id)
            .await?
            .into_iter()
            .filter_map(|(board_id, board_name, c)| match c.0 {
                DocContent::Kanban(k) => k.key.map(|key| TicketKey { key, board_id, board_name }),
                _ => None,
            })
            .collect(),
    ))
}

#[derive(Deserialize)]
struct TicketQuery {
    /// Ticket ids, comma separated: `SB-12,SB-3`
    keys: String,
}

/// `SB-12` → ("SB", 12)
fn parse_ticket(s: &str) -> Option<(String, u32)> {
    let (key, n) = s.trim().rsplit_once('-')?;
    let ok = key.len() >= 2 && key.len() <= 6 && key.chars().next()?.is_ascii_uppercase() && key.chars().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit());
    ok.then_some(())?;
    Some((key.to_string(), n.parse().ok()?))
}

/// Kanban cards by their ticket ids: title, column, done (only boards the caller may see; unknown ids are left out)
async fn tickets(State(state): State<AppState>, caller: Caller, Path(id): Path<String>, Query(q): Query<TicketQuery>) -> ApiResult<Json<Vec<TicketRef>>> {
    let wanted: Vec<(String, u32)> = q.keys.split(',').filter_map(parse_ticket).take(100).collect();
    if wanted.is_empty() {
        return Ok(Json(vec![]));
    }
    let mut out = Vec::new();
    for (board_id, _, content) in visible_boards(&state, &caller, &id).await? {
        let DocContent::Kanban(board) = content.0 else { continue };
        let Some(key) = board.key.clone() else { continue };
        for col in &board.columns {
            for card in &col.cards {
                let Some(n) = card.number else { continue };
                if wanted.iter().any(|(k, w)| *k == key && *w == n) {
                    out.push(TicketRef { key: format!("{key}-{n}"), board_id: board_id.clone(), card_id: card.id.clone(), title: card.title.clone(), status: col.title.clone(), done: col.done });
                }
            }
        }
    }
    Ok(Json(out))
}

#[cfg(test)]
mod tests {
    use super::{clean_labels, parse_ticket};

    #[test]
    fn labels_are_kept_clean() {
        let l = clean_labels(vec![" How-To ".into(), "how-to".into(), "".into(), "API".into()]);
        assert_eq!(l, vec!["how-to", "api"]);
    }

    #[test]
    fn reads_ticket_ids() {
        assert_eq!(parse_ticket("SB-12"), Some(("SB".into(), 12)));
        assert_eq!(parse_ticket(" WEB2-3 "), Some(("WEB2".into(), 3)));
        for bad in ["sb-12", "S-1", "SB-", "SB-x", "TOOLONGKEY-1", "-12", "SB12"] {
            assert_eq!(parse_ticket(bad), None, "{bad}");
        }
    }
}
