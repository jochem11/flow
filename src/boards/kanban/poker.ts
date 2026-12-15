// Planning poker, for refining the Product Backlog together: everyone on the board
// picks a card from the deck for the card being estimated, hidden until someone
// reveals them. What each person picked travels with their presence on the board
// (collab awareness), so nothing of it is saved; the points agreed on are.
// Pure: the rules of a round. The view is KanbanRefinement.tsx.

/** The deck: Fibonacci-like, "?" for no idea, ☕ for a break */
export const DECK = ["0", "½", "1", "2", "3", "5", "8", "13", "20", "40", "?", "☕"];

/** One person's part in planning poker */
export interface PokerState {
  cardId: string;
  /** When the round began (ms): a new round, or another card, starts over */
  round: number;
  vote?: string | null;
  /** They turned the votes over */
  revealed?: boolean;
}

/** The round everyone is in: the one begun last */
export function currentRound(states: (PokerState | null | undefined)[]): { cardId: string; round: number } | null {
  let best: PokerState | null = null;
  for (const s of states) if (s && (!best || s.round > best.round)) best = s;
  return best ? { cardId: best.cardId, round: best.round } : null;
}

/** Whether someone turned the votes of this round over */
export const isRevealed = (states: (PokerState | null | undefined)[], round: number) => states.some((s) => s?.round === round && s.revealed);

/** A card of the deck as a number (none for "?" and ☕) */
export const pointsOf = (vote: string): number | null => (vote === "½" ? 0.5 : /^\d+$/.test(vote) ? Number(vote) : null);

export interface PokerSummary {
  /** The votes that are numbers, low to high */
  numbers: number[];
  min: number | null;
  max: number | null;
  average: number | null;
  /** Everyone who voted a number picked the same */
  agreed: boolean;
  /** What to set: the most picked number (on a tie the higher one); none without numbers */
  suggestion: number | null;
}

export function summarize(votes: string[]): PokerSummary {
  const numbers = votes.map(pointsOf).filter((n): n is number => n != null).sort((a, b) => a - b);
  if (!numbers.length) return { numbers, min: null, max: null, average: null, agreed: false, suggestion: null };
  const count = new Map<number, number>();
  for (const n of numbers) count.set(n, (count.get(n) ?? 0) + 1);
  let suggestion = numbers[0];
  for (const [n, c] of count) if (c > count.get(suggestion)! || (c === count.get(suggestion)! && n > suggestion)) suggestion = n;
  const average = Math.round((numbers.reduce((s, n) => s + n, 0) / numbers.length) * 10) / 10;
  return { numbers, min: numbers[0], max: numbers[numbers.length - 1], average, agreed: count.size === 1, suggestion };
}
