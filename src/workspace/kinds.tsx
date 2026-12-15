import type { JSX } from "solid-js";
import type { DiagramType, DocumentKind } from "../core/types";
import { boardType, boardTypeOf, type BoardTypeId } from "./boardTypes";
import { IconChart, IconCommunication, IconEer, IconFlow, IconKanban, IconPill, IconReport, IconSection, IconText, IconTopic, UML_ICONS } from "../ui/icons";

export const KINDS: DocumentKind[] = ["flow", "text", "kanban", "eer"];

export const KIND_LABEL: Record<DocumentKind, string> = {
  flow: "Flowchart",
  text: "Document",
  kanban: "Kanban board",
  eer: "EER diagram",
  chart: "Chart",
  report: "Report",
};

const ICONS: Record<DocumentKind, () => JSX.Element> = {
  flow: IconFlow,
  text: IconText,
  kanban: IconKanban,
  eer: IconEer,
  chart: IconChart,
  report: IconReport,
};

export function KindIcon(p: { kind: DocumentKind }) {
  return <span class={`kind-icon kind-${p.kind}`}>{ICONS[p.kind]()}</span>;
}

const TYPE_ICONS: Record<BoardTypeId, () => JSX.Element> = {
  flowchart: IconFlow,
  mindmap: IconTopic,
  sequence: UML_ICONS.lifeline!,
  class: UML_ICONS.class!,
  usecase: UML_ICONS.usecase!,
  activity: UML_ICONS.bar!,
  component: UML_ICONS.component!,
  deployment: UML_ICONS.deploynode!,
  package: UML_ICONS.package!,
  object: UML_ICONS.instance!,
  communication: IconCommunication,
  interaction: UML_ICONS.interaction!,
  timing: UML_ICONS.timing!,
  state: IconPill,
  whiteboard: IconSection,
  text: IconText,
  kanban: IconKanban,
  eer: IconEer,
  chart: IconChart,
  report: IconReport,
};

/** The icon of a board type (in the colour of its kind). */
export function TypeIcon(p: { type: BoardTypeId }) {
  return <span class={`kind-icon kind-${boardType(p.type).kind} type-icon`}>{TYPE_ICONS[p.type]()}</span>;
}

/** The icon of a board, by its type (a flow board without one is a whiteboard). */
export function BoardIcon(p: { kind: DocumentKind; diagram?: DiagramType | null }) {
  return <TypeIcon type={boardTypeOf(p.kind, p.diagram).id} />;
}
