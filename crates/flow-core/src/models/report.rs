//! A report board: blocks under each other, each showing something about the
//! project. Now: text, the time spent (a view of the time report, with its own
//! grouping and filters) and a budget of hours. A new kind of block is a new
//! variant here and an entry in the frontend's registry (src/boards/report/).
//! The numbers are not stored: the app reads them when the report is shown.

use serde::{Deserialize, Serialize};
use specta::Type;

/// A period that moves along with the calendar.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum PeriodPreset {
    Today,
    #[default]
    ThisWeek,
    LastWeek,
    ThisMonth,
    LastMonth,
}

/// What period a report (or one of its blocks) shows.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ReportPeriod {
    /// Today, this week, last month: moves along
    Preset { preset: PeriodPreset },
    /// Two fixed moments (ms), from inclusive to exclusive
    Range {
        #[specta(type = f64)]
        from: i64,
        #[specta(type = f64)]
        to: i64,
    },
    /// Everything there is
    All,
}

impl Default for ReportPeriod {
    fn default() -> Self {
        ReportPeriod::Preset { preset: PeriodPreset::ThisWeek }
    }
}

/// What a time block counts; an empty field: everything (see Filters in src/workspace/time/sums.ts).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TimeFilters {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub person: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub category: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub board: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub card: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub label: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub sprint: Option<String>,
}

/// How a time block shows the time.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum TimeView {
    /// Spent, cards, their estimate
    Totals,
    /// A bar per day
    Chart,
    /// Per group, with subgroups
    #[default]
    Summary,
    /// A week as a grid
    Weekly,
    /// Each session
    Detailed,
}

/// What time is added up by.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum TimeGroup {
    #[default]
    Person,
    Category,
    Board,
    Card,
    Label,
    Sprint,
    Day,
}

/// Text: a heading, what the report is for, notes for whoever reads it.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TextBlock {
    pub id: String,
    #[serde(default)]
    pub markdown: String,
}

/// The time spent, as one view of the time report.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TimeBlock {
    pub id: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub view: TimeView,
    #[serde(default)]
    pub group_by: TimeGroup,
    /// Subgroups in the Summary; none: no subgroups
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub sub_by: Option<TimeGroup>,
    #[serde(default)]
    pub filters: TimeFilters,
    /// Its own period; none: the report's
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub period: Option<ReportPeriod>,
}

/// A budget of hours: what was spent (with the filters) against it.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BudgetBlock {
    pub id: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub hours: f64,
    #[serde(default)]
    pub filters: TimeFilters,
    /// What it shows the spent hours by, under the bar; none: only the total
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub split_by: Option<TimeGroup>,
    /// Its own period; none: all time
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub period: Option<ReportPeriod>,
}

/// What a burn chart counts.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum BurnUnit {
    #[default]
    Points,
    Hours,
    Cards,
}

/// Down: the work left, against an ideal line to nothing. Up: the work done, against all of it.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum BurnKind {
    #[default]
    Down,
    Up,
}

/// A burn-down or burn-up of a kanban board: of a sprint, or of the whole board over a period.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BurnBlock {
    pub id: String,
    #[serde(default)]
    pub title: String,
    /// The kanban board; none: the project's first
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub board: Option<String>,
    /// A sprint's id; none: the active sprint; "range": the whole board over the period
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub sprint: Option<String>,
    /// None: story points when the cards have them, else hours, else cards
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub unit: Option<BurnUnit>,
    #[serde(default)]
    pub chart: BurnKind,
    /// Its own period (for the whole board); none: the report's
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub period: Option<ReportPeriod>,
}

/// Which of a sprint's cards a Cards block lists.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum CardsShow {
    /// The Increment: what got done
    #[default]
    Done,
    /// What was not done (for a completed sprint: what went on to another sprint or the backlog)
    NotDone,
    All,
}

/// The cards of a sprint, as a list with their points: the Increment at a Sprint Review.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CardsBlock {
    pub id: String,
    #[serde(default)]
    pub title: String,
    /// The kanban board; none: the project's first
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub board: Option<String>,
    /// A sprint's id; none: the active sprint, else the last completed one
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub sprint: Option<String>,
    #[serde(default)]
    pub show: CardsShow,
}

/// How a kanban board's work went over the sprints: the points done in each completed one.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct VelocityBlock {
    pub id: String,
    #[serde(default)]
    pub title: String,
    /// The kanban board; none: the project's first
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub board: Option<String>,
    /// How many of the last completed sprints; none: 6
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub count: Option<u32>,
}

/// Flow on a kanban board over a period: the cards per column each day (cumulative
/// flow), or how long cards took to get done (cycle and lead times).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FlowBlock {
    pub id: String,
    #[serde(default)]
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub board: Option<String>,
    #[serde(default)]
    pub show: FlowShow,
    /// Its own period; none: the report's
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[specta(optional)]
    pub period: Option<ReportPeriod>,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum FlowShow {
    /// The cards in each column, each day
    #[default]
    Cumulative,
    /// From started to done (cycle time) and from added to done (lead time), per card
    CycleTime,
}

/// One block of a report.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum ReportBlock {
    Text(TextBlock),
    Time(TimeBlock),
    Budget(BudgetBlock),
    Burn(BurnBlock),
    Cards(CardsBlock),
    Velocity(VelocityBlock),
    Flow(FlowBlock),
}

/// A report board.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ReportDoc {
    /// The period the blocks show, unless a block has its own
    #[serde(default)]
    pub period: ReportPeriod,
    #[serde(default)]
    pub blocks: Vec<ReportBlock>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_and_writes_blocks() {
        let json = r#"{ "period": { "kind": "range", "from": 1, "to": 2 }, "blocks": [
            { "type": "text", "id": "t", "markdown": "Hours for **Acme**" },
            { "type": "time", "id": "a", "view": "weekly", "groupBy": "category", "filters": { "person": "u1" } },
            { "type": "budget", "id": "b", "title": "Research", "hours": 40, "filters": { "category": "Research" }, "splitBy": "person" },
            { "type": "burn", "id": "c", "chart": "up", "unit": "hours" },
            { "type": "cards", "id": "d", "show": "notDone" } ] }"#;
        let r: ReportDoc = serde_json::from_str(json).unwrap();
        assert_eq!(r.period, ReportPeriod::Range { from: 1, to: 2 });
        match &r.blocks[1] {
            ReportBlock::Time(t) => {
                assert_eq!((t.view, t.group_by, t.sub_by, t.filters.person.as_deref()), (TimeView::Weekly, TimeGroup::Category, None, Some("u1")));
            }
            b => panic!("{b:?}"),
        }
        match &r.blocks[3] {
            ReportBlock::Burn(b) => assert_eq!((b.chart, b.unit, b.board.as_deref(), b.sprint.as_deref()), (BurnKind::Up, Some(BurnUnit::Hours), None, None)),
            b => panic!("{b:?}"),
        }
        match &r.blocks[4] {
            ReportBlock::Cards(c) => assert_eq!((c.show, c.sprint.as_deref()), (CardsShow::NotDone, None)),
            b => panic!("{b:?}"),
        }
        // Written back the same way
        let again: ReportDoc = serde_json::from_value(serde_json::to_value(&r).unwrap()).unwrap();
        assert_eq!(again, r);
        let out = serde_json::to_string(&r).unwrap();
        assert!(out.contains(r#""type":"budget""#) && out.contains(r#""splitBy":"person""#), "{out}");
        // An empty report: this week, no blocks
        let empty: ReportDoc = serde_json::from_str("{}").unwrap();
        assert_eq!((empty.period, empty.blocks.len()), (ReportPeriod::Preset { preset: PeriodPreset::ThisWeek }, 0));
    }
}
