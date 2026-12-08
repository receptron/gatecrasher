import picomatch from "picomatch";
import type { Decision, Entry, Model, Policy, Surface } from "./schema.js";
import { cellKey, type CellRef } from "./cell.js";

export type AffectedCell = CellRef & { decision: Decision | "unspecified"; entries: string[] };
export type AffectedResult = { entries: Entry[]; cells: AffectedCell[]; uncoveredFiles: string[] };

export const normalizePath = (file: string): string => file.replaceAll("\\", "/").replace(/^\.\//, "");

const entriesTouching = (surface: Surface, changed: Set<string>): Entry[] =>
  surface.entries.filter((entry) => changed.has(normalizePath(entry.location.file)));

const cellsOf = (entries: Entry[], model: Model, policy: Policy): AffectedCell[] => {
  const decisions = new Map(policy.rules.map((rule) => [cellKey(rule), rule.decision]));
  const cells = new Map<string, AffectedCell>();
  entries.forEach((entry) =>
    entry.operations.forEach((operation) =>
      model.roles.forEach((role) => {
        const ref = { role: role.id, entity: operation.entity, action: operation.action };
        const key = cellKey(ref);
        const existing = cells.get(key);
        const decision = decisions.get(key) ?? "unspecified";
        cells.set(key, { ...ref, decision, entries: [...(existing?.entries ?? []), entry.id] });
      }),
    ),
  );
  return [...cells.values()];
};

const uncovered = (surface: Surface, changed: string[]): string[] => {
  if (surface.include.length === 0) return [];
  const isCandidate = picomatch(surface.include, { dot: true });
  const listed = new Set(surface.entries.map((entry) => normalizePath(entry.location.file)));
  return changed.filter((file) => isCandidate(file) && !listed.has(file));
};

export const affectedCells = (
  changedFiles: string[],
  model: Model,
  surface: Surface,
  policy: Policy,
): AffectedResult => {
  const changed = [...new Set(changedFiles.map(normalizePath))];
  const entries = entriesTouching(surface, new Set(changed));
  return { entries, cells: cellsOf(entries, model, policy), uncoveredFiles: uncovered(surface, changed) };
};
