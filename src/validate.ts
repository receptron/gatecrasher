import { z } from "zod";
import { modelSchema, policySchema, surfaceSchema, type Model, type Policy, type Surface } from "./schema.js";
import { cellKey } from "./cell.js";
import { isRepoRelative } from "./repoPath.js";
import { directOperations } from "./performed.js";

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
  const defaulted = new Set(documents.policy.defaults.map((entry) => entry.role));
  const undefaultedRoles = documents.model.roles.filter((role) => !defaulted.has(role.id));
  const needed = new Set(
    directOperations(documents.surface.entries).flatMap(({ operation }) =>
      undefaultedRoles.map((role) => cellKey({ role: role.id, entity: operation.entity, action: operation.action })),
    ),
  );
  return [...needed]
    .filter((key) => !decided.has(key))
    .map((key) => ({
      level: "error",
      document: "policy",
      path: "rules",
      message: `no rule for cell ${key}, which an entry point performs directly, and the role has no default`,
    }));
};

const defaultReferenceIssues = (documents: Documents): Issue[] => {
  const roles = new Set(documents.model.roles.map((role) => role.id));
  return documents.policy.defaults.flatMap((entry, index) =>
    roles.has(entry.role) ? [] : [unknownRef("policy", `defaults.${index}.role`, "role", entry.role)],
  );
};

const conditionReferenceIssues = (policy: Policy): Issue[] => {
  const named = new Set(policy.conditions.map((condition) => condition.id));
  return policy.rules.flatMap((rule, index) =>
    rule.conditionRef === undefined || named.has(rule.conditionRef)
      ? []
      : [unknownRef("policy", `rules.${index}.conditionRef`, "condition", rule.conditionRef)],
  );
};

const unusedConditionIssues = (policy: Policy): Issue[] => {
  const used = new Set(policy.rules.map((rule) => rule.conditionRef));
  return policy.conditions
    .map((condition, index) => ({ condition, index }))
    .filter(({ condition }) => !used.has(condition.id))
    .map(({ condition, index }) => ({
      level: "warning",
      document: "policy",
      path: `conditions.${index}`,
      message: `condition '${condition.id}' is not referenced by any rule`,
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
  surface.entries.flatMap((entry, entryIndex) =>
    entry.locations
      .map((location, index) => ({ location, index }))
      .filter(({ location }) => !isRepoRelative(location.file))
      .map(({ location, index }) => ({
        level: "error",
        document: "surface",
        path: `entries.${entryIndex}.locations.${index}.file`,
        message: `'${location.file}' is not a path inside the repository`,
      })),
  );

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
  ...duplicateIssues(
    "policy",
    "default",
    documents.policy.defaults.map((entry) => entry.role),
  ),
  ...duplicateIssues(
    "policy",
    "condition",
    documents.policy.conditions.map((condition) => condition.id),
  ),
  ...ruleReferenceIssues(documents),
  ...defaultReferenceIssues(documents),
  ...conditionReferenceIssues(documents.policy),
  ...unusedConditionIssues(documents.policy),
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
