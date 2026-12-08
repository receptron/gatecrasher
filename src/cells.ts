import picomatch from "picomatch";
import type { Entry, Model, Policy, Surface } from "./schema.js";
import { cellKey, type CellRef } from "./cell.js";
import { normalizePath } from "./repoPath.js";
import { directOperations, indirectOperations } from "./performed.js";
import { decisionResolver, type EffectiveDecision } from "./decision.js";

export type AffectedCell = CellRef & { decision: EffectiveDecision; entries: string[] };
export type AffectedEffect = { entity: string; action: string; entry: string; via?: string };
export type AffectedResult = {
  entries: Entry[];
  cells: AffectedCell[];
  effects: AffectedEffect[];
  uncoveredFiles: string[];
};

const entryFiles = (entry: Entry): string[] => entry.locations.map((location) => normalizePath(location.file));

const entriesTouching = (surface: Surface, changed: Set<string>): Entry[] =>
  surface.entries.filter((entry) => entryFiles(entry).some((file) => changed.has(file)));

const cellsOf = (entries: Entry[], model: Model, policy: Policy): AffectedCell[] => {
  const decide = decisionResolver(policy);
  const cells = new Map<string, AffectedCell>();
  directOperations(entries).forEach(({ entry, operation }) =>
    model.roles.forEach((role) => {
      const ref = { role: role.id, entity: operation.entity, action: operation.action };
      const key = cellKey(ref);
      const earlier = cells.get(key)?.entries ?? [];
      cells.set(key, { ...ref, decision: decide(ref), entries: [...earlier, entry.id] });
    }),
  );
  return [...cells.values()];
};

const effectsOf = (entries: Entry[]): AffectedEffect[] =>
  indirectOperations(entries).map(({ entry, operation }) => ({
    entity: operation.entity,
    action: operation.action,
    entry: entry.id,
    ...(operation.via === undefined ? {} : { via: operation.via }),
  }));

const uncovered = (surface: Surface, changed: string[]): string[] => {
  const isCandidate = picomatch(surface.include, { dot: true });
  const listed = new Set(surface.entries.flatMap(entryFiles));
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
  return {
    entries,
    cells: cellsOf(entries, model, policy),
    effects: effectsOf(entries),
    uncoveredFiles: uncovered(surface, changed),
  };
};
