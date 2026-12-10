//! Burn-up and burn-down of a kanban board: how much work it had (and each of its
//! sprints), and how much of it was done, over time. A row in `kanban_burn` each
//! time that changes, kept when the board is saved. A board without rows yet gets
//! them first from its saved versions, so a sprint under way shows its past.
//! The app makes days of them and draws the charts (src/boards/report/burn.ts).

use std::collections::HashMap;

use axum::extract::{Path, State};
use axum::routing::get;
use axum::{Json, Router};
use chrono::{DateTime, Utc};
use flow_core::models::{burn_sprints, burn_totals, BurnData, BurnEvent, BurnTotals, DocContent, KanbanDoc, Role};
use sqlx::types::Json as Db;

use super::documents::load_document;
use super::projects::ms;
use crate::access::require_document;
use crate::auth::Caller;
use crate::error::{ApiResult, AppError};
use crate::state::AppState;

pub fn routes() -> Router<AppState> {
    Router::new().route("/documents/{id}/burn", get(read))
}

/// All of the work, and the part that is done
type Work = (BurnTotals, BurnTotals);

#[derive(sqlx::FromRow)]
struct Row {
    sprint_id: String,
    at: DateTime<Utc>,
    cards_total: i32,
    cards_done: i32,
    points_total: f64,
    points_done: f64,
    hours_total: f64,
    hours_done: f64,
}

impl Row {
    fn totals(&self) -> Work {
        (
            BurnTotals { cards: self.cards_total.max(0) as u32, points: self.points_total, hours: self.hours_total },
            BurnTotals { cards: self.cards_done.max(0) as u32, points: self.points_done, hours: self.hours_done },
        )
    }
}

macro_rules! burn_columns {
    () => {
        "sprint_id, at, cards_total, cards_done, points_total, points_done, hours_total, hours_done"
    };
}

/// The board's sprints and every change of its work, oldest first
async fn read(State(state): State<AppState>, caller: Caller, Path(id): Path<String>) -> ApiResult<Json<BurnData>> {
    require_document(&state, &caller, &id, Role::Viewer).await?;
    let doc = match load_document(&state, &id).await?.content {
        DocContent::Kanban(k) => k,
        _ => return Err(AppError::bad("Only a kanban board has a burn chart")),
    };
    // Up to date, also when it was never saved since rows were kept (a new board, or an older one)
    keep(&state, &id, &doc).await?;
    let rows: Vec<Row> = sqlx::query_as(concat!("SELECT ", burn_columns!(), " FROM kanban_burn WHERE document_id = $1 ORDER BY at, sprint_id"))
        .bind(&id)
        .fetch_all(&state.db)
        .await?;
    let events = rows
        .iter()
        .map(|r| {
            let (total, done) = r.totals();
            BurnEvent { sprint_id: (!r.sprint_id.is_empty()).then(|| r.sprint_id.clone()), at: ms(r.at).max(0) as u64, total, done }
        })
        .collect();
    Ok(Json(BurnData { sprints: burn_sprints(&doc), events }))
}

/// After a kanban board was saved: a row for each sprint whose work changed.
/// Never fails the save: a problem is only logged.
pub async fn record(state: &AppState, document_id: &str, doc: &KanbanDoc) {
    if let Err(e) = keep(state, document_id, doc).await {
        tracing::warn!("burn not recorded for {document_id}: {e:?}");
    }
}

async fn keep(state: &AppState, document_id: &str, doc: &KanbanDoc) -> ApiResult<()> {
    let latest: Vec<Row> = sqlx::query_as(concat!(
        "SELECT DISTINCT ON (sprint_id) ",
        burn_columns!(),
        " FROM kanban_burn WHERE document_id = $1 ORDER BY sprint_id, at DESC"
    ))
    .bind(document_id)
    .fetch_all(&state.db)
    .await?;
    let mut last: HashMap<String, Work> = latest.iter().map(|r| (r.sprint_id.clone(), r.totals())).collect();
    if latest.is_empty() {
        last = from_versions(state, document_id).await?;
    }
    insert_changes(state, document_id, doc, None, &mut last).await
}

/// The first time: the board's past from its saved versions (as far back as they go)
async fn from_versions(state: &AppState, document_id: &str) -> ApiResult<HashMap<String, Work>> {
    let versions: Vec<(Db<serde_json::Value>, DateTime<Utc>)> =
        sqlx::query_as("SELECT content, created_at FROM document_versions WHERE document_id = $1 ORDER BY created_at")
            .bind(document_id)
            .fetch_all(&state.db)
            .await?;
    let mut last = HashMap::new();
    for (content, at) in versions {
        // A version this server cannot read (from an older or newer app) is skipped
        let Ok(DocContent::Kanban(doc)) = serde_json::from_value::<DocContent>(content.0) else { continue };
        insert_changes(state, document_id, &doc, Some(at), &mut last).await?;
    }
    Ok(last)
}

/// A row for each sprint whose work is not as it was last; `at` none: now
async fn insert_changes(state: &AppState, document_id: &str, doc: &KanbanDoc, at: Option<DateTime<Utc>>, last: &mut HashMap<String, Work>) -> ApiResult<()> {
    for (sprint, total, done) in burn_totals(doc) {
        if last.get(&sprint) == Some(&(total, done)) {
            continue;
        }
        // Two saves at once may both see a change: the second is the same row
        sqlx::query(
            "INSERT INTO kanban_burn (document_id, sprint_id, at, cards_total, cards_done, points_total, points_done, hours_total, hours_done)
             VALUES ($1, $2, coalesce($3, now()), $4, $5, $6, $7, $8, $9) ON CONFLICT DO NOTHING",
        )
        .bind(document_id)
        .bind(&sprint)
        .bind(at)
        .bind(total.cards as i32)
        .bind(done.cards as i32)
        .bind(total.points)
        .bind(done.points)
        .bind(total.hours)
        .bind(done.hours)
        .execute(&state.db)
        .await?;
        last.insert(sprint, (total, done));
    }
    Ok(())
}
