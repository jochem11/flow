//! What happened to the cards of a kanban board: added, moved to another column,
//! into another sprint, done, reopened, removed. Worked out by comparing the board
//! before and after a save (`card_changes`); the server keeps a row of each
//! (`card_events`), and the app makes the Daily Scrum, flow and cycle times of them.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use specta::Type;

use super::KanbanDoc;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum CardEventKind {
    /// On the board for the first time (`to`: its column)
    Added,
    /// Into another column (`from`, `to`: the columns)
    Moved,
    /// Into another sprint (`from`, `to`: the sprints; none: the backlog)
    Sprint,
    /// Into a done column (also a `Moved`)
    Done,
    /// Out of a done column again (also a `Moved`)
    Reopened,
    /// Off the board (`from`: its column)
    Removed,
}

/// A change to one card, as `card_changes` finds it
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CardChange {
    pub card_id: String,
    pub kind: CardEventKind,
    pub from: Option<String>,
    pub to: Option<String>,
}

/// A change to a card as the server kept it: when, and who saved it
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CardEvent {
    pub card_id: String,
    pub kind: CardEventKind,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub from: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub to: Option<String>,
    /// Milliseconds since 1970
    #[specta(type = f64)]
    pub at: u64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub user_id: Option<String>,
}

/// Where each card is: (column id, whether that column is done, sprint)
/// Where each card is. Not epics: they group the work, and are not work that moves
/// (a card that becomes an epic is gone from the work; one that stops being one, added).
fn places(doc: &KanbanDoc) -> HashMap<&str, (&str, bool, Option<&str>)> {
    doc.columns
        .iter()
        .flat_map(|col| col.cards.iter().filter(|c| !c.is_epic).map(move |c| (c.id.as_str(), (col.id.as_str(), col.done, c.sprint_id.as_deref()))))
        .collect()
}

/// What changed for the cards between two states of a board (none before: every card is new).
/// In the order of the new board, then the removed ones.
pub fn card_changes(old: Option<&KanbanDoc>, new: &KanbanDoc) -> Vec<CardChange> {
    let before = old.map(places).unwrap_or_default();
    let after = places(new);
    let mut out = Vec::new();
    let change = |id: &str, kind, from: Option<&str>, to: Option<&str>| CardChange {
        card_id: id.to_string(),
        kind,
        from: from.map(str::to_string),
        to: to.map(str::to_string),
    };
    for col in &new.columns {
        for card in col.cards.iter().filter(|c| !c.is_epic) {
            let id = card.id.as_str();
            let (to_col, to_done, to_sprint) = after[id];
            let Some(&(from_col, from_done, from_sprint)) = before.get(id) else {
                out.push(change(id, CardEventKind::Added, None, Some(to_col)));
                if to_done {
                    out.push(change(id, CardEventKind::Done, None, Some(to_col)));
                }
                continue;
            };
            if from_col != to_col {
                out.push(change(id, CardEventKind::Moved, Some(from_col), Some(to_col)));
                if to_done && !from_done {
                    out.push(change(id, CardEventKind::Done, Some(from_col), Some(to_col)));
                }
                if from_done && !to_done {
                    out.push(change(id, CardEventKind::Reopened, Some(from_col), Some(to_col)));
                }
            }
            if from_sprint != to_sprint {
                out.push(change(id, CardEventKind::Sprint, from_sprint, to_sprint));
            }
        }
    }
    let mut gone: Vec<_> = before.iter().filter(|(id, _)| !after.contains_key(*id)).collect();
    gone.sort_by_key(|(id, _)| *id);
    for (id, (col, _, _)) in gone {
        out.push(change(id, CardEventKind::Removed, Some(col), None));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn board(json: &str) -> KanbanDoc {
        serde_json::from_str(json).unwrap()
    }
    const BEFORE: &str = r#"{ "columns": [
        { "id": "todo", "title": "To do", "cards": [
            { "id": "a", "title": "A", "description": "" },
            { "id": "b", "title": "B", "description": "", "sprintId": "s1" },
            { "id": "gone", "title": "Gone", "description": "" } ] },
        { "id": "doing", "title": "Doing", "cards": [] },
        { "id": "done", "title": "Done", "done": true, "cards": [ { "id": "c", "title": "C", "description": "" } ] } ] }"#;

    #[test]
    fn a_new_board_has_every_card_added() {
        let c = card_changes(None, &board(BEFORE));
        let kinds: Vec<_> = c.iter().map(|x| (x.card_id.as_str(), x.kind)).collect();
        assert_eq!(kinds, [("a", CardEventKind::Added), ("b", CardEventKind::Added), ("gone", CardEventKind::Added), ("c", CardEventKind::Added), ("c", CardEventKind::Done)]);
    }

    #[test]
    fn moves_sprints_done_reopened_and_removed() {
        let after = board(
            r#"{ "columns": [
            { "id": "todo", "title": "To do", "cards": [ { "id": "c", "title": "C", "description": "" }, { "id": "new", "title": "New", "description": "" } ] },
            { "id": "doing", "title": "Doing", "cards": [ { "id": "a", "title": "A", "description": "", "sprintId": "s1" } ] },
            { "id": "done", "title": "Done", "done": true, "cards": [ { "id": "b", "title": "B", "description": "", "sprintId": "s1" } ] } ] }"#,
        );
        let c = card_changes(Some(&board(BEFORE)), &after);
        let s = |id: &str, kind, from: Option<&str>, to: Option<&str>| CardChange { card_id: id.into(), kind, from: from.map(Into::into), to: to.map(Into::into) };
        assert_eq!(
            c,
            [
                s("c", CardEventKind::Moved, Some("done"), Some("todo")),
                s("c", CardEventKind::Reopened, Some("done"), Some("todo")),
                s("new", CardEventKind::Added, None, Some("todo")),
                s("a", CardEventKind::Moved, Some("todo"), Some("doing")),
                s("a", CardEventKind::Sprint, None, Some("s1")),
                s("b", CardEventKind::Moved, Some("todo"), Some("done")),
                s("b", CardEventKind::Done, Some("todo"), Some("done")),
                s("gone", CardEventKind::Removed, Some("todo"), None),
            ]
        );
    }

    /// An epic groups the work and does not move: no history of its own. A card that
    /// becomes an epic leaves the work; one that stops being an epic joins it.
    #[test]
    fn epics_have_no_history() {
        let epic = |json: &str| board(&json.replace(r#""id": "a", "title": "A", "description": """#, r#""id": "a", "title": "A", "description": "", "isEpic": true"#));
        assert!(card_changes(None, &epic(BEFORE)).iter().all(|c| c.card_id != "a"));
        let kinds = |c: Vec<CardChange>| c.into_iter().map(|x| (x.card_id, x.kind)).collect::<Vec<_>>();
        assert_eq!(kinds(card_changes(Some(&board(BEFORE)), &epic(BEFORE))), vec![("a".to_string(), CardEventKind::Removed)]);
        assert_eq!(kinds(card_changes(Some(&epic(BEFORE)), &board(BEFORE))), vec![("a".to_string(), CardEventKind::Added)]);
    }

    #[test]
    fn nothing_changed_is_nothing() {
        assert!(card_changes(Some(&board(BEFORE)), &board(BEFORE)).is_empty());
    }
}
