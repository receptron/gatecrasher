import type { Entry, Operation } from "./schema.js";

export type PerformedOperation = { entry: Entry; operation: Operation };

const PLATFORM_KINDS: ReadonlySet<Entry["kind"]> = new Set(["trigger", "schedule"]);

export const isDirect = (entry: Entry, operation: Operation): boolean =>
  entry.status === "active" && !operation.indirect && !PLATFORM_KINDS.has(entry.kind);

const performed = (entries: Entry[]): PerformedOperation[] =>
  entries.flatMap((entry) => entry.operations.map((operation) => ({ entry, operation })));

export const directOperations = (entries: Entry[]): PerformedOperation[] =>
  performed(entries).filter(({ entry, operation }) => isDirect(entry, operation));

export const indirectOperations = (entries: Entry[]): PerformedOperation[] =>
  performed(entries).filter(({ entry, operation }) => entry.status === "active" && !isDirect(entry, operation));
