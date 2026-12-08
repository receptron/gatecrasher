import { z } from "zod";
import { modelSchema, policySchema, surfaceSchema, type Model, type Policy, type Surface } from "./schema.js";
import { cellKey } from "./cell.js";
import { isRepoRelative } from "./repoPath.js";

export type IssueLevel = "error" | "warning";
export type Issue = { level: IssueLevel; document: string; path: string; message: string };
export type Documents = { model: Model; surface: Surface; policy: Policy };
export type RawDocuments = { model: unknown; surface: unknown; policy: unknown };
export type ParseResult = { documents: Documents | undefined; issues: Issue[] };

const zodIssues = (document: string, error: z.ZodError): Issue[] =>
  error.issues.map((issue) => ({
    level: "error",
    document,
    path: issue.path.map(String).join("."),
    message: issue.message,
  }));

const duplicates = (values: string[]): string[] => [
  ...new Set(values.filter((value, index) => values.indexOf(value) !== index)),
];

const duplicateIssues = (document: string, label: string, values: string[]): Issue[] =>
  duplicates(values).map((value) => ({
    level: "error",
    document,
    path: label,
    message: `duplicate ${label} '${value}'`,
  }));

const unknownRef = (document: string, path: string, kind: string, value: string): Issue => ({
  level: "error",
  document,
  path,
  message: `unknown ${kind} '${value}'`,
});

const ruleReferenceIssues = (documents: Documents): Issue[] => {
  const roles = new Set(documents.model.roles.map((role) => role.id));
  const entities = new Set(documents.model.entities.map((entity) => entity.id));
  const actions = new Set(documents.policy.actions);
  return documents.policy.rules.flatMap((rule, index) => [
    ...(roles.has(rule.role) ? [] : [unknownRef("policy", `rules.${index}.role`, "role", rule.role)]),
    ...(entities.has(rule.entity) ? [] : [unknownRef("policy", `rules.${index}.entity`, "entity", rule.entity)]),
    ...(actions.has(rule.action) ? [] : [unknownRef("policy", `rules.${index}.action`, "action", rule.action)]),
  ]);
};

const operationReferenceIssues = (documents: Documents): Issue[] => {
  const entities = new Set(documents.model.entities.map((entity) => entity.id));
  const actions = new Set(documents.policy.actions);
  return documents.surface.entries.flatMap((entry, entryIndex) =>
    entry.operations.flatMap((operation, opIndex) => {
      const path = `entries.${entryIndex}.operations.${opIndex}`;
      return [
        ...(entities.has(operation.entity)
          ? []
          : [unknownRef("surface", `${path}.entity`, "entity", operation.entity)]),
        ...(actions.has(operation.action) ? [] : [unknownRef("surface", `${path}.action`, "action", operation.action)]),
      ];
    }),
  );
};

const missingCellIssues = (documents: Documents): Issue[] => {
  const decided = new Set(documents.policy.rules.map(cellKey));
  const needed = new Set(
    documents.surface.entries.flatMap((entry) =>
      entry.operations.flatMap((operation) =>
        documents.model.roles.map((role) => cellKey({ role: role.id, ...operation })),
      ),
    ),
  );
  return [...needed]
    .filter((key) => !decided.has(key))
    .map((key) => ({
      level: "error",
      document: "policy",
      path: "rules",
      message: `no rule for cell ${key}, which an entry point performs`,
    }));
};

const undecidedIssues = (policy: Policy): Issue[] =>
  policy.rules
    .map((rule, index) => ({ rule, index }))
    .filter(({ rule }) => rule.decision === "undecided")
    .map(({ rule, index }) => ({
      level: "warning",
      document: "policy",
      path: `rules.${index}`,
      message: `cell ${cellKey(rule)} is undecided`,
    }));

const locationIssues = (surface: Surface): Issue[] =>
  surface.entries
    .map((entry, index) => ({ entry, index }))
    .filter(({ entry }) => !isRepoRelative(entry.location.file))
    .map(({ entry, index }) => ({
      level: "error",
      document: "surface",
      path: `entries.${index}.location.file`,
      message: `'${entry.location.file}' is not a path inside the repository`,
    }));

export const crossCheck = (documents: Documents): Issue[] => [
  ...locationIssues(documents.surface),
  ...duplicateIssues(
    "model",
    "role",
    documents.model.roles.map((role) => role.id),
  ),
  ...duplicateIssues(
    "model",
    "entity",
    documents.model.entities.map((entity) => entity.id),
  ),
  ...duplicateIssues(
    "surface",
    "entry",
    documents.surface.entries.map((entry) => entry.id),
  ),
  ...duplicateIssues("policy", "action", documents.policy.actions),
  ...duplicateIssues("policy", "cell", documents.policy.rules.map(cellKey)),
  ...ruleReferenceIssues(documents),
  ...operationReferenceIssues(documents),
  ...missingCellIssues(documents),
  ...undecidedIssues(documents.policy),
];

export const parseDocuments = (raw: RawDocuments): ParseResult => {
  const model = modelSchema.safeParse(raw.model);
  const surface = surfaceSchema.safeParse(raw.surface);
  const policy = policySchema.safeParse(raw.policy);
  if (!model.success || !surface.success || !policy.success) {
    const issues = [
      ...(model.success ? [] : zodIssues("model", model.error)),
      ...(surface.success ? [] : zodIssues("surface", surface.error)),
      ...(policy.success ? [] : zodIssues("policy", policy.error)),
    ];
    return { documents: undefined, issues };
  }
  const documents = { model: model.data, surface: surface.data, policy: policy.data };
  return { documents, issues: crossCheck(documents) };
};

export const hasErrors = (issues: Issue[]): boolean => issues.some((issue) => issue.level === "error");

export const isBlocking = (issues: Issue[], strict: boolean): boolean =>
  strict ? issues.length > 0 : hasErrors(issues);
