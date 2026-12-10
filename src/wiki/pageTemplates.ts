// What a new page can start with: blank, or one of these (the meeting notes and
// feature spec are the document templates' own).

import type { DocContent } from "../core/types";
import { MEETING, SPEC } from "../templates";

const DECISION = `# Decision: <what was decided>

**Status:** proposed  
**Decided by:**  
**Date:**  

## Context
What is the situation, and why does it need a decision?

## Options
1. **<option>**: pros, cons
2. **<option>**: pros, cons

## Decision
What we chose, and why.

## Consequences
What changes because of it; what to watch.
`;

const HOWTO = `# How to <do the thing>

What this is for, in one sentence.

## Before you start
- 

## Steps
1. 
2. 
3. 

## If something goes wrong
- 
`;

const REQUIREMENTS = `# Requirements: <feature>

**Owner:**  
**Status:** draft  

## Goal
What should be possible when this is done?

## User stories
| As a | I want to | so that |
| --- | --- | --- |
|  |  |  |

## Requirements
- [ ] 
- [ ] 

## Out of scope
- 

## Open questions
- 
`;

export interface PageTemplate {
  id: string;
  name: string;
  description: string;
  /** None: a blank page */
  content?: DocContent;
}

const text = (markdown: string): DocContent => ({ kind: "text", data: { markdown } });

export const PAGE_TEMPLATES: PageTemplate[] = [
  { id: "blank", name: "Blank page", description: "Start from nothing" },
  { id: "meeting", name: "Meeting notes", description: "Agenda, notes, decisions, action items", content: text(MEETING) },
  { id: "spec", name: "Feature spec", description: "Problem, goal, proposal, open questions", content: text(SPEC) },
  { id: "decision", name: "Decision", description: "Context, options, what was chosen and why", content: text(DECISION) },
  { id: "howto", name: "How-to", description: "Steps to do something, and what to do if it goes wrong", content: text(HOWTO) },
  { id: "requirements", name: "Requirements", description: "Goal, user stories, requirements, open questions", content: text(REQUIREMENTS) },
];

/** A template's name for the new page ("Meeting notes"; a blank page: "Untitled page") */
export const startOf = (t: PageTemplate) => (t.content ? { name: t.name, content: t.content } : undefined);
