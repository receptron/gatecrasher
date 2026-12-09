export type OptionName = "dir" | "base" | "entity" | "role" | "files" | "json" | "strict" | "fail-on-uncovered";

const OPTION_NAMES: readonly OptionName[] = [
  "dir",
  "base",
  "entity",
  "role",
  "files",
  "json",
  "strict",
  "fail-on-uncovered",
];

const CONFLICTS: readonly (readonly [OptionName, OptionName])[] = [["base", "files"]];

export const isOptionName = (name: string): name is OptionName => OPTION_NAMES.some((option) => option === name);

const flag = (name: OptionName): string => `--${name}`;

export const optionProblem = (
  command: string,
  accepted: readonly OptionName[],
  given: readonly OptionName[],
): string | undefined => {
  const unused = given.filter((name) => !accepted.includes(name));
  if (unused.length > 0) return `options ${command} does not take: ${unused.map(flag).join(" ")}`;
  const conflict = CONFLICTS.find(([first, second]) => given.includes(first) && given.includes(second));
  return conflict && `${conflict.map(flag).join(" and ")} cannot be used together`;
};

export const isParseArgsError = (error: unknown): error is Error & { code: string } =>
  error instanceof Error &&
  "code" in error &&
  typeof error.code === "string" &&
  error.code.startsWith("ERR_PARSE_ARGS_");
