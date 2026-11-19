// Kanban tickets as pages show them: the ticket keys of the project's boards
// (to know `SB-12` when it is typed), and each ticket's title and status,
// fetched a batch at a time and fetched again when its board is saved.

import { createSignal } from "solid-js";
import { onBoardSaved } from "../../core/events";
import { get } from "../../core/server";
import type { TicketRef } from "../../core/types";

export interface TicketKey {
  key: string;
  boardId: string;
  boardName: string;
}

/** A ticket id as written: `SB-12` (2 to 6 capitals and digits, starting with a letter) */
export const TICKET = /^([A-Z][A-Z0-9]{1,5})-(\d{1,6})$/;
export const keyOf = (ticket: string) => TICKET.exec(ticket)?.[1] ?? null;

// ---------- keys per project ----------

const [keys, setKeys] = createSignal<Record<string, TicketKey[]>>({});
const loadingKeys = new Set<string>();

/** The project's ticket keys (loaded the first time they are asked for) */
export function ticketKeys(projectId: string): TicketKey[] {
  const known = keys()[projectId];
  if (!known && !loadingKeys.has(projectId)) void loadKeys(projectId);
  return known ?? [];
}

export async function loadKeys(projectId: string) {
  loadingKeys.add(projectId);
  try {
    const list = await get<TicketKey[]>(`/projects/${projectId}/ticket-keys`);
    setKeys((k) => ({ ...k, [projectId]: list }));
  } catch {
    /* none then */
  } finally {
    loadingKeys.delete(projectId);
  }
}

/** Is `SB` a ticket key of one of the project's boards? */
export const isTicketKey = (projectId: string, key: string) => ticketKeys(projectId).some((k) => k.key === key);

// ---------- tickets ----------

/** undefined: not asked yet; null: no such ticket (or not visible) */
const [tickets, setTickets] = createSignal<Record<string, TicketRef | null>>({});
const id = (projectId: string, ticket: string) => `${projectId}:${ticket}`;
let wanted = new Map<string, Set<string>>();
let timer: ReturnType<typeof setTimeout> | undefined;

/** A ticket's title and status (fetched soon, with the others asked for meanwhile) */
export function ticket(projectId: string, key: string): TicketRef | null | undefined {
  const known = tickets()[id(projectId, key)];
  if (known === undefined) ask(projectId, key);
  return known;
}

function ask(projectId: string, key: string) {
  const set = wanted.get(projectId) ?? new Set<string>();
  if (set.has(key)) return;
  set.add(key);
  wanted.set(projectId, set);
  clearTimeout(timer);
  timer = setTimeout(flush, 30);
}

async function flush() {
  const batch = wanted;
  wanted = new Map();
  for (const [projectId, set] of batch) {
    const list = [...set];
    try {
      const found = await get<TicketRef[]>(`/projects/${projectId}/tickets?keys=${encodeURIComponent(list.join(","))}`);
      const byKey = new Map(found.map((t) => [t.key, t]));
      setTickets((all) => ({ ...all, ...Object.fromEntries(list.map((k) => [id(projectId, k), byKey.get(k) ?? null])) }));
    } catch {
      /* asked again next time */
    }
  }
}

// A board was saved: its tickets (and the project's keys) are fetched again
onBoardSaved((boardId) => {
  const stale = Object.entries(tickets()).filter(([, t]) => t?.boardId === boardId);
  if (stale.length) {
    setTickets((all) => {
      const next = { ...all };
      for (const [k] of stale) delete next[k];
      return next;
    });
  }
  for (const projectId of Object.keys(keys())) {
    if (keys()[projectId].some((k) => k.boardId === boardId)) void loadKeys(projectId);
  }
});
