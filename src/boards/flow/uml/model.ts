// One model over a project's diagrams: lifelines, instances and objects are one
// of a class on a class diagram (FlowNode.modelRef). The server lists the project's
// classes with where each is used (GET /projects/{id}/classes, flow-core model.rs);
// a block's name follows its class when its board opens (modelData.ts). Pure.

import type { FlowNode, NodeKind } from "../../../core/types";
import { instanceParts, withClass } from "./umlInstance";

export interface ModelUse {
  documentId: string;
  documentName: string;
  nodeId: string;
}

export interface ModelClass {
  documentId: string;
  documentName: string;
  nodeId: string;
  name: string;
  usedIn: ModelUse[];
}

/** The blocks that can be one of a class */
export const MODELED: NodeKind[] = ["lifeline", "instance", "object"];

export const classOf = (list: ModelClass[], n: FlowNode) => (n.modelRef ? list.find((c) => c.documentId === n.modelRef!.documentId && c.nodeId === n.modelRef!.nodeId) : undefined);

/** A block's text with this class: "name : Class" (an object node is just the class) */
export const textWithClass = (n: FlowNode, className: string) => (n.kind === "object" ? className : withClass(n.text, className));

/** The class a block's text names now */
export const classNamed = (n: FlowNode) => (n.kind === "object" ? n.text.trim() : instanceParts(n.text).className);

/** The blocks whose text no longer has their class's name: their new text */
export function renamed(nodes: FlowNode[], list: ModelClass[]): { id: string; text: string }[] {
  return nodes.flatMap((n) => {
    const c = classOf(list, n);
    return c && c.name && classNamed(n) !== c.name ? [{ id: n.id, text: textWithClass(n, c.name) }] : [];
  });
}
