# Flow

Flow is one place for the drawings, notes and planning around a project:

- flowcharts and all the common UML diagrams;
- database designs;
- kanban boards that follow the Scrum process;
- charts, text documents and a wiki;
- reports of the time spent and the work done.

Everything is kept together in projects and folders. You run Flow on your own computer or
server, and use it in the browser or as a desktop app for Windows and Mac. Several people can
work on the same board at the same time.

![An order process drawn as a swimlane flowchart in Flow](docs/images/flowchart.png)

The pictures are of one example project, a web shop, with a board of each kind.

## What you can make

- **[Diagrams and UML](docs/diagrams.md):** flowcharts, mind maps and whiteboards, and the
  common UML diagrams sharing one model: class, sequence, use case, activity, state, component,
  deployment, package, object, communication, interaction overview and timing. Also database
  designs that write and read SQL.
- **[Kanban and Scrum](docs/kanban-and-scrum.md):** boards with ticket ids, points and a timer,
  and the Scrum process: the Product Goal, the Definition of Done, Planning, the Daily, planning
  poker, the Review and the Retro, epics, releases and a roadmap.
- **[Time and reports](docs/time-and-reports.md):** time on cards and on the project, report
  boards with time, budgets, burn charts, velocity and flow, and charts.
- **[Documents and the wiki](docs/documents-and-wiki.md):** text documents edited like in Word,
  and a wiki per project that you can publish.
- **[Working together](docs/working-together.md):** sharing, editing at the same time, comments,
  mentions, version history, quick open, and who may do what.

![The Daily Scrum of sprint 14: the Sprint Goal, the burn-down, and per person what got done, what moved and what is stuck](docs/images/scrum-daily.png)

![An interaction overview: a flow of steps, each of them another diagram of the project shown inside it](docs/images/uml-interaction.png)

## Getting Flow

Flow has no central service: you run the server yourself, and your data stays with you.

**Try it** (needs [Docker](https://www.docker.com/products/docker-desktop/)):

```bash
git clone https://github.com/jochem11/flow.git
cd flow
docker compose up --build
```

Then open <http://localhost:8080> and sign up. A new account starts with a *Welcome to Flow*
project that has one board of each kind. In this setup mails (the sign-up confirmation,
password resets, invitations) are not sent, but written to the `outbox` folder.

**The desktop app** for Windows and Mac is on the
[Releases](https://github.com/jochem11/flow/releases/latest) page. It is the same Flow in its own
window, and it offers to update itself when there is a newer version. On its login screen, open
*Server* at the bottom and fill in the address of your server.

**Run it for real**, for yourself or a team, with mail, Google sign-in and https: see
[Running a server](docs/self-hosting.md).

## More

- [Running a server](docs/self-hosting.md): settings, Google sign-in, mail, development and
  production side by side, releasing the desktop app, and backups.
- [For developers](docs/development.md): the parts of the code, running it locally, tests, how
  editing together works, and a code map.
