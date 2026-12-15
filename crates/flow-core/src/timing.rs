//! The geometry of a timing diagram block (`NodeKind::Timing`): where its lanes,
//! the rows of their states, their step lines and the ticks of the time axis go,
//! relative to the block. The app draws the same (src/boards/flow/uml/timing.ts).

use crate::models::TimingData;

/// The row with the block's name tag
pub const TOP: f64 = 32.0;
/// The column with the lifelines' names
pub const NAME_W: f64 = 96.0;
/// The column with each lifeline's states
pub const STATE_W: f64 = 92.0;
/// The time axis under the lanes
pub const AXIS_H: f64 = 30.0;
/// Room right of the last tick
pub const RIGHT: f64 = 20.0;
/// Space above the top state and below the bottom one in a lane
const LANE_PAD: f64 = 12.0;

pub struct LaneGeom {
    pub top: f64,
    pub height: f64,
    /// Each state and the height of its row
    pub rows: Vec<(String, f64)>,
    /// The step line, from the first change to the end of the axis
    pub points: Vec<(f64, f64)>,
}

pub struct TimingGeom {
    /// Where time 0 and the end are
    pub x0: f64,
    pub x1: f64,
    pub axis_y: f64,
    pub lanes: Vec<LaneGeom>,
    /// The ticks on the axis: where, and the time there
    pub ticks: Vec<(f64, f64)>,
}

/// A round step between ticks: about eight of them over the axis
pub fn nice_step(end: f64) -> f64 {
    if end <= 0.0 || !end.is_finite() {
        return 1.0;
    }
    let raw = end / 8.0;
    let pow = 10f64.powf(raw.log10().floor());
    [1.0, 2.0, 5.0, 10.0].iter().map(|m| m * pow).find(|s| *s >= raw - 1e-12).unwrap_or(10.0 * pow)
}

/// A time as the axis shows it: no trailing zeros
pub fn time_label(v: f64) -> String {
    let r = (v * 1e6).round() / 1e6;
    format!("{r}")
}

pub fn layout(t: &TimingData, w: f64, h: f64) -> TimingGeom {
    let end = if t.end > 0.0 { t.end } else { 1.0 };
    let x0 = NAME_W + STATE_W;
    let x1 = (w - RIGHT).max(x0 + 10.0);
    let axis_y = h - AXIS_H;
    let x_at = |at: f64| x0 + (at.clamp(0.0, end) / end) * (x1 - x0);
    let n = t.lanes.len().max(1) as f64;
    let lane_h = (axis_y - TOP) / n;
    let lanes = t
        .lanes
        .iter()
        .enumerate()
        .map(|(i, lane)| {
            let top = TOP + i as f64 * lane_h;
            let k = lane.states.len().max(1) as f64;
            let row = (lane_h - 2.0 * LANE_PAD) / k;
            let rows: Vec<(String, f64)> = lane.states.iter().enumerate().map(|(j, s)| (s.clone(), top + LANE_PAD + (j as f64 + 0.5) * row)).collect();
            let y_of = |state: &str| rows.iter().find(|(s, _)| s.as_str() == state).map(|(_, y): &(String, f64)| *y);
            let mut changes: Vec<_> = lane.changes.iter().filter(|c| y_of(&c.state).is_some()).collect();
            changes.sort_by(|a, b| a.at.total_cmp(&b.at));
            let mut points = Vec::new();
            let mut last: Option<f64> = None;
            for c in &changes {
                let (x, y) = (x_at(c.at), y_of(&c.state).unwrap());
                if let Some(prev) = last {
                    points.push((x, prev));
                }
                points.push((x, y));
                last = Some(y);
            }
            if let Some(y) = last {
                points.push((x1, y));
            }
            LaneGeom { top, height: lane_h, rows, points }
        })
        .collect();
    let step = nice_step(end);
    let ticks = (0..)
        .map(|i| i as f64 * step)
        .take_while(|v| *v <= end + 1e-9)
        .map(|v| (x_at(v), v))
        .collect();
    TimingGeom { x0, x1, axis_y, lanes, ticks }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{TimingChange, TimingLane};

    #[test]
    fn steps_between_states_over_time() {
        let t = TimingData {
            unit: "s".into(),
            end: 10.0,
            lanes: vec![TimingLane {
                id: "a".into(),
                name: "User".into(),
                states: vec!["Busy".into(), "Idle".into()],
                changes: vec![
                    TimingChange { at: 4.0, state: "Busy".into() },
                    TimingChange { at: 0.0, state: "Idle".into() },
                    TimingChange { at: 6.0, state: "Gone".into() },
                ],
            }],
        };
        let g = layout(&t, 400.0, 200.0);
        assert_eq!((g.x0, g.x1, g.axis_y), (188.0, 380.0, 170.0));
        let lane = &g.lanes[0];
        let (busy, idle) = (lane.rows[0].1, lane.rows[1].1);
        assert!(busy < idle);
        // Idle from 0, up to Busy at 4 (an unknown state is skipped), on to the end
        let at4 = 188.0 + 0.4 * 192.0;
        assert_eq!(lane.points, vec![(188.0, idle), (at4, idle), (at4, busy), (380.0, busy)]);
        // Every 2 s: 0, 2, … 10
        assert_eq!(g.ticks.iter().map(|t| t.1).collect::<Vec<_>>(), vec![0.0, 2.0, 4.0, 6.0, 8.0, 10.0]);
    }

    #[test]
    fn round_steps() {
        assert_eq!(nice_step(10.0), 2.0);
        assert_eq!(nice_step(100.0), 20.0);
        assert_eq!(nice_step(3.0), 0.5);
        assert_eq!(time_label(0.1 + 0.2), "0.3");
        assert_eq!(time_label(4.0), "4");
    }
}
