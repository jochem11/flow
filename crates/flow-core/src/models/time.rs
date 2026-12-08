//! The time spent in a project, for its time report: the sessions logged on the
//! cards of its kanban boards (see "time tracking" in src/boards/kanban/kanban.ts),
//! and time logged on the project itself for work that is not a card (research,
//! meetings: `FreeTime`, in the server's time_entries table), with what the report
//! groups them by. Grouping and totals happen in the frontend.

use serde::{Deserialize, Serialize};
use specta::Type;

/// A board of the project that the caller may see: a kanban board with cards that
/// have time, or any board that time not on a card is about.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TimeBoard {
    pub id: String,
    pub name: String,
}

/// A card that time was spent on.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TimeCard {
    pub id: String,
    pub board_id: String,
    /// Its ticket id (`SB-12`), when the board has a key
    pub ticket: Option<String>,
    pub title: String,
    /// The column it is in now
    pub column: String,
    /// Whether that column counts as done
    pub done: bool,
    /// The names of its labels
    pub labels: Vec<String>,
    /// The name of its sprint; none: the backlog
    pub sprint: Option<String>,
    /// Its estimate, in hours
    pub expected_hours: Option<f64>,
    /// Its total as the board shows it, in hours (sessions plus what was typed in)
    pub spent_hours: f64,
    /// Hours in its total that no session accounts for (typed in under "Completed"):
    /// they have no date, so no period has them
    pub undated_hours: f64,
}

/// One session of work: on a card, or not on a card (then with an activity and a category).
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TimeEntryRow {
    pub id: String,
    /// The card it was on; none: time not on a card
    pub card_id: Option<String>,
    /// The card's board, or the board time not on a card is about (if any, and visible)
    pub board_id: Option<String>,
    /// Who spent it; none in the desktop app's own files
    pub user_id: Option<String>,
    pub user_name: Option<String>,
    #[specta(type = f64)]
    pub started_at: u64,
    /// None: the timer is still running
    #[specta(type = Option<f64>)]
    pub ended_at: Option<u64>,
    /// On a card: the session's note
    pub note: String,
    /// Not on a card: what was done
    pub activity: Option<String>,
    /// Not on a card: what kind of work (Research, Meeting, ...)
    pub category: Option<String>,
}

/// Time spent on a project, not on a card.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FreeTime {
    pub id: String,
    pub project_id: String,
    pub user_id: Option<String>,
    pub user_name: String,
    #[specta(type = f64)]
    pub started_at: i64,
    /// None: the timer is still running
    #[specta(type = Option<f64>)]
    pub ended_at: Option<i64>,
    pub activity: String,
    pub category: String,
    /// A board it was about
    pub document_id: Option<String>,
}

/// What a new session not on a card (or a change to one) says.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FreeTimeInput {
    #[specta(type = f64)]
    pub started_at: i64,
    /// None: start a timer
    #[serde(default)]
    #[specta(type = Option<f64>)]
    pub ended_at: Option<i64>,
    #[serde(default)]
    pub activity: String,
    #[serde(default)]
    pub category: String,
    #[serde(default)]
    pub document_id: Option<String>,
}

/// The time report of a project for a period: its sessions that overlap it, the
/// cards they are on, and the cards with undated hours.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TimeReport {
    pub boards: Vec<TimeBoard>,
    pub cards: Vec<TimeCard>,
    pub entries: Vec<TimeEntryRow>,
    /// The categories used in the project so far (for time not on a card), most used first
    pub categories: Vec<String>,
}
