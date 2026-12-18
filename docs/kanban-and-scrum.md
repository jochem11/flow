# Kanban and Scrum

[← Flow](../README.md) · [Diagrams](diagrams.md) · **Kanban and Scrum** ·
[Time and reports](time-and-reports.md) · [Documents and the wiki](documents-and-wiki.md) ·
[Working together](working-together.md)

## Kanban boards

A board has columns and cards. A card has:

- a ticket id (`WEB-12`), labels, a priority, people and dates;
- subtasks, blockers, story points, an estimate and a timer;
- links to the diagrams or tables it is about.

![A sprint board: cards with ticket ids, epics, story points, time and who works on them](images/kanban.png)

You can look at the same cards in several ways:

| View       | What it shows                                                                                |
| ---------- | -------------------------------------------------------------------------------------------- |
| Summary    | the Product Goal, the active sprint and its burn-down, cards by status, priority and person  |
| Backlog    | the Product Backlog and the sprints, to plan by dragging                                     |
| Refinement | planning poker on a card of the backlog                                                      |
| Planning   | Sprint Planning: the backlog next to the next sprint, with the forecast and capacity         |
| Board      | the columns of the active sprint                                                             |
| Daily      | the Daily Scrum: per person what got done, what moved and what is stuck                      |
| List       | every card in a table                                                                        |
| Timeline   | the cards along their dates                                                                  |
| Roadmap    | the releases along time, with their epics and progress                                       |

![A kanban board's summary: the Product Goal, the active sprint's progress and burn-down, and the cards by status, priority and person](images/kanban-summary.png)

Templates: a scrum board and a bug tracker.

## Scrum

The boards follow the official Scrum process (the Scrum Guide 2020), as far as you want them
to. Each part is optional: a board without sprints is a plain kanban board.

### Commitments

- **Product Goal.** A board has a Product Goal, at the top of the backlog and the summary.
- **Sprint Goal.** A sprint can only start with a Sprint Goal.
- **Definition of Done.** A checklist of what each card must meet. When a card moves into a done
  column, its open points are asked for. You can tick them off, *Move anyway*, or cancel.
- **Definition of Ready.** Cards that don't meet it yet are marked *Not ready* in the backlog
  and at Sprint Planning.
- **WIP limits.** A column can have a limit, and its header turns red when there are more cards
  in it.

![Moving a card to Done asks for the points of the Definition of Done it doesn't meet yet](images/scrum-dod.png)

### The events

**Sprint Planning** (the *Planning* view). The backlog is on one side and the next sprint on the
other.

- You set each person's capacity, and a forecast comes from the velocity of the last sprints.
- Bars show the points against the forecast, and the hours against the capacity.
- The actions from the last retrospective are at the top.

![Sprint Planning: the actions from the last retro, the Product Backlog, and sprint 15 with its goal, forecast and each person's hours](images/scrum-planning.png)

**Daily Scrum** (the *Daily* view). For each person: what got done or moved since yesterday, what
they are working on now, and what is stuck. The Sprint Goal, the days left and the burn-down are
at the top.

![The Daily Scrum: the Sprint Goal, the burn-down, and what each person did since Thursday](images/scrum-daily.png)

**Refinement** (the *Refinement* view). Planning poker with everyone who has the board open.

- Each person picks a card from 0, ½, 1, 2, 3, 5, 8, 13, 20, 40, ? or ☕.
- Nobody sees the others' votes until someone clicks *Reveal*. That shows all the votes, with the
  spread and the average.
- Set the points, or vote again.

![Planning poker: Alex, Sam and Noor voted 3, 5 and 3 points for the wish list](images/scrum-poker.png)

**Sprint Review.** Completing a sprint offers to make a review report from the *Sprint review*
template. It shows the Sprint Goal, the Increment, what goes back to the backlog, and the
burn-up.

**Sprint Retrospective.** Each sprint has a retro: what went well, what to improve, and actions.
*To backlog* turns an action into a card labelled *Retro*.

![The retrospective of sprint 13: what went well, what to improve, and two actions](images/scrum-retro.png)

### Roles

In a project's *People* dialog, each member can get a Scrum role: Product Owner (one per
project), Scrum Master or Developer. The role shows as a badge next to their name. It says what
someone is accountable for, and gives no extra access.

### Epics, releases and the roadmap

- **Epics.** An epic is a card that groups other cards. The cards in it get a chip with its name,
  and you can filter on it. The epics are at the top of the backlog, each with how far its cards
  are. An epic itself is never in a sprint or on the board, and it isn't counted: its cards are.
- **Releases.** Cards and epics can go into a release with a date.
- **Roadmap** (the *Roadmap* view). It shows the releases along time, each with its progress and
  its epics.

![The roadmap: release 1.0 in 5 days with its two epics, and release 1.1 in January](images/scrum-roadmap.png)

### What comes from the server

The Daily, velocity, cumulative flow and cycle times come from the history of each card, which
the server keeps. So they are there for projects on a server, not for projects the desktop app
keeps on disk. See [Time and reports](time-and-reports.md) for velocity and flow.
