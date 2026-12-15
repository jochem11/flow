// Built-in templates: boards to start from, one set per kind of board. Each
// `make` returns fresh content (new ids every time). People's own templates
// come from the server (server/src/routes/templates.rs).

import { createNode, uid } from "../boards/flow/store";
import { fishbone, funnel, journey, layers, orgChart, pyramid, quadrant, serviceBlueprint, timeline, venn } from "./diagrams";
import { addDays, today } from "../boards/kanban/planning";
import type { Attribute, DiagramType, DocContent, DocumentKind, Entity, FlowEdge, FlowNode, KanbanCard, KanbanColumn, NodeColor, Relation } from "../core/types";

export interface BuiltIn {
  id: string;
  kind: DocumentKind;
  /** For a flow board: the board type it is a template for */
  diagram?: DiagramType;
  name: string;
  description: string;
  make: () => DocContent;
}

// ---------- flowcharts ----------

const at = (kind: FlowNode["kind"], x: number, y: number, text: string, extra: Partial<FlowNode> = {}): FlowNode => ({
  ...createNode(kind, 0, 0),
  x,
  y,
  text,
  ...extra,
});
const line = (from: FlowNode, to: FlowNode, extra: Partial<FlowEdge> = {}): FlowEdge => ({ id: uid(), from: from.id, to: to.id, ...extra });
const flow = (nodes: FlowNode[], edges: FlowEdge[] = []): DocContent => ({ kind: "flow", data: { nodes, edges, camera: { x: 120, y: 100, zoom: 0.9 } } });

function flowchart(): DocContent {
  const start = at("pill", 10, 0, "Start", { color: "green" });
  const step = at("box", 0, 120, "Do the work");
  const check = at("diamond", 0, 240, "Done?", { color: "blue" });
  const fix = at("box", 280, 270, "Fix what is missing", { color: "pink" });
  const end = at("pill", 10, 440, "End", { color: "green" });
  return flow(
    [start, step, check, fix, end],
    [line(start, step), line(step, check), line(check, end, { label: "Yes" }), line(check, fix, { label: "No" }), line(fix, step)],
  );
}

function swimlanes(): DocContent {
  const pool = createNode("lanes", 0, 0, { text: "Order process" });
  pool.x = 0;
  pool.y = 0;
  pool.w = 960;
  pool.h = 520;
  pool.lanes = ["Customer", "Sales", "Warehouse"].map((title) => ({ id: uid(), title, size: 320 }));
  const inLane = (lane: number, y: number, kind: FlowNode["kind"], text: string, color?: NodeColor) =>
    at(kind, lane * 320 + 70, y, text, { parent: pool.id, ...(color ? { color } : {}) });
  const order = inLane(0, 90, "pill", "Places an order", "green");
  const check = inLane(1, 190, "diamond", "In stock?", "blue");
  const confirm = inLane(1, 360, "box", "Confirms the order");
  const pick = inLane(2, 220, "box", "Picks and packs");
  const ship = inLane(2, 360, "box", "Ships it");
  const receive = inLane(0, 420, "pill", "Receives it", "green");
  return flow(
    [pool, order, check, confirm, pick, ship, receive],
    [line(order, check), line(check, pick, { label: "Yes" }), line(check, confirm, { label: "No: backorder" }), line(pick, ship), line(ship, receive)],
  );
}

/** A sequence diagram: logging in, with replies dashed. */
function loginSequence(): DocContent {
  const [user, app, server] = ["User", "App", "Server"].map((name, i) => at("lifeline", i * 260, 0, name, { h: 380 }));
  const msg = (from: FlowNode, to: FlowNode, messageY: number, label: string, reply = false): FlowEdge => ({
    id: uid(),
    from: from.id,
    to: to.id,
    messageY,
    label,
    style: "straight",
    ...(reply ? { pattern: "dashed" as const, endCap: "open" as const } : {}),
  });
  return flow(
    [user, app, server],
    [
      msg(user, app, 100, "Log in"),
      msg(app, server, 150, "POST /login"),
      msg(server, server, 190, "Check password"),
      msg(server, app, 260, "Session", true),
      msg(app, user, 300, "Welcome", true),
    ],
  );
}

// ---------- UML architecture ----------

const provides = (from: FlowNode, to: FlowNode): FlowEdge => line(from, to, { pattern: "solid", startCap: "none", endCap: "none" });
const requires = (from: FlowNode, to: FlowNode): FlowEdge => line(from, to, { pattern: "dashed", startCap: "none", endCap: "open", label: "«use»" });

/** A component diagram: the web shop's parts, the interfaces they provide (balls) and use. */
function shopComponents(): DocContent {
  const comp = (x: number, y: number, text: string) => at("component", x, y, text, { w: 200, h: 80 });
  const ui = comp(0, 0, "Shop front");
  const catalog = comp(0, 280, "Catalog");
  const orders = comp(480, 0, "Orders");
  const payments = comp(480, 280, "Payments");
  const iface = (x: number, y: number, text: string) => at("interface", x, y, text);
  const orderApi = iface(300, 10, "OrderAPI");
  const catalogApi = iface(60, 160, "CatalogAPI");
  const paymentApi = iface(540, 160, "PaymentAPI");
  const port = at("port", 672, 312, "");
  return flow(
    [ui, catalog, orders, payments, orderApi, catalogApi, paymentApi, port],
    [provides(orders, orderApi), requires(ui, orderApi), provides(catalog, catalogApi), requires(ui, catalogApi), provides(payments, paymentApi), requires(orders, paymentApi)],
  );
}

/** A deployment diagram: the web shop on a browser, a web server and a database server. */
function shopDeployment(): DocContent {
  const node = (x: number, y: number, w: number, h: number, text: string) => at("deploynode", x, y, text, { w, h });
  const browser = node(0, 40, 280, 180, "Browser");
  const web = node(400, 40, 300, 180, "Web server");
  const db = node(400, 340, 300, 160, "Database server");
  const ui = at("component", 40, 100, "Shop front", { parent: browser.id });
  const api = at("artifact", 460, 100, "shop-api.jar", { parent: web.id });
  const data = at("artifact", 460, 390, "PostgreSQL 16", { parent: db.id });
  return flow(
    [browser, web, db, ui, api, data],
    [line(browser, web, { label: "HTTPS", pattern: "solid", startCap: "none", endCap: "none" }), line(web, db, { label: "TCP 5432", pattern: "solid", startCap: "none", endCap: "none" })],
  );
}

/** A package diagram: the web shop's packages and how they import each other. */
/** An instance: "name : Class", its values under a line, tall enough for them */
const instance = (x: number, y: number, head: string, ...slots: string[]) =>
  at("instance", x, y, slots.length ? `${head}\n--\n${slots.join("\n")}` : head, { w: 200, h: slots.length ? 52 + slots.length * 20 : 44 });

function orderObjects(): DocContent {
  const alex = { ...instance(-20, 40, "alex : Customer", 'name = "Alex"', 'email = "alex@example.com"'), w: 220 };
  const order = instance(300, 30, "order42 : Order", "number = 42", "status = paid", "total = € 54.89");
  const l1 = instance(620, -80, "line1 : OrderLine", "quantity = 2", "price = € 19.95");
  const l2 = instance(620, 160, "line2 : OrderLine", "quantity = 1", "price = € 14.99");
  const book = instance(920, -80, "book : Product", 'title = "UML Distilled"');
  const mug = instance(920, 160, "mug : Product", 'title = "Flow mug"');
  return flow([alex, order, l1, l2, book, mug], [line(alex, order, { label: "placed" }), line(order, l1), line(order, l2), line(l1, book), line(l2, mug)].map((e) => ({ ...e, style: "straight" as const, endCap: "none" as const })));
}

function orderCommunication(): DocContent {
  const msg = (seq: string, text: string, back?: boolean) => ({ id: uid(), seq, text, ...(back ? { back } : {}) });
  const customer = at("actor", 0, 20, "Customer");
  const front = instance(200, 50, ": ShopFront");
  const orders = instance(560, 50, ": OrderService");
  const stock = instance(560, 320, ": Stock");
  const pay = instance(920, 50, ": PaymentGateway");
  const link = (a: FlowNode, b: FlowNode, ...messages: ReturnType<typeof msg>[]): FlowEdge => line(a, b, { style: "straight", endCap: "none", messages });
  return flow(
    [customer, front, orders, stock, pay],
    [
      link(customer, front, msg("1", "checkout()"), msg("1.2", "show(order)", true)),
      link(front, orders, msg("1.1", "placeOrder(cart)")),
      link(orders, stock, msg("1.1.1", "reserve(items)")),
      link(orders, pay, msg("1.1.2", "pay(total)")),
    ],
  );
}

/** An interaction overview: the steps of shopping, each a diagram of its own (picked under Diagram) */
function shoppingOverview(): DocContent {
  const ref = (y: number, text: string) => at("interaction", 0, y, text, { w: 240, h: 64 });
  const start = at("start", 100, 0, "");
  const login = ref(80, "Log in");
  const browse = ref(200, "Browse products");
  const buy = at("diamond", 60, 320, "Buy?", { w: 120, h: 80 });
  const order = ref(450, "Place an order");
  const pay = ref(570, "Pay");
  const end = at("end", 100, 700, "");
  return flow(
    [start, login, browse, buy, order, pay, end],
    [line(start, login), line(login, browse), line(browse, buy), line(buy, order, { label: "yes" }), line(buy, end, { label: "no", style: "elbow" }), line(order, pay), line(pay, end)],
  );
}

/** A timing diagram: a user, the app and the server while logging in */
function loginTiming(): DocContent {
  const ch = (...pairs: [number, string][]) => pairs.map(([at, state]) => ({ at, state }));
  const t = at("timing", 0, 0, "Logging in", {
    w: 720,
    h: 340,
    timing: {
      unit: "s",
      end: 10,
      lanes: [
        { id: uid(), name: ":User", states: ["Logged in", "Waiting", "Typing", "Idle"], changes: ch([0, "Idle"], [1, "Typing"], [4, "Waiting"], [6, "Logged in"]) },
        { id: uid(), name: ":App", states: ["Sending", "Ready"], changes: ch([0, "Ready"], [4, "Sending"], [6, "Ready"]) },
        { id: uid(), name: ":Server", states: ["Checking", "Idle"], changes: ch([0, "Idle"], [4.5, "Checking"], [5.5, "Idle"]) },
      ],
    },
  });
  return flow([t]);
}

function shopPackages(): DocContent {
  const pkg = (x: number, y: number, text: string) => at("package", x, y, text, { w: 260, h: 140 });
  // What everything uses at the bottom, the rest in a row above it
  const ui = pkg(0, 40, "shop.ui");
  const orders = pkg(380, 40, "shop.orders");
  const payments = pkg(760, 40, "shop.payments");
  const common = pkg(380, 320, "shop.common");
  const imports = (a: FlowNode, b: FlowNode) => line(a, b, { pattern: "dashed", startCap: "none", endCap: "open", label: "«import»" });
  const uses = (a: FlowNode, b: FlowNode) => line(a, b, { pattern: "dashed", startCap: "none", endCap: "open" });
  return flow([ui, orders, common, payments], [imports(ui, orders), imports(orders, payments), uses(ui, common), uses(orders, common), uses(payments, common)]);
}

/** A state machine: an order from new to delivered (or cancelled). */
function orderStates(): DocContent {
  const start = at("start", 20, 30, "");
  const state = (x: number, y: number, text: string) => at("pill", x, y, text, { w: 150, h: 56 });
  const created = state(-25, 140, "New");
  const paid = state(-25, 290, "Paid");
  const shipped = state(-25, 440, "Shipped");
  const cancelled = state(260, 215, "Cancelled");
  const end = at("end", 20, 590, "");
  return flow(
    [start, created, paid, shipped, cancelled, end],
    [
      line(start, created),
      line(created, paid, { label: "payment received" }),
      line(paid, shipped, { label: "handed to carrier" }),
      line(shipped, end, { label: "delivered" }),
      line(created, cancelled, { label: "cancel" }),
      line(paid, cancelled, { label: "cancel / refund" }),
    ],
  );
}

function storyMap(): DocContent {
  const activities = [
    { title: "Sign up", stories: ["Create an account", "Confirm email", "Log in with Google"] },
    { title: "Find products", stories: ["Search", "Filter by category", "Save favourites"] },
    { title: "Buy", stories: ["Add to cart", "Pay", "Track the order"] },
  ];
  const nodes: FlowNode[] = [];
  activities.forEach((a, i) => {
    const section = at("section", i * 300, 0, a.title, { w: 260, h: 560 });
    nodes.push(section);
    a.stories.forEach((s, j) => nodes.push(at("note", section.x + 40, 70 + j * 160, s, { w: 180, h: 120, parent: section.id, color: j === 0 ? "yellow" : "white" })));
  });
  nodes.push(at("label", -200, 90, "Release 1"), at("label", -200, 250, "Release 2"), at("label", -200, 410, "Later"));
  return flow(nodes);
}

function retrospective(): DocContent {
  const cols: [string, NodeColor, string[]][] = [
    ["Went well", "green", ["Shipped on time", "Good pairing"]],
    ["To improve", "pink", ["Too many meetings", "Flaky tests"]],
    ["Actions", "blue", ["Fix the flaky tests (Ann)", "Meeting-free Wednesdays"]],
  ];
  const nodes: FlowNode[] = [];
  cols.forEach(([title, color, notes], i) => {
    const section = at("section", i * 340, 0, title, { w: 300, h: 520, color });
    nodes.push(section);
    notes.forEach((n, j) => nodes.push(at("note", section.x + 40, 70 + j * 170, n, { w: 220, h: 130, color: "yellow", parent: section.id })));
  });
  return flow(nodes);
}

// ---------- EER ----------

function shop(): DocContent {
  const col = (name: string, dataType: Attribute["dataType"], extra: Partial<Attribute> = {}): Attribute => ({
    id: uid(),
    name,
    dataType,
    primaryKey: false,
    nullable: true,
    unique: false,
    autoIncrement: false,
    ...extra,
  });
  const key = () => col("id", "int", { primaryKey: true, nullable: false, autoIncrement: true });
  const table = (name: string, x: number, y: number, attributes: Attribute[]): Entity => ({ id: uid(), name, x, y, attributes });
  const customer = table("customer", 0, 60, [key(), col("name", "varchar", { length: 120, nullable: false }), col("email", "varchar", { unique: true })]);
  const orderId = col("customer_id", "int", { nullable: false });
  const order = table("orders", 380, 60, [key(), orderId, col("placed_at", "timestamp", { nullable: false })]);
  const lineOrder = col("order_id", "int", { nullable: false });
  const lineProduct = col("product_id", "int", { nullable: false });
  const orderLine = table("order_line", 380, 300, [key(), lineOrder, lineProduct, col("quantity", "int", { nullable: false })]);
  const product = table("product", 760, 300, [key(), col("name", "varchar", { nullable: false }), col("price", "decimal", { length: 10, scale: 2 })]);
  const rel = (from: Entity, fk: Attribute, to: Entity): Relation => ({
    id: uid(),
    from: from.id,
    to: to.id,
    fromCardinality: "many",
    toCardinality: "one",
    columns: [{ from: fk.id, to: to.attributes[0].id }],
    onDelete: "noAction",
    onUpdate: "noAction",
  });
  return {
    kind: "eer",
    data: {
      entities: [customer, order, orderLine, product],
      relations: [rel(order, orderId, customer), rel(orderLine, lineOrder, order), rel(orderLine, lineProduct, product)],
      sections: [{ id: uid(), title: "Sales", x: -30, y: 0, w: 720, h: 230 }],
      camera: { x: 100, y: 100, zoom: 0.9 },
    },
  };
}

// ---------- kanban ----------

const card = (title: string, extra: Partial<KanbanCard> = {}): KanbanCard => ({
  id: uid(),
  title,
  description: "",
  labelIds: [],
  comments: [],
  timeEntries: [],
  ...extra,
});
const column = (title: string, cards: KanbanCard[] = [], extra: Partial<KanbanColumn> = {}): KanbanColumn => ({ id: uid(), title, done: false, cards, ...extra });

function scrum(): DocContent {
  const labels = [
    { id: uid(), name: "Feature", color: "blue" as NodeColor, description: "" },
    { id: uid(), name: "Bug", color: "pink" as NodeColor, description: "" },
    { id: uid(), name: "Chore", color: "white" as NodeColor, description: "" },
  ];
  // A sprint that runs now, with the next one planned and more in the backlog
  const sprint = { id: uid(), name: "Sprint 1", goal: "People can order and pay", state: "active" as const, startDate: today(), endDate: addDays(today(), 13) };
  const next = { id: uid(), name: "Sprint 2", goal: "", state: "planned" as const };
  const now = { sprintId: sprint.id };
  return {
    kind: "kanban",
    data: {
      labels,
      sprints: [sprint, next],
      columns: [
        column("To do", [
          card("Checkout page", { ...now, labelIds: [labels[0].id], priority: "high", points: 5, expectedHours: 8 }),
          card("Order confirmation mail", { ...now, labelIds: [labels[0].id], priority: "medium", points: 2, expectedHours: 3 }),
          card("Search for products", { sprintId: next.id, labelIds: [labels[0].id], priority: "medium", points: 3, expectedHours: 5 }),
          card("Wish list", { labelIds: [labels[0].id], priority: "low" }),
          card("Update dependencies", { labelIds: [labels[2].id], priority: "low" }),
        ]),
        column("In progress", [card("Login fails on Safari", { ...now, labelIds: [labels[1].id], priority: "urgent", points: 1, expectedHours: 2 })], { color: "blue" }),
        column("Review", [], { color: "purple" }),
        column("Done", [card("Product page", { ...now, labelIds: [labels[0].id], points: 3, expectedHours: 6, spentHours: 5 })], { done: true, color: "green" }),
      ],
    },
  };
}

function bugs(): DocContent {
  const labels = [
    { id: uid(), name: "Critical", color: "pink" as NodeColor, description: "Blocks people from working" },
    { id: uid(), name: "Major", color: "yellow" as NodeColor, description: "" },
    { id: uid(), name: "Minor", color: "white" as NodeColor, description: "" },
  ];
  const template = "**Steps to reproduce**\n1. \n\n**Expected**\n\n**Actual**\n";
  return {
    kind: "kanban",
    data: {
      labels,
      columns: [
        column("New", [card("Example: export fails for big boards", { description: template, labelIds: [labels[1].id] })]),
        column("Triaged"),
        column("Fixing", [], { color: "blue" }),
        column("Verify", [], { color: "purple" }),
        column("Closed", [], { done: true, color: "green" }),
      ],
    },
  };
}

// ---------- text ----------

const text = (markdown: string): DocContent => ({ kind: "text", data: { markdown } });

export const MEETING = `# Meeting: <topic>

**Date:**  
**Present:**  

## Agenda
1. 
2. 

## Notes

## Decisions
- 

## Action items
- [ ] <what> — <who>, <when>
`;

export const SPEC = `# <Feature name>

## Problem
What is wrong now, and for whom?

## Goal
What changes when this is done? How do we know it worked?

## Proposal
How it works, step by step.

## Out of scope
- 

## Open questions
- [ ] 
`;

export const BUILT_IN: BuiltIn[] = [
  { id: "flowchart", kind: "flow", diagram: "flowchart", name: "Flowchart", description: "Start, steps, a decision and a loop back", make: flowchart },
  { id: "swimlanes", kind: "flow", diagram: "flowchart", name: "Swimlane process", description: "A process across three roles", make: swimlanes },
  { id: "story-map", kind: "flow", diagram: "whiteboard", name: "User story map", description: "Activities across, stories below, releases as rows", make: storyMap },
  { id: "login", kind: "flow", diagram: "sequence", name: "Logging in", description: "A user, an app and a server, with replies", make: loginSequence },
  { id: "shop-components", kind: "flow", diagram: "component", name: "Web shop components", description: "Its parts, and the interfaces they provide and use", make: shopComponents },
  { id: "shop-deployment", kind: "flow", diagram: "deployment", name: "Web shop deployment", description: "A browser, a web server and a database server", make: shopDeployment },
  { id: "shop-packages", kind: "flow", diagram: "package", name: "Web shop packages", description: "Its packages, and how they import each other", make: shopPackages },
  { id: "order-objects", kind: "flow", diagram: "object", name: "An order, at one moment", description: "A customer, an order, its lines and products, with their values", make: orderObjects },
  { id: "order-communication", kind: "flow", diagram: "communication", name: "Placing an order", description: "Objects and the numbered messages between them", make: orderCommunication },
  { id: "shopping-overview", kind: "flow", diagram: "interaction", name: "Shopping, overview", description: "Log in, browse, order and pay, each a diagram of its own", make: shoppingOverview },
  { id: "login-timing", kind: "flow", diagram: "timing", name: "Logging in, in time", description: "A user, an app and a server, state by state", make: loginTiming },
  { id: "order-states", kind: "flow", diagram: "state", name: "Order states", description: "From new to delivered, or cancelled", make: orderStates },
  { id: "retro", kind: "flow", diagram: "whiteboard", name: "Retrospective", description: "Went well, to improve, actions", make: retrospective },
  { id: "org-chart", kind: "flow", diagram: "flowchart", name: "Org chart", description: "Who reports to whom, as a tree", make: orgChart },
  { id: "timeline", kind: "flow", diagram: "whiteboard", name: "Timeline", description: "Milestones along a line", make: timeline },
  { id: "fishbone", kind: "flow", diagram: "whiteboard", name: "Fishbone", description: "Causes of a problem, by kind", make: fishbone },
  { id: "quadrant", kind: "flow", diagram: "whiteboard", name: "2×2 matrix", description: "Effort and impact, four answers", make: quadrant },
  { id: "pyramid", kind: "flow", diagram: "whiteboard", name: "Pyramid", description: "Layers narrowing to the top", make: pyramid },
  { id: "funnel", kind: "flow", diagram: "whiteboard", name: "Funnel", description: "Where people drop off, step by step", make: funnel },
  { id: "venn", kind: "flow", diagram: "whiteboard", name: "Venn diagram", description: "Three sets and what they share", make: venn },
  { id: "journey", kind: "flow", diagram: "whiteboard", name: "Customer journey", description: "Doing, thinking, feeling per stage", make: journey },
  { id: "blueprint", kind: "flow", diagram: "whiteboard", name: "Service blueprint", description: "What customers see, and what is behind it", make: serviceBlueprint },
  { id: "layers", kind: "flow", diagram: "whiteboard", name: "Layered architecture", description: "A system in layers, each using the one below", make: layers },
  { id: "shop", kind: "eer", name: "Web shop", description: "Customers, orders, order lines and products", make: shop },
  { id: "scrum", kind: "kanban", name: "Scrum board", description: "Sprints and a backlog, with labels and priorities", make: scrum },
  { id: "bugs", kind: "kanban", name: "Bug tracker", description: "From new to closed, labelled by severity", make: bugs },
  { id: "revenue", kind: "chart", name: "Monthly revenue", description: "Two years side by side, month by month", make: revenueChart },
  { id: "visitors", kind: "chart", name: "Where visitors come from", description: "One whole split into its parts", make: visitorsChart },
  { id: "time-report", kind: "report", name: "Time report", description: "Totals, a chart per day, per person and category, each session", make: timeReport },
  { id: "timesheet", kind: "report", name: "Weekly timesheet", description: "The week per person and per card", make: timesheet },
  { id: "sprint-report", kind: "report", name: "Sprint report", description: "Burn-down and burn-up of the active sprint, and the time per person", make: () => sprintReport() },
  { id: "sprint-review", kind: "report", name: "Sprint review", description: "The Increment, what goes back to the backlog, the burn-up", make: () => sprintReview() },
  { id: "flow-report", kind: "report", name: "Flow", description: "Velocity, cumulative flow and cycle times of a kanban board", make: flowReport },
  { id: "budget", kind: "report", name: "Budget", description: "Hours against a budget, by category and person", make: budgetReport },
  { id: "meeting", kind: "text", name: "Meeting notes", description: "Agenda, notes, decisions, action items", make: () => text(MEETING) },
  { id: "spec", kind: "text", name: "Feature spec", description: "Problem, goal, proposal, open questions", make: () => text(SPEC) },
];

// ---------- reports ----------

function timeReport(): DocContent {
  return {
    kind: "report",
    data: {
      period: { kind: "preset", preset: "thisWeek" },
      blocks: [
        { type: "time", id: uid(), title: "", view: "totals", groupBy: "person", filters: {} },
        { type: "time", id: uid(), title: "", view: "chart", groupBy: "person", filters: {} },
        { type: "time", id: uid(), title: "", view: "summary", groupBy: "person", subBy: "category", filters: {} },
        { type: "time", id: uid(), title: "", view: "summary", groupBy: "category", subBy: "person", filters: {} },
        { type: "time", id: uid(), title: "", view: "detailed", groupBy: "person", filters: {} },
      ],
    },
  };
}

function timesheet(): DocContent {
  return {
    kind: "report",
    data: {
      period: { kind: "preset", preset: "thisWeek" },
      blocks: [
        { type: "time", id: uid(), title: "", view: "weekly", groupBy: "person", filters: {} },
        { type: "time", id: uid(), title: "Week per card or activity", view: "weekly", groupBy: "card", filters: {} },
      ],
    },
  };
}

function budgetReport(): DocContent {
  return {
    kind: "report",
    data: {
      period: { kind: "preset", preset: "thisMonth" },
      blocks: [
        { type: "text", id: uid(), markdown: "# Budget\n\nWhat this budget is for, and who keeps an eye on it." },
        { type: "budget", id: uid(), title: "Hours in all", hours: 80, filters: {}, splitBy: "category" },
        { type: "time", id: uid(), title: "This month per person", view: "summary", groupBy: "person", subBy: "category", filters: {} },
      ],
    },
  };
}

/**
 * A sprint report: its burn-down and burn-up, and the time per person. Of the
 * active sprint of the project's first kanban board, unless a board and a sprint
 * are given (from a kanban board's Summary): then its time too, over its dates.
 */
export function sprintReport(of?: { board: string; sprint: { id: string; name: string; startDate?: string; endDate?: string } }): DocContent {
  const s = of?.sprint;
  const day = (d: string, after = 0) => {
    const [y, m, n] = d.split("-").map(Number);
    return new Date(y, m - 1, n + after).getTime();
  };
  return {
    kind: "report",
    data: {
      period: s?.startDate && s.endDate ? { kind: "range", from: day(s.startDate), to: day(s.endDate, 1) } : { kind: "preset", preset: "thisMonth" },
      blocks: [
        { type: "text", id: uid(), markdown: `# ${s ? s.name : "Sprint report"}\n\nThe sprint's goal, and what stood out.` },
        { type: "burn", id: uid(), title: "", chart: "down", board: of?.board ?? null, sprint: s?.id ?? null },
        { type: "burn", id: uid(), title: "", chart: "up", board: of?.board ?? null, sprint: s?.id ?? null },
        { type: "time", id: uid(), title: "Time per person", view: "summary", groupBy: "person", subBy: "card", filters: s ? { sprint: s.id } : {} },
      ],
    },
  };
}

/**
 * A Sprint Review: what the sprint was for, the Increment (the cards done), what goes
 * back to the backlog, the burn-up and the time spent. Of a given sprint (from the
 * kanban board), else of the active one.
 */
export function sprintReview(of?: { board: string; sprint: { id: string; name: string; goal?: string; startDate?: string; endDate?: string } }): DocContent {
  const s = of?.sprint;
  const day = (d: string, after = 0) => {
    const [y, m, n] = d.split("-").map(Number);
    return new Date(y, m - 1, n + after).getTime();
  };
  const at = { board: of?.board ?? null, sprint: s?.id ?? null };
  return {
    kind: "report",
    data: {
      period: s?.startDate && s.endDate ? { kind: "range", from: day(s.startDate), to: day(s.endDate, 1) } : { kind: "preset", preset: "thisMonth" },
      blocks: [
        { type: "text", id: uid(), markdown: `# ${s ? `${s.name} review` : "Sprint review"}\n\n**Sprint Goal:** ${s?.goal || "…"}\n\nWhat the stakeholders said, and what it means for the Product Backlog.` },
        { type: "cards", id: uid(), title: "The Increment: done", show: "done", ...at },
        { type: "cards", id: uid(), title: "Not done: back to the backlog", show: "notDone", ...at },
        { type: "burn", id: uid(), title: "", chart: "up", ...at },
        { type: "velocity", id: uid(), title: "", board: of?.board ?? null },
        { type: "time", id: uid(), title: "Time per person", view: "summary", groupBy: "person", subBy: "card", filters: s ? { sprint: s.id } : {} },
      ],
    },
  };
}

/** How the work flows: velocity, cumulative flow, and cycle and lead times, over this month */
function flowReport(): DocContent {
  return {
    kind: "report",
    data: {
      period: { kind: "preset", preset: "thisMonth" },
      blocks: [
        { type: "text", id: uid(), markdown: "# Flow\n\nHow the work moves: what each sprint got done, where it piles up, and how long a card takes." },
        { type: "velocity", id: uid(), title: "" },
        { type: "flow", id: uid(), title: "", show: "cumulative" },
        { type: "flow", id: uid(), title: "", show: "cycleTime" },
      ],
    },
  };
}

// ---------- charts ----------

function revenueChart(): DocContent {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun"];
  const now = [42, 48, 51, 58, 63, 71];
  const before = [38, 40, 45, 47, 52, 55];
  return {
    kind: "chart",
    data: {
      chart: "line",
      title: "Monthly revenue (k€)",
      series: [
        { id: uid(), name: "This year" },
        { id: uid(), name: "Last year" },
      ],
      rows: months.map((label, i) => ({ id: uid(), label, values: [now[i], before[i]] })),
      yLabel: "k€",
    },
  };
}

function visitorsChart(): DocContent {
  const parts: [string, number][] = [["Search", 46], ["Direct", 24], ["Social", 17], ["Email", 9], ["Other", 4]];
  return {
    kind: "chart",
    data: {
      chart: "share",
      title: "Where visitors come from",
      series: [{ id: uid(), name: "Visitors (%)" }],
      rows: parts.map(([label, v]) => ({ id: uid(), label, values: [v] })),
    },
  };
}

// ---------- the first project of a new account ----------

const GETTING_STARTED = `# Getting started

Welcome to Flow. This project has one board of each kind to look at and change; delete
them whenever you like (they wait in the Trash for 30 days).

## Boards
- **+ next to a project** → *New board…*: pick what it is (flowchart, sequence diagram,
  class diagram, state machine, kanban, document, ...). Each kind only shows its own tools.
- A board's kind can be changed later under **…** in the top bar.

## Getting around
- **${"⌘/Ctrl"}+K** opens any board or project by name, searches inside boards, and runs commands.
- **?** shows all keyboard shortcuts.
- The sidebar has a filter, and sections for *Recent*, *Starred* (the star on a row) and the *Trash*.

## Together
- **Share** (top right) invites people to the whole project or one board, or makes a link.
- People who are on the same board see each other's cursors and changes as they happen.
- Press **C** on a board to comment on a spot.
`;

/** The project a new account starts with: a guide and one board of each main kind. */
export const WELCOME = {
  name: "Welcome to Flow",
  description: "A board of each kind to try things out. Start with **Getting started**.",
  boards: [
    { name: "Getting started", make: () => text(GETTING_STARTED) },
    ...["flowchart", "login", "scrum", "shop"].map((id) => {
      const t = BUILT_IN.find((b) => b.id === id)!;
      // A flow board gets the type its template is for
      const make = (): DocContent => {
        const c = t.make();
        return c.kind === "flow" && t.diagram ? { kind: "flow", data: { ...c.data, diagram: t.diagram } } : c;
      };
      return { name: t.name, make };
    }),
  ],
};
