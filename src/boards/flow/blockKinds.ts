// The kinds of block a board offers for a step in its flow: what a new block drawn
// out of another can be (the picker when a line is released on empty canvas), and
// what a selected block can turn into (Shape in the context bar). Taken from the
// board type's toolbar, so a state machine offers its states and an activity
// diagram its actions, under the names they have there. Pure: no state here.

import type { NodeKind } from "../../core/types";
import type { BoardType } from "../../workspace/boardTypes";
import { isConnectable } from "./store/nodes";

/** Connectable, but not a step: decoration, or a block that needs content first */
const NOT_A_STEP: NodeKind[] = ["callout", "comment", "image", "icon", "chart", "pin", "port", "activation", "destroy"];

/** Whether a block of this kind can be a step: drawn out of another, or another turned into it */
export const isStepKind = (kind: string): kind is NodeKind =>
  kind !== "select" && kind !== "line" && isConnectable(kind as NodeKind) && !NOT_A_STEP.includes(kind as NodeKind);

/** A whiteboard has every tool: its steps are the basic flowchart shapes */
const WHITEBOARD: NodeKind[] = ["box", "diamond", "pill", "start", "end"];

/** The step kinds of a board type, in its toolbar's order, with the name each has there (none: the usual one) */
export function stepKindsOf(type: BoardType): { kind: NodeKind; label?: string }[] {
  if (!type.tools) return WHITEBOARD.map((kind) => ({ kind }));
  return type.tools.flat().flatMap((t) => (isStepKind(t.tool) ? [{ kind: t.tool, label: t.label }] : []));
}
