// A budget of hours against what was spent: what is left, or how much over.

export interface BudgetState {
  spent: number;
  budget: number;
  /** Left (positive) or over (the amount over, positive too) */
  rest: number;
  over: boolean;
  /** Spent as a share of the budget, rounded (0 without a budget) */
  percent: number;
}

export function budgetState(spentHours: number, budgetHours: number): BudgetState {
  const budget = Math.max(0, budgetHours || 0);
  const over = budget > 0 && spentHours > budget;
  return {
    spent: spentHours,
    budget,
    rest: Math.abs(budget - spentHours),
    over,
    percent: budget ? Math.round((spentHours / budget) * 100) : 0,
  };
}
