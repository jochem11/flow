import { describe, expect, it } from "vitest";
import type { DocContent, FlowEdge, FlowNode } from "../../../core/types";
import { BUILT_IN } from "../../../templates";
import { checkDesign } from "./designChecks";

const n = (id: string, kind: FlowNode["kind"], x: number, y: number, w: number, h: number, extra: Partial<FlowNode> = {}): FlowNode => ({ id, kind, x, y, w, h, text: id, color: "white", ...extra }) as FlowNode;
const e = (from: string, to: string, extra: Partial<FlowEdge> = {}): FlowEdge => ({ id: `${from}-${to}`, from, to, ...extra });
const messages = (p: ReturnType<typeof checkDesign>) => p.map((x) => x.message);

describe("component diagrams", () => {
  it("wants an interface provided, components joined, ports on a border", () => {
    const nodes = [n("Orders", "component", 0, 0, 200, 80), n("Lonely", "component", 0, 300, 200, 80), n("API", "interface", 300, 0, 80, 60), n("p1", "port", 192, 30, 16, 16), n("p2", "port", 600, 600, 16, 16)];
    const p = messages(checkDesign(nodes, [e("Orders", "API", { pattern: "dashed" })], "component"));
    expect(p).toContain("Nothing provides “API”: join the component that does with a solid line");
    expect(p).toContain("“Lonely” provides and uses nothing: join it to the interfaces it provides or needs");
    expect(p.filter((m) => m.startsWith("A port"))).toHaveLength(1);
  });
});

describe("deployment diagrams", () => {
  it("wants what runs somewhere inside its node, and nodes with something on them", () => {
    const nodes = [n("Web", "deploynode", 0, 0, 300, 200), n("Empty", "deploynode", 400, 0, 300, 200), n("api.jar", "artifact", 20, 40, 180, 80, { parent: "Web" }), n("loose.jar", "artifact", 0, 400, 180, 80)];
    const p = messages(checkDesign(nodes, [], "deployment"));
    expect(p).toEqual(["“loose.jar” does not run on a node: put it inside the node it is deployed to", "Nothing runs on “Empty” yet"]);
  });
});

describe("package diagrams", () => {
  it("finds packages that depend on each other in a circle", () => {
    const nodes = [n("a", "package", 0, 0, 200, 100), n("b", "package", 300, 0, 200, 100), n("c", "package", 600, 0, 200, 100)];
    const p = checkDesign(nodes, [e("a", "b"), e("b", "c"), e("c", "a")], "package");
    expect(p).toHaveLength(1);
    expect(p[0].nodeIds.sort()).toEqual(["a", "b", "c"]);
    expect(p[0].message).toContain("in a circle");
  });
  it("finds two with the same name", () => {
    const nodes = [n("x", "package", 0, 0, 200, 100, { text: "shop.ui" }), n("y", "package", 300, 0, 200, 100, { text: "Shop.UI" })];
    expect(messages(checkDesign(nodes, [], "package"))).toEqual(["There are two called “Shop.UI”"]);
  });
});

describe("the architecture templates", () => {
  it("have nothing to point out", () => {
    for (const id of ["shop-components", "shop-deployment", "shop-packages", "order-objects", "order-communication", "shopping-overview", "login-timing"]) {
      const t = BUILT_IN.find((b) => b.id === id)!;
      const c = t.make() as Extract<DocContent, { kind: "flow" }>;
      expect([id, messages(checkDesign(c.data.nodes, c.data.edges, t.diagram))]).toEqual([id, []]);
    }
  });
});

describe("object and communication diagrams", () => {
  it("want a class, values with =, and links", () => {
    const a = n("a", "instance", 0, 0, 200, 100, { text: "order42\n--\ntotal 42" });
    const b = n("b", "instance", 300, 0, 200, 100, { text: "x : Customer" });
    const c = n("c", "instance", 600, 0, 200, 100, { text: "y : Product" });
    expect(messages(checkDesign([a, b, c], [e("a", "b")], "object"))).toEqual([
      "Say the class of “order42”: “order42 : Class”",
      "“order42” has a value without “=”: write “total 42 = …”",
      "“y : Product” is linked to nothing",
    ]);
  });
  it("want messages numbered without gaps", () => {
    const a = n("a", "instance", 0, 0, 200, 100, { text: ": A" });
    const b = n("b", "instance", 300, 0, 200, 100, { text: ": B" });
    const m = (seq: string) => ({ id: seq, seq, text: "go()" });
    expect(messages(checkDesign([a, b], [e("a", "b", { messages: [m("1"), m("3")] })], "communication"))).toEqual(["Message 3 comes without 2"]);
  });
});

describe("interaction overviews", () => {
  it("are checked as a flow, and want each interaction to stand for something", () => {
    const s = n("s", "start", 0, 0, 40, 40, { text: "" });
    const a = n("a", "interaction", 0, 100, 240, 64, { text: "" });
    const b = n("b", "interaction", 0, 200, 240, 64, { text: "Pay", diagramRef: { documentId: "d" } });
    const z = n("z", "interaction", 0, 300, 240, 64, { text: "Ship" });
    expect(messages(checkDesign([s, a, b, z], [e("s", "a"), e("a", "b"), e("z", "b")], "interaction"))).toEqual([
      "An interaction stands for no diagram: pick one under Diagram, or give it a name",
      "“Ship” can't be reached from the start",
    ]);
  });
});
