import { test } from "node:test";
import assert from "node:assert/strict";
import { hasErrors, parseDocuments, type Issue } from "../src/validate.js";
import { affectedCells } from "../src/cells.js";
import { buildMatrix, renderMatrixMarkdown } from "../src/matrix.js";
import { renderQuestionsMarkdown, undecidedRules } from "../src/questions.js";
import { renderAffectedMarkdown } from "../src/report.js";
import { arrayField, exampleDocuments, exampleRaw, withField } from "./fixtures.js";

const errors = (issues: Issue[]): string[] =>
  issues.filter((issue) => issue.level === "error").map((issue) => issue.message);
const warnings = (issues: Issue[]): string[] =>
  issues.filter((issue) => issue.level === "warning").map((issue) => issue.message);

const withPolicy = (field: string, value: unknown) => {
  const raw = exampleRaw();
  return parseDocuments({ ...raw, policy: withField(raw.policy, field, value) });
};

const withEntries = (entries: unknown[]) => {
  const raw = exampleRaw();
  return parseDocuments({ ...raw, surface: withField(raw.surface, "entries", entries) });
};

const entry = (fields: Record<string, unknown>): Record<string, unknown> => ({
  id: "x",
  kind: "http",
  name: "x",
  locations: [{ file: "src/routes/x.ts" }],
  auth: "none",
  operations: [{ entity: "order", action: "delete" }],
  ...fields,
});

test("a default deny covers every cell of its role, and removing it exposes them", () => {
  assert.deepEqual(errors(parseDocuments(exampleRaw()).issues), []);
  const { issues } = withPolicy("defaults", []);
  assert.deepEqual(errors(issues).sort(), [
    "no rule for cell anonymous/order/read, which an entry point performs directly, and the role has no default",
    "no rule for cell anonymous/product/update, which an entry point performs directly, and the role has no default",
  ]);
});

test("an explicit rule still wins over the role's default", () => {
  const docs = exampleDocuments();
  const rows = buildMatrix(docs.model, docs.policy, docs.surface);
  const list = rows.find((row) => row.entity === "product" && row.action === "list");
  const update = rows.find((row) => row.entity === "product" && row.action === "update");
  assert.equal(list?.decisions.anonymous, "allow");
  assert.equal(update?.decisions.anonymous, "default-deny");
});

test("a default must name a known role once, and only deny can be a default", () => {
  const ghost = withPolicy("defaults", [{ role: "ghost", decision: "deny", rationale: "r" }]);
  assert.ok(errors(ghost.issues).includes("unknown role 'ghost'"));
  const twice = withPolicy("defaults", [
    { role: "anonymous", decision: "deny", rationale: "r" },
    { role: "anonymous", decision: "deny", rationale: "r" },
  ]);
  assert.ok(errors(twice.issues).includes("duplicate default 'anonymous'"));
  ["allow", "conditional", "undecided"].forEach((decision) => {
    const { documents } = withPolicy("defaults", [{ role: "anonymous", decision, rationale: "r" }]);
    assert.equal(documents, undefined, decision);
  });
  const { documents } = withPolicy("defaults", [{ role: "anonymous", decision: "deny", rationale: "" }]);
  assert.equal(documents, undefined);
});

test("a conditional rule takes exactly one of condition and conditionRef", () => {
  const base = { role: "customer", entity: "order", action: "read", decision: "conditional" };
  const cases: [Record<string, unknown>, boolean][] = [
    [{ condition: "own orders" }, true],
    [{ conditionRef: "own_shop" }, true],
    [{}, false],
    [{ condition: "   " }, false],
    [{ condition: "own orders", conditionRef: "own_shop" }, false],
  ];
  cases.forEach(([fields, valid]) => {
    const raw = exampleRaw();
    const rules = arrayField(raw.policy, "rules").map((rule, index) => (index === 7 ? { ...base, ...fields } : rule));
    const { documents } = parseDocuments({ ...raw, policy: withField(raw.policy, "rules", rules) });
    assert.equal(documents !== undefined, valid, JSON.stringify(fields));
  });
});

test("only a conditional rule may carry a condition", () => {
  ["allow", "deny"].forEach((decision) =>
    [{ condition: "x" }, { conditionRef: "own_shop" }].forEach((fields) => {
      const rule = { role: "customer", entity: "order", action: "read", decision, ...fields };
      assert.equal(withPolicy("rules", [rule]).documents, undefined, `${decision} ${JSON.stringify(fields)}`);
    }),
  );
});

test("an unknown condition reference is an error and an unused condition a warning", () => {
  const raw = exampleRaw();
  const rules = arrayField(raw.policy, "rules").map((rule, index) =>
    index === 5
      ? { role: "shop_owner", entity: "product", action: "update", decision: "conditional", conditionRef: "nope" }
      : rule,
  );
  const { issues } = parseDocuments({ ...raw, policy: withField(raw.policy, "rules", rules) });
  assert.ok(errors(issues).includes("unknown condition 'nope'"));
  const unused = withPolicy("conditions", [
    { id: "own_shop", text: "t" },
    { id: "spare", text: "t" },
  ]);
  assert.ok(warnings(unused.issues).includes("condition 'spare' is not referenced by any rule"));
  const twice = withPolicy("conditions", [
    { id: "own_shop", text: "t" },
    { id: "own_shop", text: "u" },
  ]);
  assert.ok(errors(twice.issues).includes("duplicate condition 'own_shop'"));
});

test("indirect operations and trigger or schedule entries need no cells", () => {
  [
    entry({ operations: [{ entity: "order", action: "delete", indirect: true }] }),
    entry({ kind: "trigger" }),
    entry({ kind: "schedule" }),
    entry({ status: "inert" }),
    entry({ status: "disabled" }),
  ].forEach((candidate) => {
    const { issues } = withEntries([candidate]);
    assert.equal(hasErrors(issues), false, JSON.stringify(candidate));
  });
});

test("a direct operation of a caller-facing entry needs a cell for every undefaulted role", () => {
  ["http", "rpc", "rules", "page", "other"].forEach((kind) => {
    const { issues } = withEntries([entry({ kind })]);
    assert.equal(errors(issues).length, 3, kind);
    assert.ok(
      errors(issues).every((message) => message.includes("/order/delete")),
      kind,
    );
  });
});

test("an active entry must perform an operation; an inert or disabled one may not", () => {
  assert.equal(withEntries([entry({ operations: [] })]).documents, undefined);
  ["inert", "disabled"].forEach((status) =>
    assert.ok(withEntries([entry({ status, operations: [] })]).documents, status),
  );
  assert.equal(withEntries([entry({ status: "retired" })]).documents, undefined);
});

test("an entry needs at least one location", () => {
  assert.equal(withEntries([entry({ locations: [] })]).documents, undefined);
  assert.equal(withEntries([entry({ locations: undefined, location: { file: "a.ts" } })]).documents, undefined);
});

test("roles default to kind 'user' and refuse other kinds", () => {
  const docs = exampleDocuments();
  docs.model.roles.forEach((role) => assert.equal(role.kind, "user"));
  const raw = exampleRaw();
  const roles = [{ id: "stripe", kind: "service", description: "d", identifiedBy: "signature" }];
  assert.ok(parseDocuments({ ...raw, model: withField(raw.model, "roles", roles) }).documents);
  const bad = [{ id: "stripe", kind: "platform", description: "d", identifiedBy: "x" }];
  assert.equal(parseDocuments({ ...raw, model: withField(raw.model, "roles", bad) }).documents, undefined);
});

test("a change to any location of an entry maps to it", () => {
  const docs = exampleDocuments();
  const result = affectedCells(["src/services/productService.ts"], docs.model, docs.surface, docs.policy);
  assert.deepEqual(
    result.entries.map((found) => found.id),
    ["update-product"],
  );
  assert.equal(result.cells.length, 4);
});

test("a changed trigger yields effects, not cells", () => {
  const docs = exampleDocuments();
  const result = affectedCells(["src/triggers/orderCreated.ts"], docs.model, docs.surface, docs.policy);
  assert.deepEqual(result.cells, []);
  assert.deepEqual(result.effects, [
    { entity: "product", action: "update", entry: "on-order-created", via: "decrements products.stock" },
  ]);
  assert.match(renderAffectedMarkdown(result), /## Indirect effects[\s\S]*- product\/update by on-order-created/);
});

test("a disabled entry contributes neither cells nor effects", () => {
  const docs = exampleDocuments();
  const result = affectedCells(["src/routes/export.ts"], docs.model, docs.surface, docs.policy);
  assert.deepEqual(
    result.entries.map((found) => found.id),
    ["legacy-export"],
  );
  assert.deepEqual([result.cells, result.effects], [[], []]);
  assert.match(renderAffectedMarkdown(result), /legacy-export \(http\) \[disabled\]/);
});

test("the matrix filters by entity and by role", () => {
  const docs = exampleDocuments();
  const byEntity = buildMatrix(docs.model, docs.policy, docs.surface, { entity: "order" });
  assert.deepEqual(
    byEntity.map((row) => `${row.entity}/${row.action}`),
    ["order/read"],
  );
  const byRole = renderMatrixMarkdown(docs.model, docs.policy, docs.surface, { role: "anonymous" }).split("\n");
  assert.equal(byRole[0], "| entity | action | anonymous |");
  assert.deepEqual(byRole.slice(2, 5), [
    "| product | list | allow |",
    "| product | update | deny\\* |",
    "| order | read | deny\\* |",
  ]);
  assert.match(byRole.at(-1) ?? "", /deny\\\* = denied by the role's default/);
});

test("the questions batch groups undecided cells and carries evidence and the recommendation", () => {
  const docs = exampleDocuments();
  const text = renderQuestionsMarkdown(docs.policy);
  assert.match(text, /^# Open questions\n\n1 undecided cell\(s\)/);
  assert.match(text, /## question staff\\_personal\\_data\n\n- \*\*admin\/order\/read\*\*/);
  assert.ok(text.includes("  - docs/support.md:14 — support staff look up orders by id"));
  assert.ok(text.includes("  - Recommended: allow, with address and phone masked unless a ticket is attached"));
});

test("undecided cells without a question id are grouped by entity", () => {
  const docs = exampleDocuments();
  const open = (entity: string, action: string) => ({
    role: "admin",
    entity,
    action,
    decision: "undecided" as const,
    rationale: "r",
    evidence: [],
  });
  const policy = { ...docs.policy, rules: [open("order", "read"), open("order", "list"), open("product", "read")] };
  const text = renderQuestionsMarkdown(policy);
  assert.equal(undecidedRules(policy).length, 3);
  assert.deepEqual(text.match(/^## .*$/gm), ["## entity order", "## entity product"]);
  assert.equal(renderQuestionsMarkdown({ ...docs.policy, rules: [] }).split("\n").length, 3);
});
