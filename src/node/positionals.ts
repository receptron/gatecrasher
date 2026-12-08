export type PositionalRule = "none" | "one" | "pathsAfterFiles";

const ACCEPTED_COUNT: Record<Exclude<PositionalRule, "pathsAfterFiles">, number> = { none: 0, one: 1 };

export const unexpectedPositionals = (rule: PositionalRule, positionals: string[], filesGiven: boolean): string[] => {
  if (rule === "pathsAfterFiles") return filesGiven ? [] : positionals;
  return positionals.slice(ACCEPTED_COUNT[rule]);
};

export const changedFileArguments = (files: string[] | undefined, positionals: string[]): string[] | undefined =>
  files === undefined ? undefined : [...files, ...positionals];
