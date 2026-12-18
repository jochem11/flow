# Time and reports

[← Flow](../README.md) · [Diagrams](diagrams.md) · [Kanban and Scrum](kanban-and-scrum.md) ·
**Time and reports** · [Documents and the wiki](documents-and-wiki.md) ·
[Working together](working-together.md)

## Time

- **Time on a card.** Start the timer on a card, or add time you already spent. A card shows its
  time against its estimate.
- **Time not on a card.** Log research, meetings or reviews on the project, with a category and
  optionally the board it was about. Or time it: *Track time* at the bottom of the sidebar works
  in any project you may change.
- **The time of a project.** The *Time* row under a project (and the project page) opens an
  overview of all of it:
  - totals, and a chart per day;
  - a summary by person, card, category, board, label or sprint;
  - a weekly timesheet, and every session, with filters.

  Download it as CSV for a spreadsheet, or *Save as report* to keep that view.

![The time of a project this week: the total, a chart per day and person, and a summary per person](images/time.png)

Everyone with access to a project sees its hours, for the boards they may see.

## Reports

A report is a board made of blocks under each other. They update by themselves, and each block
can have its own filters and period:

| Block      | What it shows                                                                     |
| ---------- | --------------------------------------------------------------------------------- |
| Text       | headings, notes, anything                                                         |
| Time       | totals, per day, per person, card or category, a weekly timesheet, every session  |
| Budget     | hours against a budget, split by category or person                               |
| Burn chart | burn-down or burn-up of a sprint, or of a whole kanban board over a period        |
| Cards      | the cards of a sprint: done (the Increment), not done, or all                     |
| Velocity   | the points done in each completed sprint, and a forecast for the next one         |
| Flow       | cumulative flow, or cycle and lead times                                          |

![A report of the hours in December: a budget of 120 hours by kind of work, and the time per category](images/report.png)

Templates: a time report, a weekly timesheet, a budget, a sprint report, a sprint review and a
flow report.

## Progress

- **Burn-down and burn-up.** These show progress in story points, estimated hours or cards.
  - For a sprint, the line runs against an ideal line.
  - For a whole board, they show a period, with the work added along the way.
  - The server keeps the board's progress each time it is saved. For a board from before that,
    it works out the past from the board's saved versions.

  ![A sprint report: the burn-down of sprint 14 against the ideal line, with today marked](images/burn.png)
- **Velocity.** The points done in each completed sprint, with a forecast for the next one.
- **Cumulative flow.** The cards in each column at the end of each day. A band that widens is
  work piling up there.
- **Cycle and lead times.** How long cards took from started (cycle) or added (lead) to done:
  half of the cards, and 85% of them, were done within how many days.

![The Flow report: velocity per sprint, and the cumulative flow of the board](images/report-flow.png)

Time, burn charts and card history are kept by the server. So they are there for projects on a
server, not for projects the desktop app keeps on disk.

## Charts

Columns, bars, lines, areas, scatter and share charts, from a small table of numbers. You can
paste the cells straight from a spreadsheet, and show a chart on diagrams and in wiki pages.

![A line chart of monthly revenue, next to its numbers](images/chart.png)
