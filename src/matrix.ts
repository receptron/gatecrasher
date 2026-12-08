import type { Model, Policy, Surface } from "./schema.js";
import { escapeInline as md } from "./markdown.js";
import { directOperations } from "./performed.js";
import { decisionResolver, type EffectiveDecision } from "./decision.js";

export type MatrixRow = { entity: string; action: string; decisions: Record<string, EffectiveDecision> };
export type MatrixFilter = { entity?: string; role?: string };

const DECISION_MARK: Record<EffectiveDecision, string> = {
  allow: "allow",
  deny: "deny",
  "default-deny": "deny\\*",
  conditional: "if",
  undecided: "**?**",
  unspecified: "**·**",
};

const LEGEND =
  "allow = allowed, deny = denied by a rule, deny\\* = denied by the role's default, if = conditional, **?** = undecided, **·** = no rule and no default";

const pairKey = (entity: string, action: string): string => `${entity}/${action}`;

const pairsInUse = (policy: Policy, surface: Surface): Set<string> =>
  new Set([
    ...policy.rules.map((rule) => pairKey(rule.entity, rule.action)),
    ...directOperations(surface.entries).map(({ operation }) => pairKey(operation.entity, operation.action)),
  ]);

const selectedRoles = (model: Model, filter: MatrixFilter): string[] =>
  model.roles.map((role) => role.id).filter((role) => filter.role === undefined || role === filter.role);

export const buildMatrix = (model: Model, policy: Policy, surface: Surface, filter: MatrixFilter = {}): MatrixRow[] => {
  const decide = decisionResolver(policy);
  const inUse = pairsInUse(policy, surface);
  const roles = selectedRoles(model, filter);
  return model.entities
    .filter((entity) => filter.entity === undefined || entity.id === filter.entity)
    .flatMap((entity) =>
      policy.actions
        .filter((action) => inUse.has(pairKey(entity.id, action)))
        .map((action) => ({
          entity: entity.id,
          action,
          decisions: Object.fromEntries(roles.map((role) => [role, decide({ role, entity: entity.id, action })])),
        })),
    );
};

const tableRow = (cells: string[]): string => `| ${cells.join(" | ")} |`;

export const renderMatrixMarkdown = (
  model: Model,
  policy: Policy,
  surface: Surface,
  filter: MatrixFilter = {},
): string => {
  const roles = selectedRoles(model, filter);
  const lines = [tableRow(["entity", "action", ...roles.map(md)]), tableRow(["---", "---", ...roles.map(() => "---")])];
  buildMatrix(model, policy, surface, filter).forEach((row) => {
    const marks = roles.map((role) => DECISION_MARK[row.decisions[role] ?? "unspecified"]);
    lines.push(tableRow([md(row.entity), md(row.action), ...marks]));
  });
  lines.push("", LEGEND);
  return lines.join("\n");
};
