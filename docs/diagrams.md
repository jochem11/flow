# Diagrams and UML

[← Flow](../README.md) · **Diagrams** · [Kanban and Scrum](kanban-and-scrum.md) ·
[Time and reports](time-and-reports.md) · [Documents and the wiki](documents-and-wiki.md) ·
[Working together](working-together.md)

## Drawing

You draw a flowchart, a swimlane process, a mind map or a free whiteboard.

- **Layout.** Lines route themselves around blocks, smart guides help you line things up, and
  *Arrange* lays out a messy diagram for you.
- **Adding blocks.** Drag a line from a block and let go on empty space to pick the kind of the
  next block. *Shape* turns a block into another kind.
- **Look.** Mark the block that matters as the *focus*, add callouts, or give a board a
  hand-drawn sketch look.
- **On a diagram.** Images, icons and charts can go on any diagram.
- **Import and export.** Export as SVG, PNG, PDF or Mermaid. Paste Mermaid, or import draw.io
  and Excalidraw files.

![An order process drawn as a swimlane flowchart](images/flowchart.png)

Whiteboard templates give a head start: a customer journey, a service blueprint, a story map, a
fishbone, a 2×2 matrix, an org chart, a retrospective, and more.

![A customer journey: what a customer does, thinks and feels per stage](images/journey.png)

## UML

Each kind of diagram is a board type of its own, with only the shapes, lines and checks it
needs:

| Diagram                        | What you draw                                                                                      |
| ------------------------------ | -------------------------------------------------------------------------------------------------- |
| Class                          | classes, interfaces, enums and records, their rows, and the relationships between them             |
| Sequence                       | lifelines, calls and replies, activation bars, fragments (alt, loop, opt), people as stick figures |
| Use case                       | actors, use cases and the system boundary                                                          |
| Activity                       | actions, decisions, forks and joins, objects, pins, signals and partitions                         |
| State machine                  | states, choices, composite states and history                                                      |
| Component, deployment, package | components with their ports and interfaces, servers and what runs on them, packages and imports    |
| Object and communication       | instances with their values, and numbered messages along the links between them                    |
| Interaction overview           | a flow of *ref* frames, each standing for (and showing) another diagram of the project             |
| Timing                         | lifelines and their states over a time axis, edited in a table                                     |

Line presets set the right arrowhead and pattern for each relationship. They cover
inheritance, composition and «include», and also «use», «deploy» and «import».

![A sequence diagram of logging in](images/sequence.png)

**Component and deployment diagrams** show the parts of a system and where they run. A component
provides an interface (a ball), and the components that need it join it with a «use» line.

![The web shop's components, and the interfaces they provide and use](images/uml-component.png)

![The web shop's deployment: a browser, a web server and a database server, with what runs on each](images/uml-deployment.png)

**Object and communication diagrams** show instances, written as `name : Class` with their
values under a line. In a communication diagram, a link carries numbered messages (1, 1.1,
2…). You edit them under *Messages* when the link is selected, and each one gets an arrow
showing which way it goes.

![An order at one moment: a customer, an order, its lines and products, with their values](images/uml-object.png)

![Placing an order: objects and the numbered messages between them](images/uml-communication.png)

**An interaction overview** is a flow whose steps are other diagrams. Each *ref* frame stands for
a diagram of the project, picked under *Diagram*, and shows its drawing. A double-click opens
it. When that diagram changes, the frame follows.

![Shopping, overview: logging in and placing an order shown in their frames](images/uml-interaction.png)

**A timing diagram** shows lifelines and their states over a time axis. You change it in a table:
the lifelines, their states, and when each one goes into which state.

![Logging in, in time: a user, the app and the server, state by state](images/uml-timing.png)

## One model

Diagrams of the same project share one model.

- **A shared class.** A lifeline, an instance or an object can be one of a class from a class
  diagram, picked under *Class*. Rename the class and its name changes on every board that uses
  it.
- **Used in.** A class lists the diagrams it is used in, and each one opens at that block.
- **Cards for use cases.** A use case can have linked kanban cards. *Make a card* puts one on
  the project's board in one click.

![A domain model: the class Order is used in the object diagram "An order, at one moment"](images/uml-model.png)

## Design checks

Checks point out what is probably wrong, in the words of the diagram you are drawing. For
example:

- a decision with only one way out;
- a state that can't be reached;
- a class used twice;
- an interface that nothing provides;
- an artifact that runs nowhere;
- messages numbered with a gap.

You can switch them off per board.

## Database designs

Draw tables, columns and keys, and join two tables by dragging a column onto the other table.

- Flow writes the SQL for PostgreSQL, MySQL, SQLite, SQL Server and Oracle.
- It reads existing SQL (also `pg_dump` and `mysqldump`) or DBML back into a diagram.
- Checks point out problems in the schema.

![A database design with four tables](images/eer.png)
