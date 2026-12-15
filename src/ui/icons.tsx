import type { JSX } from "solid-js";
import type { EdgeCap, KanbanIcon, NodeKind } from "../core/types";
import { CAP_PATHS } from "../boards/flow/Edges";

const Svg = (p: { children: JSX.Element; size?: number }) => (
  <svg
    width={p.size ?? 18}
    height={p.size ?? 18}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    {p.children}
  </svg>
);

export const IconPointer = () => (
  <Svg>
    <path d="M5 3l14 8-6 1.5L10 19z" />
  </Svg>
);
export const IconBox = () => (
  <Svg>
    <rect x="3.5" y="6" width="17" height="12" rx="2.5" />
  </Svg>
);
export const IconDiamond = () => (
  <Svg>
    <path d="M12 3.5l8.5 8.5-8.5 8.5L3.5 12z" />
  </Svg>
);
export const IconNote = () => (
  <Svg>
    <path d="M5 4h14v11l-5 5H5z" />
    <path d="M14 20v-5h5" />
  </Svg>
);
export const IconCallout = () => (
  <Svg>
    <path d="M5 5v14" stroke-width="3" />
    <path d="M10 8h9M10 12h9M10 16h6" />
  </Svg>
);
export const IconFocal = () => (
  <Svg>
    <rect x="4" y="7" width="16" height="10" rx="2" stroke-width="2.6" />
    <path d="M12 2v2M12 20v2M2 12h0" />
  </Svg>
);
export const IconPill = () => (
  <Svg>
    <rect x="2.5" y="7.5" width="19" height="9" rx="4.5" />
  </Svg>
);
export const IconStart = () => (
  <Svg>
    <circle cx="12" cy="12" r="6.5" fill="currentColor" />
  </Svg>
);
export const IconEnd = () => (
  <Svg>
    <circle cx="12" cy="12" r="7.5" />
    <circle cx="12" cy="12" r="4" fill="currentColor" />
  </Svg>
);
export const IconSection = () => (
  <Svg>
    <rect x="3.5" y="5" width="17" height="15" rx="2" stroke-dasharray="3 2.5" />
    <path d="M6.5 8.5h6" />
  </Svg>
);
export const IconLanes = () => (
  <Svg>
    <rect x="3" y="4.5" width="18" height="15" rx="1.5" />
    <path d="M3 9h18M12 9v10.5" />
  </Svg>
);
// ---------- UML shapes (toolbar panel) ----------

export const IconUml = () => (
  <Svg>
    <circle cx="7.5" cy="6.5" r="3" />
    <rect x="13" y="3.5" width="8" height="6" rx="1" />
    <path d="M3 14.5h8M7 14.5v6M16.5 13.5l4 4-4 4-4-4z" />
  </Svg>
);
const UmlSvg = (p: { children: JSX.Element }) => <Svg size={20}>{p.children}</Svg>;

export const UML_ICONS: Partial<Record<NodeKind, () => JSX.Element>> = {
  bar: () => (
    <UmlSvg>
      <rect x="3" y="10" width="18" height="4" rx="1" fill="currentColor" />
    </UmlSvg>
  ),
  flowfinal: () => (
    <UmlSvg>
      <circle cx="12" cy="12" r="8" />
      <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
    </UmlSvg>
  ),
  object: () => (
    <UmlSvg>
      <rect x="3.5" y="7" width="17" height="10" />
    </UmlSvg>
  ),
  pin: () => (
    <UmlSvg>
      <rect x="3.5" y="7" width="13" height="10" rx="1.5" />
      <rect x="14" y="10" width="5" height="5" fill="currentColor" />
    </UmlSvg>
  ),
  sendsignal: () => (
    <UmlSvg>
      <path d="M3.5 7h13l4 5-4 5h-13z" />
    </UmlSvg>
  ),
  receivesignal: () => (
    <UmlSvg>
      <path d="M3.5 7h17v10h-17l4-5z" />
    </UmlSvg>
  ),
  timeevent: () => (
    <UmlSvg>
      <path d="M6 3.5h12L6 20.5h12z" />
    </UmlSvg>
  ),
  circle: () => (
    <UmlSvg>
      <circle cx="12" cy="12" r="7" />
      <path d="M10 15.5V8.5M14 15.5V8.5M10 12h4" />
    </UmlSvg>
  ),
  comment: () => (
    <UmlSvg>
      <path d="M4 4h12l4 4v12H4z" />
      <path d="M16 4v4h4" />
    </UmlSvg>
  ),
  actor: () => (
    <UmlSvg>
      <circle cx="12" cy="5" r="2.5" />
      <path d="M12 7.5v7M6.5 10.5h11M12 14.5l-4 6M12 14.5l4 6" />
    </UmlSvg>
  ),
  usecase: () => (
    <UmlSvg>
      <ellipse cx="12" cy="12" rx="9" ry="5.5" />
    </UmlSvg>
  ),
  boundary: () => (
    <UmlSvg>
      <rect x="3.5" y="3.5" width="17" height="17" rx="1" />
      <path d="M8 7.5h8" />
    </UmlSvg>
  ),
  class: () => (
    <UmlSvg>
      <rect x="4" y="3.5" width="16" height="17" rx="1" />
      <path d="M4 8.5h16M4 14h16" />
    </UmlSvg>
  ),
  package: () => (
    <UmlSvg>
      <path d="M3.5 8.5V5h7v3.5M3.5 8.5h17v11h-17z" />
    </UmlSvg>
  ),
  component: () => (
    <UmlSvg>
      <rect x="5" y="4" width="15" height="16" rx="1.5" />
      <rect x="2.5" y="7.5" width="5" height="3" />
      <rect x="2.5" y="13.5" width="5" height="3" />
    </UmlSvg>
  ),
  interface: () => (
    <UmlSvg>
      <circle cx="16" cy="12" r="4.5" />
      <path d="M2.5 12h9" />
    </UmlSvg>
  ),
  port: () => (
    <UmlSvg>
      <rect x="4" y="4" width="13" height="16" rx="1" />
      <rect x="14.5" y="9.5" width="5" height="5" fill="currentColor" />
    </UmlSvg>
  ),
  deploynode: () => (
    <UmlSvg>
      <path d="M3.5 8.5h13v12h-13z" />
      <path d="M3.5 8.5l4-4h13l-4 4M20.5 4.5v12l-4 4" />
    </UmlSvg>
  ),
  artifact: () => (
    <UmlSvg>
      <path d="M6 3h9l4 4v14H6z" />
      <path d="M15 3v4h4" />
    </UmlSvg>
  ),
  instance: () => (
    <UmlSvg>
      <rect x="3.5" y="5" width="17" height="14" rx="1" />
      <path d="M7 10h10M3.5 13h17" />
    </UmlSvg>
  ),
  lifeline: () => (
    <UmlSvg>
      <rect x="6" y="2.5" width="12" height="6" rx="1" />
      <path d="M12 8.5v13" stroke-dasharray="2 2" />
    </UmlSvg>
  ),
  activation: () => (
    <UmlSvg>
      <path d="M12 2v4M12 18v4" stroke-dasharray="2 2" />
      <rect x="9.5" y="6" width="5" height="12" />
    </UmlSvg>
  ),
  fragment: () => (
    <UmlSvg>
      <rect x="3" y="4" width="18" height="16" rx="1" />
      <path d="M3 9h6l2-2V4" />
    </UmlSvg>
  ),
  interaction: () => (
    <UmlSvg>
      <rect x="3" y="4" width="18" height="16" rx="1" />
      <path d="M3 9h6l2-2V4" />
      <path d="M8 14.5h8" />
    </UmlSvg>
  ),
  timing: () => (
    <UmlSvg>
      <rect x="3" y="4" width="18" height="16" rx="1" />
      <path d="M3 12h18" />
      <path d="M6 9.5h4v-3h5v3h3M6 17.5h6v-3h6" />
    </UmlSvg>
  ),
  destroy: () => (
    <UmlSvg>
      <path d="M6 6l12 12M18 6L6 18" stroke-width="2.4" />
    </UmlSvg>
  ),
};

export const IconPeople = () => (
  <Svg size={16}>
    <circle cx="9" cy="8" r="3.2" />
    <path d="M3 19c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5" />
    <path d="M16 5.2a3 3 0 0 1 0 5.6M18 13.8c2 .6 3 2.4 3 5.2" />
  </Svg>
);
export const IconLine = () => (
  <Svg>
    <path d="M5 19L18 6" />
    <path d="M11 6h7v7" />
  </Svg>
);
export const IconCurved = () => (
  <Svg size={16}>
    <path d="M4 19C12 19 12 5 20 5" />
  </Svg>
);
export const IconStraight = () => (
  <Svg size={16}>
    <path d="M4 19L20 5" />
  </Svg>
);
export const IconElbow = () => (
  <Svg size={16}>
    <path d="M4 19h8V5h8" />
  </Svg>
);
/** What sits at one end of a connector: nothing, an arrowhead or a dot. */
export const IconCap = (p: { cap: EdgeCap; side: "start" | "end" }) => (
  <Svg size={16}>
    <g transform={p.side === "start" ? "rotate(180 12 12)" : undefined}>
      <path d="M3 12h17" />
      {p.cap === "dot" && <circle cx="18" cy="12" r="3" fill="currentColor" />}
      {p.cap !== "dot" && p.cap !== "none" && (
        <path
          d={CAP_PATHS[p.cap]}
          transform="translate(21 12) scale(0.75)"
          stroke-width="2.2"
          fill={p.cap === "arrow" || p.cap === "diamond" ? "currentColor" : p.cap === "open" ? "none" : "var(--panel)"}
        />
      )}
    </g>
  </Svg>
);
/** Small texts at both ends of a line, like "1" and "0..*". */
export const IconEndLabels = () => (
  <Svg size={16}>
    <path d="M3 15h18" />
    <path d="M4.5 6.5l1.5-1v6" />
    <path d="M15 11V7.5a1.5 1.5 0 013 0V11M18 9h3" />
  </Svg>
);
export const IconPattern = (p: { pattern: "solid" | "dashed" | "dotted" }) => (
  <Svg size={16}>
    <path
      d="M3 12h18"
      stroke-width={p.pattern === "dotted" ? 2.6 : 1.8}
      stroke-dasharray={p.pattern === "dashed" ? "4.5 3.5" : p.pattern === "dotted" ? "0 4.5" : undefined}
    />
  </Svg>
);
/** A line with a block of text on it, above it or below it. */
export const IconLabelSide = (p: { side: "on" | "above" | "below" }) => (
  <Svg size={16}>
    <path d="M2 14h20" />
    <rect x="7" y={p.side === "above" ? 4 : p.side === "below" ? 17 : 12.5} width="10" height="3" rx="1" fill="currentColor" />
  </Svg>
);
export const IconUndo = () => (
  <Svg>
    <path d="M9 14L4 9l5-5" />
    <path d="M4 9h10a6 6 0 010 12h-3" />
  </Svg>
);
export const IconRedo = () => (
  <Svg>
    <path d="M15 14l5-5-5-5" />
    <path d="M20 9H10a6 6 0 000 12h3" />
  </Svg>
);
export const IconLayout = () => (
  <Svg>
    <rect x="9" y="3" width="6" height="5" rx="1" />
    <rect x="3" y="16" width="6" height="5" rx="1" />
    <rect x="15" y="16" width="6" height="5" rx="1" />
    <path d="M12 8v4M6 16v-2h12v2" />
  </Svg>
);
export const IconExport = () => (
  <Svg>
    <path d="M12 15V3M7 8l5-5 5 5" />
    <path d="M5 13v6a2 2 0 002 2h10a2 2 0 002-2v-6" />
  </Svg>
);
/** An arrow into a tray: the opposite of IconExport */
export const IconImport = () => (
  <Svg>
    <path d="M12 3v12M7 10l5 5 5-5" />
    <path d="M5 13v6a2 2 0 002 2h10a2 2 0 002-2v-6" />
  </Svg>
);
export const IconTrash = () => (
  <Svg size={16}>
    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
  </Svg>
);
export const IconRename = () => (
  <Svg size={16}>
    <path d="M15 5l4 4M4 20l1-5L16 4l4 4L9 19l-5 1z" />
  </Svg>
);
export const IconLock = () => (
  <Svg size={16}>
    <rect x="5" y="11" width="14" height="9" rx="2" />
    <path d="M8 11V8a4 4 0 018 0v3" />
  </Svg>
);
export const IconUnlock = () => (
  <Svg size={16}>
    <rect x="5" y="11" width="14" height="9" rx="2" />
    <path d="M8 11V8a4 4 0 017.5-2" />
  </Svg>
);
/** Lines up on a side or the middle; `to` sets which */
export const IconAlign = (p: { to: "left" | "center" | "right" | "top" | "middle" | "bottom" }) => {
  const d: Record<typeof p.to, string> = {
    left: "M4 3v18M8 7h10M8 14h6",
    center: "M12 3v18M6 7h12M9 14h6",
    right: "M20 3v18M6 7h10M10 14h6",
    top: "M3 4h18M7 8v10M14 8v6",
    middle: "M3 12h18M7 6v12M14 9v6",
    bottom: "M3 20h18M7 6v10M14 10v6",
  };
  return (
    <Svg size={16}>
      <path d={d[p.to]} />
    </Svg>
  );
};
export const IconDistribute = (p: { axis: "x" | "y" }) => (
  <Svg size={16}>
    <path d={p.axis === "x" ? "M4 4v16M20 4v16M10 8v8M14 8v8" : "M4 4h16M4 20h16M8 10h8M8 14h8"} />
  </Svg>
);
export const IconCalendar = () => (
  <Svg size={14}>
    <rect x="4" y="5" width="16" height="15" rx="2" />
    <path d="M4 10h16M9 3v4M15 3v4" />
  </Svg>
);
export const IconBlocked = () => (
  <Svg size={14}>
    <circle cx="12" cy="12" r="8" />
    <path d="M6.5 17.5l11-11" />
  </Svg>
);
/** Priority as signal bars (urgent: an exclamation mark) */
export const IconPriority = (p: { level: "urgent" | "high" | "medium" | "low" }) => (
  <Svg size={14}>
    {p.level === "urgent" ? (
      <>
        <rect x="4" y="4" width="16" height="16" rx="4" />
        <path d="M12 8v5M12 16v.5" />
      </>
    ) : (
      <>
        <path d="M6 18v-3" opacity={1} />
        <path d="M12 18v-7" opacity={p.level === "low" ? 0.3 : 1} />
        <path d="M18 18V7" opacity={p.level === "high" ? 1 : 0.3} />
      </>
    )}
  </Svg>
);
export const IconList = () => (
  <Svg size={16}>
    <path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />
  </Svg>
);
export const IconBacklog = () => (
  <Svg size={16}>
    <rect x="4" y="4" width="16" height="5" rx="1.5" />
    <path d="M4 13.5h16M4 18.5h10" />
  </Svg>
);
/** The roadmap: milestones on a line */
export const IconRoadmap = () => (
  <Svg size={16}>
    <path d="M3 12h18" />
    <path d="M7 12V7M14 12V5M19 12V8" />
    <circle cx="7" cy="6" r="1.4" />
    <circle cx="14" cy="4" r="1.4" />
    <circle cx="19" cy="7" r="1.4" />
  </Svg>
);
/** Refinement: playing cards (planning poker) */
export const IconPoker = () => (
  <Svg size={16}>
    <rect x="3.5" y="6" width="10" height="14" rx="1.6" transform="rotate(-10 8.5 13)" />
    <rect x="10.5" y="4" width="10" height="14" rx="1.6" transform="rotate(8 15.5 11)" />
  </Svg>
);
/** Sprint Planning: from the list into the sprint */
export const IconPlanning = () => (
  <Svg size={16}>
    <path d="M3 6h7M3 11h7M3 16h5" />
    <path d="M13 11h7M17 7.5l3.5 3.5-3.5 3.5" />
  </Svg>
);
/** The Daily Scrum: a day on the calendar */
export const IconDaily = () => (
  <Svg size={16}>
    <rect x="4" y="5" width="16" height="15" rx="2" />
    <path d="M8 3v4M16 3v4M4 10h16" />
    <circle cx="12" cy="15" r="1.6" />
  </Svg>
);
export const IconSummary = () => (
  <Svg size={16}>
    <path d="M4 20V10M10 20V4M16 20v-7M21 20H3" />
  </Svg>
);
export const IconWiki = () => (
  <Svg size={16}>
    <path d="M4 5.5A1.5 1.5 0 015.5 4H10a2 2 0 012 2v14a1.5 1.5 0 00-1.5-1.5h-5A1.5 1.5 0 014 17z" />
    <path d="M20 5.5A1.5 1.5 0 0018.5 4H14a2 2 0 00-2 2v14a1.5 1.5 0 011.5-1.5h5a1.5 1.5 0 001.5-1.5z" />
  </Svg>
);
export const IconPage = () => (
  <Svg size={16}>
    <path d="M7 3h7l5 5v12a1 1 0 01-1 1H7a1 1 0 01-1-1V4a1 1 0 011-1z" />
    <path d="M14 3v5h5M9 13h6M9 17h4" />
  </Svg>
);
export const IconFilter = () => (
  <Svg size={14}>
    <path d="M4 5h16l-6 7.5V19l-4 2v-8.5z" />
  </Svg>
);
export const IconHome = () => (
  <Svg size={16}>
    <path d="M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-5h4v5" />
  </Svg>
);
export const IconTimeline = () => (
  <Svg size={16}>
    <path d="M4 4v16M8 7h7M11 12h8M7 17h6" />
  </Svg>
);
export const IconImage = () => (
  <Svg>
    <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
    <circle cx="9" cy="10" r="1.6" />
    <path d="M20.5 16l-5-5-9 8.5" />
  </Svg>
);
export const IconStar = () => (
  <Svg>
    <path d="M12 3.5l2.6 5.3 5.9.9-4.25 4.1 1 5.8L12 16.9l-5.25 2.7 1-5.8L3.5 9.7l5.9-.9z" />
  </Svg>
);
export const IconTopic = () => (
  <Svg>
    <rect x="2.5" y="9.5" width="8" height="5" rx="2.5" />
    <rect x="15.5" y="3.5" width="6" height="4" rx="2" />
    <rect x="15.5" y="16.5" width="6" height="4" rx="2" />
    <path d="M10.5 12c3 0 2-6.5 5-6.5M10.5 12c3 0 2 6.5 5 6.5" />
  </Svg>
);
export const IconCopy = () => (
  <Svg size={16}>
    <rect x="8" y="8" width="12" height="12" rx="2" />
    <path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2" />
  </Svg>
);
export const IconChevron = () => (
  <Svg size={14}>
    <path d="M6 9l6 6 6-6" />
  </Svg>
);
export const IconPlus = () => (
  <Svg size={16}>
    <path d="M12 5v14M5 12h14" />
  </Svg>
);
export const IconMinus = () => (
  <Svg size={16}>
    <path d="M5 12h14" />
  </Svg>
);
export const IconFit = () => (
  <Svg size={16}>
    <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
  </Svg>
);
export const IconLabel = () => (
  <Svg size={16}>
    <path d="M4 7V5h16v2M12 5v14M9 19h6" />
  </Svg>
);

// ---------- sidebar & document kinds ----------

export const IconChevronRight = () => (
  <Svg size={14}>
    <path d="M9 6l6 6-6 6" />
  </Svg>
);
export const IconFolder = () => (
  <Svg size={16}>
    <path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
  </Svg>
);
export const IconProject = () => (
  <Svg size={16}>
    <rect x="3" y="4" width="18" height="16" rx="3" />
    <path d="M3 9h18" />
  </Svg>
);
export const IconFlow = () => (
  <Svg size={16}>
    <rect x="3" y="3" width="7" height="5" rx="1.5" />
    <rect x="14" y="16" width="7" height="5" rx="1.5" />
    <path d="M6.5 8v5.5a2 2 0 002 2H14" />
  </Svg>
);
export const IconText = () => (
  <Svg size={16}>
    <path d="M6 3h8l4 4v14H6z" />
    <path d="M14 3v4h4M9 12h6M9 16h6" />
  </Svg>
);
export const IconKanban = () => (
  <Svg size={16}>
    <rect x="3" y="4" width="5" height="16" rx="1.5" />
    <rect x="10" y="4" width="5" height="10" rx="1.5" />
    <rect x="17" y="4" width="4" height="13" rx="1.5" />
  </Svg>
);
export const IconEer = () => (
  <Svg size={16}>
    <rect x="3" y="4" width="8" height="10" rx="1.5" />
    <path d="M3 8h8" />
    <rect x="15" y="10" width="6" height="10" rx="1.5" />
    <path d="M15 14h6M11 9h2v6h2" />
  </Svg>
);
export const IconChart = () => (
  <Svg size={16}>
    <path d="M4 20V10M10 20V4M16 20v-7M21 20H3" />
  </Svg>
);
export const IconNewFolder = () => (
  <Svg size={16}>
    <path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
    <path d="M12 10v6M9 13h6" />
  </Svg>
);

// ---------- kanban ----------

export const IconBell = () => (
  <Svg>
    <path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z" />
    <path d="M10 20a2 2 0 0 0 4 0" />
  </Svg>
);
export const IconMenu = () => (
  <Svg size={18}>
    <path d="M4 7h16M4 12h16M4 17h16" />
  </Svg>
);
export const IconMore = () => (
  <Svg size={16}>
    <circle cx="5" cy="12" r="1.2" />
    <circle cx="12" cy="12" r="1.2" />
    <circle cx="19" cy="12" r="1.2" />
  </Svg>
);
export const IconClock = () => (
  <Svg size={13}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </Svg>
);
export const IconComment = () => (
  <Svg size={13}>
    <path d="M4 5h16v11H9l-5 4z" />
  </Svg>
);
export const IconSubtasks = () => (
  <Svg size={13}>
    <path d="M5 4v12a2 2 0 002 2h4M5 9h6" />
    <rect x="13" y="6" width="7" height="6" rx="1.5" />
    <rect x="13" y="15" width="7" height="6" rx="1.5" />
  </Svg>
);
export const IconChecklist = () => (
  <Svg size={13}>
    <path d="M4 7l2 2 3-3M4 15l2 2 3-3M12 8h8M12 16h8" />
  </Svg>
);
export const IconClose = () => (
  <Svg size={16}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Svg>
);

/** Drawings for the `KanbanIcon` values from Rust; adding a variant there makes TypeScript ask for one here. */
export const KANBAN_ICONS: Record<KanbanIcon, { label: string; icon: () => JSX.Element }> = {
  bug: {
    label: "Bug",
    icon: () => (
      <Svg size={14}>
        <rect x="7" y="7" width="10" height="13" rx="5" />
        <path d="M12 11v9M7 12H3M21 12h-4M7 17l-3 2M17 17l3 2M8 8L5 5M16 8l3-3M9.5 7a2.5 2.5 0 015 0" />
      </Svg>
    ),
  },
  feature: {
    label: "Feature",
    icon: () => (
      <Svg size={14}>
        <path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6-5.3-3-5.3 3 1.2-6L3.4 9.3l6-.7z" />
      </Svg>
    ),
  },
  idea: {
    label: "Idea",
    icon: () => (
      <Svg size={14}>
        <path d="M9 18h6M10 21h4M12 3a6 6 0 00-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0012 3z" />
      </Svg>
    ),
  },
  design: {
    label: "Design",
    icon: () => (
      <Svg size={14}>
        <path d="M12 3a9 9 0 100 18c1 0 1.5-.8 1.5-1.6 0-1-.8-1.4-.8-2.4 0-1 .8-1.5 1.8-1.5H17a4 4 0 004-4c0-4.7-4-8.5-9-8.5z" />
        <circle cx="7.5" cy="11" r="1" />
        <circle cx="10.5" cy="7" r="1" />
        <circle cx="15" cy="7.5" r="1" />
      </Svg>
    ),
  },
  research: {
    label: "Research",
    icon: () => (
      <Svg size={14}>
        <circle cx="10.5" cy="10.5" r="6.5" />
        <path d="M15.5 15.5L21 21" />
      </Svg>
    ),
  },
  docs: {
    label: "Docs",
    icon: () => (
      <Svg size={14}>
        <path d="M4 5a2 2 0 012-2h5v18H6a2 2 0 01-2-2zM20 5a2 2 0 00-2-2h-5v18h5a2 2 0 002-2z" />
      </Svg>
    ),
  },
  test: {
    label: "Test",
    icon: () => (
      <Svg size={14}>
        <path d="M9 3h6M10 3v6L4.5 18.5A1.7 1.7 0 006 21h12a1.7 1.7 0 001.5-2.5L14 9V3M7 15h10" />
      </Svg>
    ),
  },
  deploy: {
    label: "Deploy",
    icon: () => (
      <Svg size={14}>
        <path d="M12 15l-3-3c1.5-5 5-8.5 11-9-0.5 6-4 9.5-9 11zM9 12H5l2-4h4M12 15v4l4-2v-4M5.5 16.5C4 18 4 20 4 20s2 0 3.5-1.5" />
      </Svg>
    ),
  },
  star: {
    label: "Important",
    icon: () => (
      <Svg size={14}>
        <path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l2.8 2.8M16.2 16.2L19 19M5 19l2.8-2.8M16.2 7.8L19 5" />
      </Svg>
    ),
  },
  flag: {
    label: "Flag",
    icon: () => (
      <Svg size={14}>
        <path d="M5 21V4M5 4h11l-2 4 2 4H5" />
      </Svg>
    ),
  },  rocket: {
    label: "Launch",
    icon: () => (
      <Svg size={14}>
        <path d="M12 15l-3-3c.5-4 3-7.5 8-9 1.5 5-1 8.5-5 12zM9 12l-4 1 2-4.5M12 15l-1 4 4.5-2M5 19l2.5-2.5" />
        <circle cx="14.5" cy="8.5" r="1.2" />
      </Svg>
    ),
  },
  bolt: {
    label: "Quick",
    icon: () => (
      <Svg size={14}>
        <path d="M13 3L5 14h6l-1 7 8-11h-6z" />
      </Svg>
    ),
  },
  heart: {
    label: "Favourite",
    icon: () => (
      <Svg size={14}>
        <path d="M12 20s-7-4.3-7-9.5A4 4 0 0112 8a4 4 0 017 2.5C19 15.7 12 20 12 20z" />
      </Svg>
    ),
  },
  lock: {
    label: "Security",
    icon: () => (
      <Svg size={14}>
        <rect x="5" y="11" width="14" height="9" rx="2" />
        <path d="M8 11V8a4 4 0 018 0v3" />
      </Svg>
    ),
  },
  chat: {
    label: "Discussion",
    icon: () => (
      <Svg size={14}>
        <path d="M5 5h14a1 1 0 011 1v9a1 1 0 01-1 1h-7l-4 4v-4H5a1 1 0 01-1-1V6a1 1 0 011-1z" />
      </Svg>
    ),
  },
  mail: {
    label: "Mail",
    icon: () => (
      <Svg size={14}>
        <rect x="3" y="6" width="18" height="12" rx="2" />
        <path d="M3.5 7.5l8.5 6 8.5-6" />
      </Svg>
    ),
  },
  calendar: {
    label: "Planning",
    icon: () => (
      <Svg size={14}>
        <rect x="4" y="5" width="16" height="15" rx="2" />
        <path d="M4 10h16M8 3v4M16 3v4" />
      </Svg>
    ),
  },
  clock: {
    label: "Time",
    icon: () => (
      <Svg size={14}>
        <circle cx="12" cy="12" r="8.5" />
        <path d="M12 7.5V12l3 2" />
      </Svg>
    ),
  },
  person: {
    label: "Person",
    icon: () => (
      <Svg size={14}>
        <circle cx="12" cy="8" r="3.5" />
        <path d="M5 20a7 7 0 0114 0" />
      </Svg>
    ),
  },
  team: {
    label: "Team",
    icon: () => (
      <Svg size={14}>
        <circle cx="9" cy="9" r="3" />
        <path d="M3 19a6 6 0 0112 0M16 6.2a3 3 0 010 5.6M17.5 14.5A5.5 5.5 0 0121 19" />
      </Svg>
    ),
  },
  cart: {
    label: "Shop",
    icon: () => (
      <Svg size={14}>
        <path d="M3 4h2.5l2 10h9.5l2-7H7" />
        <circle cx="9" cy="18.5" r="1.3" />
        <circle cx="16" cy="18.5" r="1.3" />
      </Svg>
    ),
  },
  money: {
    label: "Money",
    icon: () => (
      <Svg size={14}>
        <circle cx="12" cy="12" r="8.5" />
        <path d="M14.5 9.2c-.5-.8-1.4-1.2-2.5-1.2-1.5 0-2.5.8-2.5 2s1 1.7 2.5 2 2.5.8 2.5 2-1 2-2.5 2c-1.1 0-2-.4-2.5-1.2M12 6.5V8M12 16v1.5" />
      </Svg>
    ),
  },
  chart: {
    label: "Numbers",
    icon: () => (
      <Svg size={14}>
        <path d="M4 20V10M10 20V4M16 20v-7M21 20H3" />
      </Svg>
    ),
  },
  tool: {
    label: "Maintenance",
    icon: () => (
      <Svg size={14}>
        <path d="M14.5 6.5a4 4 0 00-5.2 5.2L4 17l3 3 5.3-5.3a4 4 0 005.2-5.2l-2.5 2.5-2-2z" />
      </Svg>
    ),
  },
  database: {
    label: "Data",
    icon: () => (
      <Svg size={14}>
        <ellipse cx="12" cy="6.5" rx="7" ry="3" />
        <path d="M5 6.5v11c0 1.7 3.1 3 7 3s7-1.3 7-3v-11M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3" />
      </Svg>
    ),
  },
  cloud: {
    label: "Cloud",
    icon: () => (
      <Svg size={14}>
        <path d="M7 18a4 4 0 01-.5-8A5.5 5.5 0 0117 8.5a4.5 4.5 0 01.5 9.5z" />
      </Svg>
    ),
  },
  phone: {
    label: "Mobile",
    icon: () => (
      <Svg size={14}>
        <rect x="7" y="3" width="10" height="18" rx="2" />
        <path d="M11 17.5h2" />
      </Svg>
    ),
  },
  globe: {
    label: "Web",
    icon: () => (
      <Svg size={14}>
        <circle cx="12" cy="12" r="8.5" />
        <path d="M3.5 12h17M12 3.5c2.5 2.5 3.5 5.3 3.5 8.5s-1 6-3.5 8.5c-2.5-2.5-3.5-5.3-3.5-8.5s1-6 3.5-8.5z" />
      </Svg>
    ),
  },
  home: {
    label: "Home",
    icon: () => (
      <Svg size={14}>
        <path d="M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-5h4v5" />
      </Svg>
    ),
  },
  check: {
    label: "Approved",
    icon: () => (
      <Svg size={14}>
        <circle cx="12" cy="12" r="8.5" />
        <path d="M8 12.5l3 3 5-6" />
      </Svg>
    ),
  },
};

export const KANBAN_ICON_KEYS = Object.keys(KANBAN_ICONS) as KanbanIcon[];

export const IconCheck = () => (
  <Svg size={14}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Svg>
);

export const IconPlay = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M7 4.5v15l12.5-7.5z" fill="currentColor" />
  </svg>
);
export const IconStop = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true">
    <rect x="5.5" y="5.5" width="13" height="13" rx="2" fill="currentColor" />
  </svg>
);
/** A report board: a page with a heading and bars */
export const IconReport = () => (
  <Svg size={16}>
    <rect x="4" y="3" width="16" height="18" rx="2" />
    <path d="M8 8h8M8 17v-3M12 17v-5M16 17v-2" />
  </Svg>
);
export const IconArrowUp = () => (
  <Svg size={16}>
    <path d="M12 19V5M6 11l6-6 6 6" />
  </Svg>
);
export const IconArrowDown = () => (
  <Svg size={16}>
    <path d="M12 5v14M6 13l6 6 6-6" />
  </Svg>
);

/** A communication diagram: two objects, a link and a message arrow along it */
export const IconCommunication = () => (
  <UmlSvg>
    <rect x="2.5" y="4" width="7" height="5" rx="1" />
    <rect x="14.5" y="15" width="7" height="5" rx="1" />
    <path d="M6 9v8.5h8.5M12 13.5l2.5-2.5M12 11h2.5v2.5" />
  </UmlSvg>
);

/** Messages along a link: a line with a small arrow and text beside it */
export const IconMessages = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M3 18h18" />
    <path d="M5 10h8M10.5 7.5 13 10l-2.5 2.5" />
    <path d="M16 8h4M16 11h3" />
  </svg>
);
