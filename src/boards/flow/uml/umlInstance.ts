// An instance in an object or communication diagram: "name : Class" (or ": Class",
// an anonymous one), then a line `--`, then its values, one per line ("total = 42").
// Pure: reading and writing that text.

export interface InstanceParts {
  /** "order : Order" as typed */
  head: string;
  /** Before the colon: its own name (empty: anonymous) */
  name: string;
  /** After the colon: its class (empty: none said) */
  className: string;
  /** "total = 42" */
  slots: string[];
}

export function instanceParts(text: string): InstanceParts {
  const lines = text.split("\n");
  const cut = lines.findIndex((l) => l.trim() === "--");
  const head = (cut < 0 ? lines.join(" ") : lines.slice(0, cut).join(" ")).trim();
  const slots = cut < 0 ? [] : lines.slice(cut + 1).map((l) => l.trim()).filter(Boolean);
  const colon = head.indexOf(":");
  return {
    head,
    name: (colon < 0 ? head : head.slice(0, colon)).trim(),
    className: colon < 0 ? "" : head.slice(colon + 1).trim(),
    slots,
  };
}

/** The text of an instance with another class (its name and values stay) */
export function withClass(text: string, className: string): string {
  const p = instanceParts(text);
  const head = `${p.name} : ${className}`.trim();
  return p.slots.length ? `${head}\n--\n${p.slots.join("\n")}` : head;
}
