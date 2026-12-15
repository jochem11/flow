import { describe, expect, it } from "vitest";
import type { KanbanCard } from "../../core/types";
import { byDate, cardsIn, epicProgress, releaseProgress } from "./roadmap";

const c = (id: string, extra: Partial<KanbanCard> = {}): KanbanCard => ({ id, title: id, description: "", labelIds: [], comments: [], timeEntries: [], ...extra });
const cards = [
  c("pay", { isEpic: true, releaseId: "r1" }),
  c("ideal", { epicId: "pay", points: 5 }),
  c("card", { epicId: "pay", points: 3, releaseId: "r2" }),
  c("search", { points: 8, releaseId: "r2" }),
  c("loose", { points: 1 }),
];
const done = (x: KanbanCard) => x.id === "ideal";

describe("epics and releases", () => {
  it("counts an epic's cards and points", () => {
    expect(epicProgress("pay", cards, done)).toEqual({ cards: 2, done: 1, points: 8, pointsDone: 5 });
  });
  it("puts a card with its epic's release unless it has its own", () => {
    expect(cardsIn("r1", cards).map((x) => x.id)).toEqual(["ideal"]);
    expect(cardsIn("r2", cards).map((x) => x.id)).toEqual(["card", "search"]);
    expect(cardsIn(null, cards).map((x) => x.id)).toEqual(["loose"]);
    expect(releaseProgress("r2", cards, done)).toEqual({ cards: 2, done: 0, points: 11, pointsDone: 0 });
  });
  it("orders releases by date, undated last", () => {
    const r = byDate([{ id: "b", name: "B" }, { id: "late", name: "2.0", date: "2027-03-01" }, { id: "soon", name: "1.0", date: "2026-12-20" }]);
    expect(r.map((x) => x.id)).toEqual(["soon", "late", "b"]);
  });
});
