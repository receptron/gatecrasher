import type { Decision, Policy } from "./schema.js";
import { cellKey, type CellRef } from "./cell.js";

export type EffectiveDecision = Decision | "default-deny" | "unspecified";

export const decisionResolver = (policy: Policy): ((cell: CellRef) => EffectiveDecision) => {
  const explicit = new Map(policy.rules.map((rule) => [cellKey(rule), rule.decision]));
  const defaulted = new Set(policy.defaults.map((entry) => entry.role));
  return (cell) => explicit.get(cellKey(cell)) ?? (defaulted.has(cell.role) ? "default-deny" : "unspecified");
};
