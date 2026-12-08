import { test } from "node:test";
import assert from "node:assert/strict";
import { buildMatrix, renderMatrixMarkdown } from "../src/matrix.js";
import { renderAffectedMarkdown, renderFindingsMarkdown } from "../src/report.js";
import { findingsSchema } from "../src/findings.js";
import { affectedCells } from "../src/cells.js";
import { exampleDocuments } from "./fixtures.js";

const example = exampleDocuments;

test("the matrix has a row only for entity/action pairs that a rule or an entry uses", () => {
  const docs = example();
  const rows = buildMatrix(docs.model, docs.policy, docs.surface);
  assert.deepEqual(
    rows.map((row) => `${row.entity}/${row.action}`),
    ["product/list", "product/update", "order/read"],
  );
  assert.equal(rows[2]?.decisions.admin, "undecided");
});

test("a pair performed by an entry but missing from the policy shows as unspecified", () => {
  const docs = example();
  const rows = buildMatrix(docs.model, { ...docs.policy, defaults: [], rules: [] }, docs.surface);
  assert.equal(rows.length, 3);
  rows.forEach((row) => Object.values(row.decisions).forEach((decision) => assert.equal(decision, "unspecified")));
});

test("the rendered matrix has a header, a separator, one line per row, and a legend", () => {
  const docs = example();
  const lines = renderMatrixMarkdown(docs.model, docs.policy, docs.surface).split("\n");
  assert.equal(lines[0], "| entity | action | anonymous | customer | shop\\_owner | admin |");
  assert.equal(lines[4], "| order | read | deny\\* | if | if | **?** |");
  assert.match(lines.at(-1) ?? "", /^allow = allowed/);
});

const findings = findingsSchema.parse({
  version: 1,
  generatedAt: "2026-01-01T00:00:00Z",
  scope: "full audit",
  findings: [
    {
      id: "F2",
      severity: "low",
      title: "Low thing",
      expected: "e",
      actual: "a",
      evidence: [{ file: "a.ts" }],
    },
    {
      id: "F1",
      severity: "critical",
      title: "Any customer reads any order",
      entry: "get-order",
      cell: { role: "customer", entity: "order", action: "read" },
      expected: "only own orders",
      actual: "no ownership check",
      evidence: [{ file: "src/routes/orders.ts", line: 8, note: "loads by id only" }],
      fix: "filter by customer_id",
    },
  ],
});

test("findings default to open and render sorted by severity", () => {
  assert.equal(findings.findings[0]?.status, "open");
  const text = renderFindingsMarkdown(findings);
  assert.ok(text.indexOf("Any customer reads any order") < text.indexOf("Low thing"));
  assert.ok(text.includes("src/routes/orders.ts:8 — loads by id only"));
  assert.ok(text.includes("Findings: 2 (critical: 1, high: 0, medium: 0, low: 1, info: 0)"));
});

test("findings need at least one piece of evidence", () => {
  const bad = { ...findings, findings: [{ ...findings.findings[0], evidence: [] }] };
  assert.equal(findingsSchema.safeParse(bad).success, false);
});

test("the affected report lists uncovered files and says when no entry changed", () => {
  const docs = example();
  const text = renderAffectedMarkdown(affectedCells(["src/routes/refunds.ts"], docs.model, docs.surface, docs.policy));
  assert.ok(text.includes("(no listed entry point changed)"));
  assert.ok(text.includes("- src/routes/refunds.ts"));
});
