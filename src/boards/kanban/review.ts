// The Sprint Review of a sprint as a report board (the "Sprint review" template, of
// this board and that sprint): made from the Summary, or when a sprint is completed.

import type { Sprint } from "../../core/types";
import { sprintReview } from "../../templates";
import { createDocument, openDoc } from "../../workspace/workspace";

export function newSprintReview(s: Sprint) {
  const d = openDoc();
  if (!d) return;
  void createDocument(d.projectId, null, "report", {
    name: `${s.name} review`,
    content: sprintReview({ board: d.id, sprint: { id: s.id, name: s.name, goal: s.goal ?? undefined, startDate: s.startDate ?? undefined, endDate: s.endDate ?? undefined } }),
  });
}
