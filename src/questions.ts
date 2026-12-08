import type { Policy, Rule } from "./schema.js";
import { cellKey } from "./cell.js";
import { escapeInline as md } from "./markdown.js";

type Group = { title: string; rules: Rule[] };

const groupTitle = (rule: Rule): string =>
  rule.question === undefined ? `entity ${rule.entity}` : `question ${rule.question}`;

const groupsOf = (rules: Rule[]): Group[] => {
  const groups = new Map<string, Rule[]>();
  rules.forEach((rule) => groups.set(groupTitle(rule), [...(groups.get(groupTitle(rule)) ?? []), rule]));
  return [...groups].map(([title, members]) => ({ title, rules: members }));
};

const evidenceLine = (evidence: Rule["evidence"][number]): string => {
  const place = evidence.line === undefined ? md(evidence.file) : `${md(evidence.file)}:${evidence.line}`;
  return `  - ${place} — ${md(evidence.says)}`;
};

const ruleBlock = (rule: Rule): string[] => [
  `- **${md(cellKey(rule))}**`,
  `  - Why it is open: ${md(rule.rationale ?? "")}`,
  ...rule.evidence.map(evidenceLine),
  ...(rule.recommendation === undefined ? [] : [`  - Recommended: ${md(rule.recommendation)}`]),
];

export const undecidedRules = (policy: Policy): Rule[] => policy.rules.filter((rule) => rule.decision === "undecided");

export const renderQuestionsMarkdown = (policy: Policy): string => {
  const open = undecidedRules(policy);
  const lines = ["# Open questions", "", `${open.length} undecided cell(s). One answer settles every cell in a group.`];
  groupsOf(open).forEach((group) => lines.push("", `## ${md(group.title)}`, "", ...group.rules.flatMap(ruleBlock)));
  return lines.join("\n");
};
