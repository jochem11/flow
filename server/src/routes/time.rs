//! The time report of a project: the sessions logged on the cards of its kanban
//! boards (the ones the caller may see) in a period, with the cards and boards
//! they are on. The frontend groups and adds them up (src/workspace/time/).

use std::collections::HashMap;

use axum::extract::{Path, Query, State};
use axum::routing::get;
use axum::{Json, Router};
use flow_core::models::{DocContent, KanbanTimeEntry, TimeBoard, TimeCard, TimeEntryRow, TimeReport};
use serde::Deserialize;

use super::wiki::visible_boards;
use crate::auth::Caller;
use crate::error::ApiResult;
use crate::state::AppState;

pub fn routes() -> Router<AppState> {
    Router::new().route("/projects/{id}/time", get(report))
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
    let now = chrono::Utc::now().timestamp_millis().max(0) as u64;
    Ok(Json(build(visible_boards(&state, &caller, &id).await?, &period, now)))
}

/// The report from the boards' content (apart from the request, to test it on its own).
fn build(boards: Vec<(String, String, sqlx::types::Json<DocContent>)>, period: &Period, now: u64) -> TimeReport {
    let mut report = TimeReport { boards: Vec::new(), cards: Vec::new(), entries: Vec::new() };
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
                    card_id: card.id.clone(),
                    board_id: board_id.clone(),
                    user_id: e.user_id.clone(),
                    user_name: e.user_name.clone(),
                    started_at: e.started_at,
                    ended_at: e.ended_at,
                    note: e.note.clone(),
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
