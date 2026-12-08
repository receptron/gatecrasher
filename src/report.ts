import type { Finding, Findings, Severity } from "./findings.js";
import type { AffectedResult } from "./cells.js";
import { escapeInline as md } from "./markdown.js";

const SEVERITY_ORDER: Severity[] = ["critical", "high", "medium", "low", "info"];

const bySeverity = (left: Finding, right: Finding): number =>
  SEVERITY_ORDER.indexOf(left.severity) - SEVERITY_ORDER.indexOf(right.severity);

const location = (evidence: Finding["evidence"][number]): string =>
  evidence.line === undefined ? md(evidence.file) : `${md(evidence.file)}:${evidence.line}`;

const cellText = (cell: { role: string; entity: string; action: string }): string =>
  md(`${cell.role}/${cell.entity}/${cell.action}`);

const findingBlock = (finding: Finding): string[] => {
  const lines = [`### [${finding.severity}] ${md(finding.title)} (${md(finding.id)}, ${finding.status})`, ""];
  if (finding.entry) lines.push(`- Entry point: ${md(finding.entry)}`);
  if (finding.cell) lines.push(`- Cell: ${cellText(finding.cell)}`);
  lines.push(`- Expected: ${md(finding.expected)}`, `- Actual: ${md(finding.actual)}`);
  finding.evidence.forEach((evidence) =>
    lines.push(`- Evidence: ${location(evidence)}${evidence.note ? ` — ${md(evidence.note)}` : ""}`),
  );
  if (finding.fix) lines.push(`- Fix: ${md(finding.fix)}`);
  lines.push("");
  return lines;
};

const severityCounts = (findings: Finding[]): string =>
  SEVERITY_ORDER.map(
    (severity) => `${severity}: ${findings.filter((finding) => finding.severity === severity).length}`,
  ).join(", ");

export const renderFindingsMarkdown = (report: Findings): string => {
  const sorted = [...report.findings].sort(bySeverity);
  const lines = [`# Gatecrasher report — ${md(report.scope)}`, "", `Generated ${md(report.generatedAt)}.`, ""];
  lines.push(`Findings: ${report.findings.length} (${severityCounts(report.findings)})`, "");
  sorted.forEach((finding) => lines.push(...findingBlock(finding)));
  return lines.join("\n");
};

const entryLine = (entry: AffectedResult["entries"][number]): string => {
  const files = entry.locations.map((place) => md(place.file)).join(", ");
  const status = entry.status === "active" ? "" : ` [${entry.status}]`;
  return `- ${md(entry.id)} (${entry.kind})${status} ${files} — auth: ${md(entry.auth)}`;
};

const effectLine = (effect: AffectedResult["effects"][number]): string =>
  `- ${md(effect.entity)}/${md(effect.action)} by ${md(effect.entry)}${effect.via ? ` — ${md(effect.via)}` : ""}`;

export const renderAffectedMarkdown = (result: AffectedResult): string => {
  const lines = ["# Affected entry points and cells", ""];
  result.entries.forEach((entry) => lines.push(entryLine(entry)));
  if (result.entries.length === 0) lines.push("- (no listed entry point changed)");
  lines.push("", "| role | entity | action | decision | via |", "| --- | --- | --- | --- | --- |");
  result.cells.forEach((cell) =>
    lines.push(
      `| ${md(cell.role)} | ${md(cell.entity)} | ${md(cell.action)} | ${cell.decision} | ${md(cell.entries.join(", "))} |`,
    ),
  );
  if (result.effects.length > 0) {
    lines.push("", "## Indirect effects (performed by server code; check what the caller controls)", "");
    result.effects.forEach((effect) => lines.push(effectLine(effect)));
  }
  if (result.uncoveredFiles.length > 0) {
    lines.push("", "## Changed files that may define entry points but are not in the surface", "");
    result.uncoveredFiles.forEach((file) => lines.push(`- ${md(file)}`));
  }
  return lines.join("\n");
};
