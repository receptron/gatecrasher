import type { Finding, Findings, Severity } from "./findings.js";
import type { AffectedResult } from "./cells.js";

const SEVERITY_ORDER: Severity[] = ["critical", "high", "medium", "low", "info"];

const bySeverity = (left: Finding, right: Finding): number =>
  SEVERITY_ORDER.indexOf(left.severity) - SEVERITY_ORDER.indexOf(right.severity);

const location = (evidence: Finding["evidence"][number]): string =>
  evidence.line === undefined ? evidence.file : `${evidence.file}:${evidence.line}`;

const findingBlock = (finding: Finding): string[] => {
  const lines = [`### [${finding.severity}] ${finding.title} (\`${finding.id}\`, ${finding.status})`, ""];
  if (finding.entry) lines.push(`- Entry point: \`${finding.entry}\``);
  if (finding.cell) lines.push(`- Cell: \`${finding.cell.role}/${finding.cell.entity}/${finding.cell.action}\``);
  lines.push(`- Expected: ${finding.expected}`, `- Actual: ${finding.actual}`);
  finding.evidence.forEach((evidence) =>
    lines.push(`- Evidence: \`${location(evidence)}\`${evidence.note ? ` — ${evidence.note}` : ""}`),
  );
  if (finding.fix) lines.push(`- Fix: ${finding.fix}`);
  lines.push("");
  return lines;
};

const severityCounts = (findings: Finding[]): string =>
  SEVERITY_ORDER.map(
    (severity) => `${severity}: ${findings.filter((finding) => finding.severity === severity).length}`,
  ).join(", ");

export const renderFindingsMarkdown = (report: Findings): string => {
  const sorted = [...report.findings].sort(bySeverity);
  const lines = [`# Gatecrasher report — ${report.scope}`, "", `Generated ${report.generatedAt}.`, ""];
  lines.push(`Findings: ${report.findings.length} (${severityCounts(report.findings)})`, "");
  sorted.forEach((finding) => lines.push(...findingBlock(finding)));
  return lines.join("\n");
};

export const renderAffectedMarkdown = (result: AffectedResult): string => {
  const lines = ["# Affected entry points and cells", ""];
  result.entries.forEach((entry) =>
    lines.push(`- \`${entry.id}\` (${entry.kind}) ${entry.location.file} — auth: ${entry.auth}`),
  );
  if (result.entries.length === 0) lines.push("- (no listed entry point changed)");
  lines.push("", "| role | entity | action | decision | via |", "| --- | --- | --- | --- | --- |");
  result.cells.forEach((cell) =>
    lines.push(`| ${cell.role} | ${cell.entity} | ${cell.action} | ${cell.decision} | ${cell.entries.join(", ")} |`),
  );
  if (result.uncoveredFiles.length > 0) {
    lines.push("", "## Changed files that may define entry points but are not in the surface", "");
    result.uncoveredFiles.forEach((file) => lines.push(`- ${file}`));
  }
  return lines.join("\n");
};
