//! The time report of a project: the sessions logged on the cards of its kanban
//! boards (the ones the caller may see) in a period, with the cards and boards
//! they are on, and the time logged on the project for work that is not a card
//! (research, meetings: the time_entries table). The frontend groups and adds
//! them up (src/workspace/time/).

use std::collections::{HashMap, HashSet};

use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::routing::{get, post, put};
use axum::{Json, Router};
use chrono::{DateTime, Utc};
use flow_core::models::{DocContent, FreeTime, FreeTimeInput, KanbanTimeEntry, Role, TimeBoard, TimeCard, TimeEntryRow, TimeReport};
use serde::Deserialize;

use super::projects::ms;
use super::wiki::visible_boards;
use crate::access::{combine, require_project};
use crate::auth::Caller;
use crate::error::{ApiResult, AppError};
use crate::state::AppState;
use crate::tokens;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/projects/{id}/time", get(report))
        .route("/projects/{id}/time-entries", post(create))
        .route("/time-entries/running", get(running))
        .route("/time-entries/{id}", put(update).delete(remove))
}

#[derive(Deserialize)]
struct Period {
    /// From (ms, inclusive); none: from the start
    from: Option<u64>,
    /// Until (ms, exclusive); none: until now
    to: Option<u64>,
}

const HOUR: f64 = 3_600_000.0;
/// Less than this between a card's total and its sessions is rounding, not hours typed in
const ROUNDING: f64 = 0.01;

/// Whether a session overlaps [from, to); a running one lasts until `now`.
fn overlaps(e: &KanbanTimeEntry, p: &Period, now: u64) -> bool {
    let end = e.ended_at.unwrap_or(now);
    p.to.is_none_or(|to| e.started_at < to) && p.from.is_none_or(|from| end > from)
}

async fn report(State(state): State<AppState>, caller: Caller, Path(id): Path<String>, Query(period): Query<Period>) -> ApiResult<Json<TimeReport>> {
    let now = Utc::now().timestamp_millis().max(0) as u64;
    let mut report = build(visible_boards(&state, &caller, &id).await?, &period, now);
    // Time not on a card belongs to the project: for its members (not for people who only have some boards)
    let role = require_project(&state, &caller, &id, Role::None).await?;
    if role.can_view() {
        add_free_time(&state, &caller, &id, role, &period, &mut report).await?;
    }
    report.entries.sort_by_key(|e| e.started_at);
    Ok(Json(report))
}

/// A time in ms as a timestamp
fn at(t: i64) -> ApiResult<DateTime<Utc>> {
    DateTime::from_timestamp_millis(t).ok_or_else(|| AppError::bad("That is not a time"))
}

type FreeRow = (String, Option<String>, String, DateTime<Utc>, Option<DateTime<Utc>>, String, String, Option<String>, Option<String>, Option<String>);

/// The project's time not on a card in the period, and the categories it uses.
/// A board such time is about shows only when the caller may see it.
async fn add_free_time(state: &AppState, caller: &Caller, project_id: &str, role: Role, period: &Period, report: &mut TimeReport) -> ApiResult<()> {
    let user_id = caller.user()?.id.clone();
    let from = period.from.map(|t| at(t as i64)).transpose()?;
    let to = period.to.map(|t| at(t as i64)).transpose()?;
    let rows: Vec<FreeRow> = sqlx::query_as(
        "SELECT t.id, t.user_id, t.user_name, t.started_at, t.ended_at, t.activity, t.category, d.id, d.name, dr.role
         FROM time_entries t
         LEFT JOIN documents d ON d.id = t.document_id AND d.deleted_at IS NULL
         LEFT JOIN document_roles dr ON dr.document_id = d.id AND dr.user_id = $2
         WHERE t.project_id = $1
           AND ($3::timestamptz IS NULL OR coalesce(t.ended_at, now()) > $3)
           AND ($4::timestamptz IS NULL OR t.started_at < $4)",
    )
    .bind(project_id)
    .bind(&user_id)
    .bind(from)
    .bind(to)
    .fetch_all(&state.db)
    .await?;
    let mut boards: HashSet<String> = report.boards.iter().map(|b| b.id.clone()).collect();
    for (id, user, name, started, ended, activity, category, doc, doc_name, board_role) in rows {
        let doc = doc.filter(|_| combine(Some(role), board_role.as_deref().and_then(Role::parse)).can_view());
        if let (Some(d), Some(n)) = (&doc, doc_name) {
            if boards.insert(d.clone()) {
                report.boards.push(TimeBoard { id: d.clone(), name: n });
            }
        }
        report.entries.push(TimeEntryRow {
            id,
            card_id: None,
            board_id: doc,
            user_id: user,
            user_name: Some(name),
            started_at: ms(started).max(0) as u64,
            ended_at: ended.map(|e| ms(e).max(0) as u64),
            note: String::new(),
            activity: Some(activity),
            category: Some(category),
        });
    }
    let used: Vec<(String,)> = sqlx::query_as(
        "SELECT category FROM time_entries WHERE project_id = $1 AND category <> '' GROUP BY category ORDER BY count(*) DESC, category",
    )
    .bind(project_id)
    .fetch_all(&state.db)
    .await?;
    report.categories = used.into_iter().map(|(c,)| c).collect();
    Ok(())
}

// ---------- logging time not on a card ----------

/// The columns of a FreeTimeRow, for `concat!` (sqlx takes SQL as written, not made at run time)
macro_rules! free_columns {
    () => {
        "id, project_id, user_id, user_name, started_at, ended_at, activity, category, document_id"
    };
}
type FreeTimeRow = (String, String, Option<String>, String, DateTime<Utc>, Option<DateTime<Utc>>, String, String, Option<String>);

fn free_time(r: FreeTimeRow) -> FreeTime {
    let (id, project_id, user_id, user_name, started, ended, activity, category, document_id) = r;
    FreeTime { id, project_id, user_id, user_name, started_at: ms(started), ended_at: ended.map(ms), activity, category, document_id }
}

/// Checks a session before it is saved: what it was, and when.
async fn check(state: &AppState, project_id: &str, t: &FreeTimeInput) -> ApiResult<(String, String)> {
    let activity = t.activity.trim().to_string();
    let category = t.category.trim().to_string();
    if activity.is_empty() && category.is_empty() {
        return Err(AppError::bad("Say what the time was spent on"));
    }
    if activity.chars().count() > 500 || category.chars().count() > 60 {
        return Err(AppError::bad("That is too long"));
    }
    if t.ended_at.is_some_and(|end| end <= t.started_at) {
        return Err(AppError::bad("The end comes before the start"));
    }
    if let Some(doc) = &t.document_id {
        let found: Option<(String,)> = sqlx::query_as("SELECT id FROM documents WHERE id = $1 AND project_id = $2 AND deleted_at IS NULL")
            .bind(doc)
            .bind(project_id)
            .fetch_optional(&state.db)
            .await?;
        if found.is_none() {
            return Err(AppError::bad("That board is not in this project"));
        }
    }
    Ok((activity, category))
}

/// A timer of yours that runs stops when another starts: one at a time.
async fn stop_running(state: &AppState, user_id: &str, except: Option<&str>) -> ApiResult<()> {
    sqlx::query("UPDATE time_entries SET ended_at = greatest(now(), started_at + interval '1 second') WHERE user_id = $1 AND ended_at IS NULL AND id <> coalesce($2, '')")
        .bind(user_id)
        .bind(except)
        .execute(&state.db)
        .await?;
    Ok(())
}

/// Logs time on the project (or, without an end, starts a timer), for the caller.
async fn create(State(state): State<AppState>, caller: Caller, Path(project_id): Path<String>, Json(t): Json<FreeTimeInput>) -> ApiResult<(StatusCode, Json<FreeTime>)> {
    require_project(&state, &caller, &project_id, Role::Editor).await?;
    let user = caller.user()?;
    let (activity, category) = check(&state, &project_id, &t).await?;
    if t.ended_at.is_none() {
        stop_running(&state, &user.id, None).await?;
    }
    let row: FreeTimeRow = sqlx::query_as(concat!(
        "INSERT INTO time_entries (id, project_id, user_id, user_name, started_at, ended_at, activity, category, document_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING ",
        free_columns!()
    ))
    .bind(tokens::new_id())
    .bind(&project_id)
    .bind(&user.id)
    .bind(&user.name)
    .bind(at(t.started_at)?)
    .bind(t.ended_at.map(at).transpose()?)
    .bind(activity)
    .bind(category)
    .bind(&t.document_id)
    .fetch_one(&state.db)
    .await?;
    Ok((StatusCode::CREATED, Json(free_time(row))))
}

/// A session, if the caller may change it: their own (as an editor of the project), or anyone's for its owners.
async fn editable(state: &AppState, caller: &Caller, id: &str) -> ApiResult<FreeTimeRow> {
    let row: Option<FreeTimeRow> = sqlx::query_as(concat!("SELECT ", free_columns!(), " FROM time_entries WHERE id = $1"))
        .bind(id)
        .fetch_optional(&state.db)
        .await?;
    let row = row.ok_or_else(|| AppError::not_found("That time"))?;
    let role = require_project(state, caller, &row.1, Role::Editor).await?;
    if row.2.as_deref() != Some(caller.user()?.id.as_str()) && !role.can_manage() {
        return Err(AppError::forbidden("Only who logged this time (or the project's owners) can change it"));
    }
    Ok(row)
}

/// Changes a session: when, what, which board; without an end it runs (again).
async fn update(State(state): State<AppState>, caller: Caller, Path(id): Path<String>, Json(t): Json<FreeTimeInput>) -> ApiResult<Json<FreeTime>> {
    let row = editable(&state, &caller, &id).await?;
    let (activity, category) = check(&state, &row.1, &t).await?;
    if t.ended_at.is_none() {
        if let Some(owner) = &row.2 {
            stop_running(&state, owner, Some(&id)).await?;
        }
    }
    let row: FreeTimeRow = sqlx::query_as(concat!(
        "UPDATE time_entries SET started_at = $2, ended_at = $3, activity = $4, category = $5, document_id = $6 WHERE id = $1 RETURNING ",
        free_columns!()
    ))
    .bind(&id)
    .bind(at(t.started_at)?)
    .bind(t.ended_at.map(at).transpose()?)
    .bind(activity)
    .bind(category)
    .bind(&t.document_id)
    .fetch_one(&state.db)
    .await?;
    Ok(Json(free_time(row)))
}

async fn remove(State(state): State<AppState>, caller: Caller, Path(id): Path<String>) -> ApiResult<StatusCode> {
    editable(&state, &caller, &id).await?;
    sqlx::query("DELETE FROM time_entries WHERE id = $1").bind(&id).execute(&state.db).await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Your running timer for time not on a card, if any (in a project you are still in):
/// so another device or a reload shows it.
async fn running(State(state): State<AppState>, caller: Caller) -> ApiResult<Json<Option<FreeTime>>> {
    let user = caller.user()?;
    let row: Option<FreeTimeRow> = sqlx::query_as(concat!(
        "SELECT ",
        free_columns!(),
        " FROM time_entries t WHERE user_id = $1 AND ended_at IS NULL
           AND EXISTS (SELECT 1 FROM project_members pm JOIN projects p ON p.id = pm.project_id AND p.deleted_at IS NULL
                       WHERE pm.project_id = t.project_id AND pm.user_id = $1 AND pm.role <> 'none')
         ORDER BY started_at DESC LIMIT 1"
    ))
    .bind(&user.id)
    .fetch_optional(&state.db)
    .await?;
    Ok(Json(row.map(free_time)))
}

/// The report from the boards' content (apart from the request, to test it on its own).
fn build(boards: Vec<(String, String, sqlx::types::Json<DocContent>)>, period: &Period, now: u64) -> TimeReport {
    let mut report = TimeReport { boards: Vec::new(), cards: Vec::new(), entries: Vec::new(), categories: Vec::new() };
    for (board_id, name, content) in boards {
        let DocContent::Kanban(k) = content.0 else { continue };
        report.boards.push(TimeBoard { id: board_id.clone(), name });
        let labels: HashMap<&str, &str> = k.labels.iter().map(|l| (l.id.as_str(), l.name.as_str())).collect();
        let sprints: HashMap<&str, &str> = k.sprints.iter().map(|s| (s.id.as_str(), s.name.as_str())).collect();
        for column in &k.columns {
            for card in &column.cards {
                // Sessions that ended count in the card's total; a running one does not yet
                let logged: f64 = card.time_entries.iter().filter_map(|e| e.ended_at.map(|end| end.saturating_sub(e.started_at) as f64 / HOUR)).sum();
                let spent = card.spent_hours.unwrap_or(0.0);
                let undated = if spent - logged >= ROUNDING { spent - logged } else { 0.0 };
                let in_period: Vec<&KanbanTimeEntry> = card.time_entries.iter().filter(|e| overlaps(e, period, now)).collect();
                if in_period.is_empty() && undated == 0.0 {
                    continue;
                }
                report.cards.push(TimeCard {
                    id: card.id.clone(),
                    board_id: board_id.clone(),
                    ticket: k.key.as_ref().zip(card.number).map(|(key, n)| format!("{key}-{n}")),
                    title: card.title.clone(),
                    column: column.title.clone(),
                    done: column.done,
                    labels: card.label_ids.iter().filter_map(|l| labels.get(l.as_str()).map(|n| n.to_string())).collect(),
                    sprint: card.sprint_id.as_deref().and_then(|s| sprints.get(s)).map(|n| n.to_string()),
                    expected_hours: card.expected_hours,
                    spent_hours: spent,
                    undated_hours: (undated * 1000.0).round() / 1000.0,
                });
                report.entries.extend(in_period.into_iter().map(|e| TimeEntryRow {
                    id: e.id.clone(),
                    card_id: Some(card.id.clone()),
                    board_id: Some(board_id.clone()),
                    user_id: e.user_id.clone(),
                    user_name: e.user_name.clone(),
                    started_at: e.started_at,
                    ended_at: e.ended_at,
                    note: e.note.clone(),
                    activity: None,
                    category: None,
                }));
            }
        }
    }
    report.entries.sort_by_key(|e| e.started_at);
    report
}

#[cfg(test)]
mod tests {
    use super::*;
    use flow_core::models::KanbanDoc;

    const H: u64 = 3_600_000;

    fn board(json: &str) -> (String, String, sqlx::types::Json<DocContent>) {
        let k: KanbanDoc = serde_json::from_str(json).unwrap();
        ("b1".into(), "Board".into(), sqlx::types::Json(DocContent::Kanban(k)))
    }

    const BOARD: &str = r#"{ "key": "SB",
      "labels": [ { "id": "l1", "name": "Bug", "color": "pink" } ],
      "sprints": [ { "id": "s1", "name": "Sprint 1", "state": "active" } ],
      "columns": [ { "id": "c1", "title": "Doing", "cards": [
        { "id": "a", "number": 3, "title": "Logged", "description": "", "labelIds": ["l1"], "sprintId": "s1", "expectedHours": 4, "spentHours": 3,
          "timeEntries": [
            { "id": "e1", "startedAt": 3600000, "endedAt": 7200000, "userId": "u1", "userName": "Ann" },
            { "id": "e2", "startedAt": 36000000, "endedAt": 43200000, "userId": "u2", "userName": "Bo" } ] },
        { "id": "b", "title": "Typed in", "description": "", "spentHours": 2 },
        { "id": "c", "title": "Running", "description": "", "timeEntries": [ { "id": "e3", "startedAt": 72000000, "userId": "u1" } ] },
        { "id": "d", "title": "Nothing", "description": "" } ] } ] }"#;

    #[test]
    fn sessions_cards_and_undated_hours() {
        let all = build(vec![board(BOARD)], &Period { from: None, to: None }, 100 * H);
        assert_eq!(all.entries.iter().map(|e| e.id.as_str()).collect::<Vec<_>>(), ["e1", "e2", "e3"]);
        let a = all.cards.iter().find(|c| c.id == "a").unwrap();
        assert_eq!((a.ticket.as_deref(), a.labels.as_slice(), a.sprint.as_deref()), (Some("SB-3"), &["Bug".to_string()][..], Some("Sprint 1")));
        assert_eq!(a.undated_hours, 0.0, "3h total, 3h in sessions");
        assert_eq!(all.cards.iter().find(|c| c.id == "b").unwrap().undated_hours, 2.0);
        assert!(!all.cards.iter().any(|c| c.id == "d"), "no time, not in the report");
    }

    #[test]
    fn a_period_keeps_what_overlaps_it() {
        // 9:00–11:00: e2 (10:00–12:00) overlaps, e1 (1:00–2:00) not; the running e3 started at 20:00
        let r = build(vec![board(BOARD)], &Period { from: Some(9 * H), to: Some(11 * H) }, 100 * H);
        assert_eq!(r.entries.iter().map(|e| e.id.as_str()).collect::<Vec<_>>(), ["e2"]);
        // A running session reaches until now
        let r = build(vec![board(BOARD)], &Period { from: Some(50 * H), to: None }, 100 * H);
        assert_eq!(r.entries.iter().map(|e| e.id.as_str()).collect::<Vec<_>>(), ["e3"]);
        // The card with undated hours is always there (no period has them)
        assert!(r.cards.iter().any(|c| c.id == "b"));
    }
}
