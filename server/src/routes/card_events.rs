//! What happened to the cards of a kanban board (`card_events`): kept each time it
//! is saved, by comparing it with what it was (flow_core::models::card_changes). A
//! board without any yet gets them first from its saved versions, so its past
//! shows. The app makes the Daily Scrum, flow and cycle times of them.

use axum::extract::{Path, Query, State};
use axum::routing::get;
use axum::{Json, Router};
use chrono::{DateTime, Utc};
use flow_core::models::{card_changes, CardChange, CardEvent, CardEventKind, DocContent, KanbanDoc, Role};
use serde::Deserialize;
use sqlx::types::Json as Db;

use super::documents::load_document;
use super::projects::ms;
use crate::access::require_document;
use crate::auth::Caller;
use crate::error::{ApiResult, AppError};
use crate::state::AppState;

pub fn routes() -> Router<AppState> {
    Router::new().route("/documents/{id}/card-events", get(read))
}

#[derive(Deserialize)]
struct Since {
    /// From (ms); none: all of them
    from: Option<u64>,
}

const KINDS: [(CardEventKind, &str); 6] = [
    (CardEventKind::Added, "added"),
    (CardEventKind::Moved, "moved"),
    (CardEventKind::Sprint, "sprint"),
    (CardEventKind::Done, "done"),
    (CardEventKind::Reopened, "reopened"),
    (CardEventKind::Removed, "removed"),
];
fn kind_str(k: CardEventKind) -> &'static str {
    KINDS.iter().find(|(x, _)| *x == k).map(|(_, s)| *s).unwrap_or("moved")
}
fn kind_of(s: &str) -> Option<CardEventKind> {
    KINDS.iter().find(|(_, x)| *x == s).map(|(k, _)| *k)
}

/// The changes of the cards of a board, oldest first
async fn read(State(state): State<AppState>, caller: Caller, Path(id): Path<String>, Query(q): Query<Since>) -> ApiResult<Json<Vec<CardEvent>>> {
    require_document(&state, &caller, &id, Role::Viewer).await?;
    let DocContent::Kanban(doc) = load_document(&state, &id).await?.content else {
        return Err(AppError::bad("Only a kanban board has cards"));
    };
    // A board not saved since changes were kept: its past from its versions first
    if !has_any(&state, &id).await? {
        let last = from_versions(&state, &id).await?;
        insert(&state, &id, None, &card_changes(last.as_ref(), &doc), None).await?;
    }
    let from = q.from.map(|t| DateTime::<Utc>::from_timestamp_millis(t as i64)).flatten();
    let rows: Vec<(String, String, Option<String>, Option<String>, DateTime<Utc>, Option<String>)> = sqlx::query_as(
        "SELECT card_id, kind, from_value, to_value, at, user_id FROM card_events
         WHERE document_id = $1 AND ($2::timestamptz IS NULL OR at >= $2) ORDER BY at, id",
    )
    .bind(&id)
    .bind(from)
    .fetch_all(&state.db)
    .await?;
    Ok(Json(
        rows.into_iter()
            .filter_map(|(card_id, kind, from, to, at, user_id)| Some(CardEvent { card_id, kind: kind_of(&kind)?, from, to, at: ms(at).max(0) as u64, user_id }))
            .collect(),
    ))
}

/// After a kanban board was saved: a row for each change to a card since `old`
/// (what it was before this save). Never fails the save: a problem is only logged.
pub async fn record(state: &AppState, document_id: &str, user_id: Option<&str>, old: Option<&KanbanDoc>, new: &KanbanDoc) {
    let result = async {
        let before = if has_any(state, document_id).await? { old.cloned() } else { from_versions(state, document_id).await? };
        insert(state, document_id, user_id, &card_changes(before.as_ref(), new), None).await
    }
    .await;
    if let Err(e) = result {
        tracing::warn!("card events not recorded for {document_id}: {e:?}");
    }
}

async fn has_any(state: &AppState, document_id: &str) -> ApiResult<bool> {
    let row: Option<(i64,)> = sqlx::query_as("SELECT id FROM card_events WHERE document_id = $1 LIMIT 1").bind(document_id).fetch_optional(&state.db).await?;
    Ok(row.is_some())
}

/// The first time: the cards' past from the board's saved versions; the last of them back
async fn from_versions(state: &AppState, document_id: &str) -> ApiResult<Option<KanbanDoc>> {
    let versions: Vec<(Db<serde_json::Value>, DateTime<Utc>)> =
        sqlx::query_as("SELECT content, created_at FROM document_versions WHERE document_id = $1 ORDER BY created_at")
            .bind(document_id)
            .fetch_all(&state.db)
            .await?;
    let mut last: Option<KanbanDoc> = None;
    for (content, at) in versions {
        // A version this server cannot read (from an older or newer app) is skipped
        let Ok(DocContent::Kanban(doc)) = serde_json::from_value::<DocContent>(content.0) else { continue };
        insert(state, document_id, None, &card_changes(last.as_ref(), &doc), Some(at)).await?;
        last = Some(doc);
    }
    Ok(last)
}

/// The changes as rows, all at one moment; `at` none: now
async fn insert(state: &AppState, document_id: &str, user_id: Option<&str>, changes: &[CardChange], at: Option<DateTime<Utc>>) -> ApiResult<()> {
    let at = at.unwrap_or_else(Utc::now);
    for c in changes {
        sqlx::query(
            "INSERT INTO card_events (document_id, card_id, at, kind, from_value, to_value, user_id)
             VALUES ($1, $2, $3, $4, $5, $6, (SELECT id FROM users WHERE id = $7))",
        )
        .bind(document_id)
        .bind(&c.card_id)
        .bind(at)
        .bind(kind_str(c.kind))
        .bind(&c.from)
        .bind(&c.to)
        .bind(user_id)
        .execute(&state.db)
        .await?;
    }
    Ok(())
}
