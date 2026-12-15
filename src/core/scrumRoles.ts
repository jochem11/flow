// The accountabilities of a Scrum Team (Scrum Guide 2020), as Flow names them.
// A role gives no rights (that is the project role): it says who does what.

import type { ScrumRole } from "./types";

export const SCRUM_ROLES: { id: ScrumRole; label: string; short: string; title: string }[] = [
  { id: "productOwner", label: "Product Owner", short: "PO", title: "Maximizes the value of the product; owns the Product Backlog and the Product Goal" },
  { id: "scrumMaster", label: "Scrum Master", short: "SM", title: "Helps the team work by Scrum, and removes what is in its way" },
  { id: "developer", label: "Developer", short: "Dev", title: "Creates the Increment each sprint" },
];

export const scrumRole = (id: ScrumRole | null | undefined) => SCRUM_ROLES.find((r) => r.id === id);
