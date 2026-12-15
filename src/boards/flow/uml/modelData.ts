// The project's classes, as the server lists them (model.ts), kept for the open
// board: what the Class menu offers, what "Used in" shows, and the names to follow.

import { createSignal } from "solid-js";
import { get } from "../../../core/server";
import type { ModelClass } from "./model";

const [classes, setClasses] = createSignal<{ projectId: string; list: ModelClass[] } | null>(null);

/** The project's classes as last loaded (none: not loaded, or a project on this device only) */
export const classesOf = (projectId: string) => (classes()?.projectId === projectId ? classes()!.list : []);

export async function loadClasses(projectId: string): Promise<ModelClass[]> {
  try {
    const list = await get<ModelClass[]>(`/projects/${projectId}/classes`);
    setClasses({ projectId, list });
    return list;
  } catch {
    return classesOf(projectId);
  }
}
