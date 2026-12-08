import type { Decision, Model, Policy, Surface } from "./schema.js";
import { cellKey } from "./cell.js";
import { escapeInline as md } from "./markdown.js";

export type MatrixDecision = Decision | "unspecified";
export type MatrixRow = { entity: string; action: string; decisions: Record<string, MatrixDecision> };

const DECISION_MARK: Record<MatrixDecision, string> = {
  allow: "allow",
  deny: "—",
  conditional: "if",
  undecided: "**?**",
  unspecified: "**·**",
};

const pairKey = (entity: string, action: string): string => `${entity}/${action}`;

const pairsInUse = (policy: Policy, surface: Surface): Set<string> =>
  new Set([
    ...policy.rules.map((rule) => pairKey(rule.entity, rule.action)),
    ...surface.entries.flatMap((entry) => entry.operations.map((op) => pairKey(op.entity, op.action))),
  ]);

export const buildMatrix = (model: Model, policy: Policy, surface: Surface): MatrixRow[] => {
  const byKey = new Map(policy.rules.map((rule) => [cellKey(rule), rule.decision]));
  const inUse = pairsInUse(policy, surface);
  return model.entities.flatMap((entity) =>
    policy.actions
      .filter((action) => inUse.has(pairKey(entity.id, action)))
      .map((action) => ({
        entity: entity.id,
        action,
        decisions: Object.fromEntries(
          model.roles.map((role) => [
            role.id,
            byKey.get(cellKey({ role: role.id, entity: entity.id, action })) ?? "unspecified",
          ]),
        ),
      })),
  );
};

const tableRow = (cells: string[]): string => `| ${cells.join(" | ")} |`;

export const renderMatrixMarkdown = (model: Model, policy: Policy, surface: Surface): string => {
  const roles = model.roles.map((role) => role.id);
  const lines = [tableRow(["entity", "action", ...roles.map(md)]), tableRow(["---", "---", ...roles.map(() => "---")])];
  buildMatrix(model, policy, surface).forEach((row) => {
    const marks = roles.map((role) => DECISION_MARK[row.decisions[role] ?? "unspecified"]);
    lines.push(tableRow([md(row.entity), md(row.action), ...marks]));
  });
  lines.push("", "allow = allowed, — = denied, if = conditional, **?** = undecided, **·** = no rule");
  return lines.join("\n");
};
