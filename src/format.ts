import type { Issue } from "./validate.js";

const issueLine = (issue: Issue): string =>
  `${issue.level.padEnd(7)} ${issue.document}${issue.path ? `.${issue.path}` : ""}: ${issue.message}`;

export const formatIssues = (issues: Issue[]): string => {
  const errors = issues.filter((issue) => issue.level === "error").length;
  const warnings = issues.length - errors;
  const lines = issues.map(issueLine);
  lines.push(`${errors} error(s), ${warnings} warning(s)`);
  return lines.join("\n");
};
