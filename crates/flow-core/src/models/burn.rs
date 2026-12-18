//! Burn-up and burn-down: how much work a kanban board, and each of its sprints,
//! had and how much of it was done, over time. The server keeps a row each time
//! that changes (`kanban_burn`); the app draws the charts (src/boards/report/).

use serde::{Deserialize, Serialize};
use specta::Type;

use super::{KanbanDoc, SprintState};

/// Work counted three ways: cards, story points and estimated hours.
#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BurnTotals {
    pub cards: u32,
    pub points: f64,
    pub hours: f64,
}

/// From `at` on, a sprint (none: the whole board) had `total` work, `done` of it done.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BurnEvent {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub sprint_id: Option<String>,
    /// Milliseconds since 1970
    #[specta(type = f64)]
    pub at: u64,
    pub total: BurnTotals,
    pub done: BurnTotals,
}

/// A sprint as a burn chart needs it.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BurnSprint {
    pub id: String,
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub start_date: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub end_date: Option<String>,
    pub state: SprintState,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub completed_on: Option<String>,
}

/// A board's sprints, and how its work changed (oldest first).
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BurnData {
    pub sprints: Vec<BurnSprint>,
    pub events: Vec<BurnEvent>,
}

/// Sums as stored: three decimals, so adding up never makes a change that is none
fn round(v: f64) -> f64 {
    (v * 1000.0).round() / 1000.0
}

/// The work of the whole board (sprint "") and of each of its sprints, now:
/// (sprint, all of it, the part that is done). A card is done in a column with `done`.
pub fn burn_totals(doc: &KanbanDoc) -> Vec<(String, BurnTotals, BurnTotals)> {
    let mut out: Vec<(String, BurnTotals, BurnTotals)> = std::iter::once(String::new())
        .chain(doc.sprints.iter().map(|s| s.id.clone()))
        .map(|id| (id, BurnTotals::default(), BurnTotals::default()))
        .collect();
    for column in &doc.columns {
        // Epics group the work; the cards in them are counted
        for card in column.cards.iter().filter(|c| !c.is_epic) {
            let sprint = card.sprint_id.as_deref().unwrap_or("");
            for (id, total, done) in out.iter_mut() {
                if !id.is_empty() && id != sprint {
                    continue;
                }
                for t in std::iter::once(&mut *total).chain(column.done.then_some(&mut *done)) {
                    t.cards += 1;
                    t.points += card.points.unwrap_or(0.0);
                    t.hours += card.expected_hours.unwrap_or(0.0);
                }
            }
        }
    }
    for (_, total, done) in out.iter_mut() {
        for t in [total, done] {
            t.points = round(t.points);
            t.hours = round(t.hours);
        }
    }
    out
}

/// The sprints of a board, for a burn chart
pub fn burn_sprints(doc: &KanbanDoc) -> Vec<BurnSprint> {
    doc.sprints
        .iter()
        .map(|s| BurnSprint {
            id: s.id.clone(),
            name: s.name.clone(),
            start_date: s.start_date.clone(),
            end_date: s.end_date.clone(),
            state: s.state,
            completed_on: s.completed_on.clone(),
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn doc() -> KanbanDoc {
        serde_json::from_str(
            r#"{
              "sprints": [{ "id": "s1", "name": "Sprint 1" }, { "id": "s2", "name": "Sprint 2" }],
              "columns": [
                { "id": "todo", "title": "To do", "cards": [
                  { "id": "a", "title": "A", "description": "", "sprintId": "s1", "points": 3, "expectedHours": 4 },
                  { "id": "b", "title": "B", "description": "", "points": 2 },
                  { "id": "e", "title": "An epic", "description": "", "isEpic": true, "points": 40, "sprintId": "s1" }
                ]},
                { "id": "done", "title": "Done", "done": true, "cards": [
                  { "id": "c", "title": "C", "description": "", "sprintId": "s1", "points": 5, "expectedHours": 1.5 }
                ]}
              ]
            }"#,
        )
        .unwrap()
    }

    #[test]
    fn counts_the_board_and_each_sprint() {
        let t = burn_totals(&doc());
        assert_eq!(t.len(), 3);
        let (id, total, done) = &t[0];
        assert_eq!(id, "");
        assert_eq!(*total, BurnTotals { cards: 3, points: 10.0, hours: 5.5 });
        assert_eq!(*done, BurnTotals { cards: 1, points: 5.0, hours: 1.5 });
        let (id, total, done) = &t[1];
        assert_eq!(id, "s1");
        assert_eq!(*total, BurnTotals { cards: 2, points: 8.0, hours: 5.5 });
        assert_eq!(*done, BurnTotals { cards: 1, points: 5.0, hours: 1.5 });
        // A sprint without cards is there, empty: it may have been emptied
        assert_eq!(t[2], ("s2".into(), BurnTotals::default(), BurnTotals::default()));
    }

    #[test]
    fn rounds_sums() {
        let mut d = doc();
        d.columns[0].cards[0].points = Some(0.1);
        d.columns[0].cards[1].points = Some(0.2);
        d.columns[1].cards.clear();
        assert_eq!(burn_totals(&d)[0].1.points, 0.3);
    }
}
