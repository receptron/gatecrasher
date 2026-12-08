import { test } from "node:test";
import assert from "node:assert/strict";
import { escapeInline } from "../src/markdown.js";
import { renderAffectedMarkdown, renderFindingsMarkdown } from "../src/report.js";
import { findingsSchema, type Findings } from "../src/findings.js";
import type { Entry, Model, Policy, Rule, Surface } from "../src/schema.js";
import { renderQuestionsMarkdown } from "../src/questions.js";
import { renderMatrixMarkdown } from "../src/matrix.js";

test("ordinary text passes through unchanged", () => {
  [
    "src/routes/orders.ts",
    "only orders where customer_id == caller".replace("_", ""),
    "GET /orders/:id",
    "a.b-c 1:2",
  ].forEach((text) => assert.equal(escapeInline(text), text));
});

test("line breaks collapse to spaces and Markdown punctuation is escaped", () => {
  assert.equal(escapeInline("a\nb\r\nc\rd\u2028e"), "a b c d e");
  assert.equal(escapeInline("<script>"), "\\<script\\>");
  assert.equal(escapeInline("a|b`c*d_e[f]g~h&i#j!k\\l"), "a\\|b\\`c\\*d\\_e\\[f\\]g\\~h\\&i\\#j\\!k\\\\l");
});

const HOSTILE = [
  "\n# forged heading",
  "\n- forged item",
  "`",
  "|",
  "<img src=x onerror=alert(1)>",
  "\r\n> quote",
  "]](x)",
  "\\",
];

const hostileFindings = (text: string): Findings =>
  findingsSchema.parse({
    version: 1,
    generatedAt: `t${text}`,
    scope: `s${text}`,
    findings: [
      {
        id: `i${text}`,
        severity: "high",
        title: `t${text}`,
        entry: `e${text}`,
        cell: { role: `r${text}`, entity: "x", action: "y" },
        expected: `x${text}`,
        actual: `a${text}`,
        evidence: [{ file: `f${text}`, line: 3, note: `n${text}` }],
        fix: `f${text}`,
      },
    ],
  });

const lineCount = (text: string): number => text.split("\n").length;

test("hostile field values cannot add lines, headings, list items or raw HTML to a findings report", () => {
  const baseline = lineCount(renderFindingsMarkdown(hostileFindings("")));
  HOSTILE.forEach((text) => {
    const rendered = renderFindingsMarkdown(hostileFindings(text));
    assert.equal(lineCount(rendered), baseline, JSON.stringify(text));
    assert.ok(!/(?<!\\)<img/.test(rendered), JSON.stringify(text));
    assert.ok(!rendered.split("\n").some((line) => line.startsWith("# forged") || line.startsWith("- forged")));
  });
});

test("hostile ids cannot break the matrix table even when the model bypassed validation", () => {
  const model: Model = {
    version: 1,
    app: { name: "x", description: "x" },
    roles: [{ id: "a|b<img src=x>", kind: "user", description: "d", identifiedBy: "i" }],
    entities: [{ id: "e|x", store: "s", owner: "o", sensitiveFields: [] }],
  };
  const policy: Policy = { version: 1, actions: ["r|w"], defaults: [], conditions: [], rules: [] };
  const surface: Surface = {
    version: 1,
    include: ["src/**"],
    entries: [
      {
        id: "i",
        kind: "rpc",
        status: "active",
        name: "n",
        locations: [{ file: "a.ts" }],
        auth: "a",
        operations: [{ entity: "e|x", action: "r|w", indirect: false }],
      },
    ],
  };
  const lines = renderMatrixMarkdown(model, policy, surface).split("\n");
  [lines[0], lines[2]].forEach((line) => assert.equal(line?.split(/(?<!\\)\|/).length, 5, line));
  assert.ok(!/(?<!\\)<img/.test(lines.join("\n")));
});

test("hostile surface values cannot break the affected-cells table", () => {
  const entry = (text: string): Entry => ({
    id: `id${text}`,
    kind: "http",
    status: "active",
    name: "n",
    locations: [{ file: `f${text}` }],
    auth: `a${text}`,
    operations: [{ entity: "order", action: "read", indirect: false }],
  });
  HOSTILE.forEach((text) => {
    const rendered = renderAffectedMarkdown({
      entries: [entry(text)],
      cells: [{ role: "customer", entity: "order", action: "read", decision: "deny", entries: [`id${text}`] }],
      effects: [{ entity: "order", action: "update", entry: `id${text}`, via: `v${text}` }],
      uncoveredFiles: [`u${text}`],
    });
    const tableRows = rendered.split("\n").filter((line) => line.startsWith("| customer"));
    assert.equal(tableRows.length, 1, JSON.stringify(text));
    assert.equal(tableRows[0]?.split(/(?<!\\)\|/).length, 7, JSON.stringify(text));
    assert.ok(!/(?<!\\)<img/.test(rendered));
  });
});

test("hostile policy values cannot break the questions batch", () => {
  const rule = (text: string): Rule => ({
    role: `r${text}`,
    entity: "e",
    action: "a",
    decision: "undecided",
    rationale: `why${text}`,
    evidence: [{ file: `f${text}`, line: 2, says: `s${text}` }],
    recommendation: `rec${text}`,
    question: `q${text}`,
  });
  const policy = (text: string): Policy => ({
    version: 1,
    actions: ["a"],
    defaults: [],
    conditions: [],
    rules: [rule(text)],
  });
  const baseline = lineCount(renderQuestionsMarkdown(policy("")));
  HOSTILE.forEach((text) => {
    const rendered = renderQuestionsMarkdown(policy(text));
    assert.equal(lineCount(rendered), baseline, JSON.stringify(text));
    assert.ok(!/(?<!\\)<img/.test(rendered), JSON.stringify(text));
    assert.ok(!rendered.split("\n").some((line) => line.startsWith("# forged") || line.startsWith("- forged")));
  });
});
