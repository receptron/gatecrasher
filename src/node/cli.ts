#!/usr/bin/env node
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { realpathSync } from "node:fs";
import { DOCUMENTS_DIR, loadRawDocuments, readJsonFile } from "./io.js";
import { changedFilesSince } from "./git.js";
import { hasErrors, isBlocking, parseDocuments, type Documents } from "../validate.js";
import { resolveChangedFiles } from "./files.js";
import { isClosedReaderError } from "./closedReader.js";
import { changedFileArguments, unexpectedPositionals, type PositionalRule } from "./positionals.js";
import { isOptionName, isParseArgsError, optionProblem, type OptionName } from "./options.js";
import { formatIssues } from "../format.js";
import { renderMatrixMarkdown } from "../matrix.js";
import { affectedCells } from "../cells.js";
import { renderAffectedMarkdown, renderFindingsMarkdown } from "../report.js";
import { renderQuestionsMarkdown } from "../questions.js";
import { findingsSchema } from "../findings.js";
import { isDocumentKind, jsonSchemaOf } from "../jsonSchema.js";

const EXIT_OK = 0;
const EXIT_INVALID = 1;
const EXIT_UNCOVERED = 2;
const EXIT_USAGE = 64;
const DEFAULT_BASE = "origin/main";

const USAGE = `gatecrasher <command> [options]

  help, --help, -h                                   print this text

  validate   [--dir .gatecrasher] [--json] [--strict] check the three documents; --strict also fails on warnings
  matrix     [--dir .gatecrasher] [--entity <id>] [--role <id>]
                                                     print the policy as a table
  questions  [--dir .gatecrasher]                    print the undecided cells as one batch for a human
  cells      [--dir .gatecrasher] [--base origin/main | --files <path> ...] [--json] [--fail-on-uncovered]
                                                     map changed files to entry points and cells;
                                                     every path after --files is read; --files=<path> for one starting with -
  report     <findings.json>                         render findings as Markdown
  schema     <model|surface|policy|findings>         print the JSON Schema of a document (shape only; validate is authoritative)`;

export type Output = { out: (text: string) => void; err: (text: string) => void };
type Options = {
  dir: string;
  base: string;
  entity?: string;
  role?: string;
  files?: string[];
  json: boolean;
  strict: boolean;
  failOnUncovered: boolean;
  io: Output;
};
type Command = (positionals: string[], options: Options) => Promise<number>;

const STANDARD_OUTPUT: Output = {
  out: (text) => process.stdout.write(`${text}\n`),
  err: (text) => process.stderr.write(`${text}\n`),
};

const loadValid = async (options: Options): Promise<Documents | undefined> => {
  const { documents, issues } = parseDocuments(await loadRawDocuments(options.dir));
  if (documents && !hasErrors(issues)) return documents;
  options.io.err(formatIssues(issues));
  return undefined;
};

const validate: Command = async (_positionals, options) => {
  const { issues } = parseDocuments(await loadRawDocuments(options.dir));
  options.io.out(options.json ? JSON.stringify(issues, null, 2) : formatIssues(issues));
  return isBlocking(issues, options.strict) ? EXIT_INVALID : EXIT_OK;
};

const unknownFilter = (documents: Documents, options: Options): string | undefined => {
  const entities = new Set(documents.model.entities.map((entity) => entity.id));
  const roles = new Set(documents.model.roles.map((role) => role.id));
  if (options.entity !== undefined && !entities.has(options.entity)) return `unknown entity '${options.entity}'`;
  if (options.role !== undefined && !roles.has(options.role)) return `unknown role '${options.role}'`;
  return undefined;
};

const matrix: Command = async (_positionals, options) => {
  const documents = await loadValid(options);
  if (!documents) return EXIT_INVALID;
  const problem = unknownFilter(documents, options);
  if (problem) return usageError(options.io, problem);
  const filter = { entity: options.entity, role: options.role };
  options.io.out(renderMatrixMarkdown(documents.model, documents.policy, documents.surface, filter));
  return EXIT_OK;
};

const questions: Command = async (_positionals, options) => {
  const documents = await loadValid(options);
  if (!documents) return EXIT_INVALID;
  options.io.out(renderQuestionsMarkdown(documents.policy));
  return EXIT_OK;
};

const changedFiles = async (positionals: string[], options: Options): Promise<string[]> =>
  changedFileArguments(options.files, positionals) ?? changedFilesSince(process.cwd(), options.base);

const cells: Command = async (positionals, options) => {
  const documents = await loadValid(options);
  if (!documents) return EXIT_INVALID;
  const { files, rejected } = resolveChangedFiles(await changedFiles(positionals, options), process.cwd());
  if (rejected.length > 0) return usageError(options.io, `not paths inside the repository: ${rejected.join(", ")}`);
  const result = affectedCells(files, documents.model, documents.surface, documents.policy);
  options.io.out(options.json ? JSON.stringify(result, null, 2) : renderAffectedMarkdown(result));
  return options.failOnUncovered && result.uncoveredFiles.length > 0 ? EXIT_UNCOVERED : EXIT_OK;
};

const report: Command = async (positionals, options) => {
  const [file] = positionals;
  if (!file) return usageError(options.io, "report needs a findings.json path");
  const parsed = findingsSchema.safeParse(await readJsonFile(file));
  if (!parsed.success) {
    options.io.err(`${file}: ${parsed.error.message}`);
    return EXIT_INVALID;
  }
  options.io.out(renderFindingsMarkdown(parsed.data));
  return EXIT_OK;
};

const schema: Command = async (positionals, options) => {
  const [kind] = positionals;
  if (!kind || !isDocumentKind(kind))
    return usageError(options.io, "schema needs one of: model, surface, policy, findings");
  options.io.out(JSON.stringify(jsonSchemaOf(kind), null, 2));
  return EXIT_OK;
};

const usageError = (io: Output, message: string): number => {
  io.err(`${message}\n\n${USAGE}`);
  return EXIT_USAGE;
};

type CommandEntry = { run: Command; positionals: PositionalRule; options: readonly OptionName[] };

const COMMANDS: Record<string, CommandEntry> = {
  validate: { run: validate, positionals: "none", options: ["dir", "json", "strict"] },
  matrix: { run: matrix, positionals: "none", options: ["dir", "entity", "role"] },
  questions: { run: questions, positionals: "none", options: ["dir"] },
  cells: { run: cells, positionals: "pathsAfterFiles", options: ["dir", "base", "files", "json", "fail-on-uncovered"] },
  report: { run: report, positionals: "one", options: [] },
  schema: { run: schema, positionals: "one", options: [] },
};

type ParsedCli = {
  name: string | undefined;
  positionals: string[];
  options: Options;
  given: OptionName[];
  help: boolean;
};

type CliValues = {
  dir?: string;
  base?: string;
  entity?: string;
  role?: string;
  files?: string[];
  json?: boolean;
  strict?: boolean;
  help?: boolean;
  "fail-on-uncovered"?: boolean;
};

const withDefaults = (values: CliValues, io: Output): Options => ({
  ...values,
  dir: values.dir ?? DOCUMENTS_DIR,
  base: values.base ?? DEFAULT_BASE,
  json: values.json ?? false,
  strict: values.strict ?? false,
  failOnUncovered: values["fail-on-uncovered"] ?? false,
  io,
});

// No defaults here: an option parseArgs leaves out was not given, which is what the per-command check reads.
const parseCli = (argv: string[], io: Output): ParsedCli => {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      dir: { type: "string" },
      base: { type: "string" },
      entity: { type: "string" },
      role: { type: "string" },
      files: { type: "string", multiple: true },
      json: { type: "boolean" },
      strict: { type: "boolean" },
      help: { type: "boolean", short: "h" },
      "fail-on-uncovered": { type: "boolean" },
    },
  });
  const [name, ...rest] = positionals;
  const options = withDefaults(values, io);
  const given = Object.keys(values).filter(isOptionName);
  return { name, positionals: rest, options, given, help: values.help === true || name === "help" };
};

const parseOrProblem = (argv: string[], io: Output): ParsedCli | string => {
  try {
    return parseCli(argv, io);
  } catch (error) {
    if (isParseArgsError(error)) return error.message;
    throw error;
  }
};

export const main = async (argv: string[], io: Output = STANDARD_OUTPUT): Promise<number> => {
  const parsed = parseOrProblem(argv, io);
  if (typeof parsed === "string") return usageError(io, parsed);
  const { name, positionals, options, given, help } = parsed;
  if (help) {
    io.out(USAGE);
    return EXIT_OK;
  }
  if (name === undefined) return usageError(io, "missing command");
  const command = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : undefined;
  if (!command) return usageError(io, `unknown command '${name}'`);
  const problem = optionProblem(name, command.options, given);
  if (problem) return usageError(io, problem);
  const unexpected = unexpectedPositionals(command.positionals, positionals, options.files !== undefined);
  if (unexpected.length > 0) return usageError(io, `unexpected arguments for ${name}: ${unexpected.join(" ")}`);
  return command.run(positionals, options);
};

const isEntryPoint = (): boolean => {
  const invoked = process.argv[1];
  return invoked !== undefined && import.meta.url === pathToFileURL(realpathSync(invoked)).href;
};

const ignoreClosedReader = (error: unknown): void => {
  if (!isClosedReaderError(error)) throw error;
};

if (isEntryPoint()) {
  // A reader that stops early (`| head`) is not a failure: keep the command's own exit code.
  process.stdout.on("error", ignoreClosedReader);
  process.stderr.on("error", ignoreClosedReader);
  // process.exit() would drop output still queued for a pipe; exitCode lets stdout drain first.
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (error: unknown) => {
      process.stderr.write(`gatecrasher: ${error instanceof Error ? error.message : String(error)}\n`);
      process.exitCode = EXIT_INVALID;
    },
  );
}
