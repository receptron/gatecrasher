import { test } from "node:test";
import assert from "node:assert/strict";
import { hasErrors, parseDocuments, type Issue } from "../src/validate.js";
import { arrayField, exampleRaw, withField } from "./fixtures.js";

const messages = (issues: Issue[], level: Issue["level"]): string[] =>
  issues.filter((issue) => issue.level === level).map((issue) => issue.message);

test("the example is valid and reports its one undecided cell", () => {
  const { documents, issues } = parseDocuments(exampleRaw());
  assert.ok(documents);
  assert.equal(hasErrors(issues), false);
  assert.deepEqual(messages(issues, "warning"), ["cell admin/order/read is undecided"]);
});

test("non-object and empty inputs are rejected per document", () => {
  [null, undefined, 42, "x", [], {}].forEach((bad) => {
    const { documents, issues } = parseDocuments({ model: bad, surface: bad, policy: bad });
    assert.equal(documents, undefined);
    assert.deepEqual([...new Set(issues.map((issue) => issue.document))].sort(), ["model", "policy", "surface"]);
  });
});

test("a wrong version is rejected", () => {
  const raw = exampleRaw();
  const { issues } = parseDocuments({ ...raw, policy: withField(raw.policy, "version", 2) });
  assert.ok(issues.some((issue) => issue.document === "policy" && issue.path === "version"));
});

test("a conditional rule without a condition is rejected", () => {
  const raw = exampleRaw();
  const rules = [{ role: "customer", entity: "order", action: "read", decision: "conditional" }];
  const { issues } = parseDocuments({ ...raw, policy: withField(raw.policy, "rules", rules) });
  assert.ok(issues.some((issue) => issue.message === "a conditional rule needs a condition"));
});

test("ids must be lowercase identifiers", () => {
  const raw = exampleRaw();
  const roles = [{ id: "Customer", description: "d", identifiedBy: "x" }];
  const { documents } = parseDocuments({ ...raw, model: withField(raw.model, "roles", roles) });
  assert.equal(documents, undefined);
});

test("unknown roles, entities and actions in the policy are errors", () => {
  const raw = exampleRaw();
  const rules = [
    { role: "ghost", entity: "order", action: "read", decision: "deny" },
    { role: "customer", entity: "invoice", action: "read", decision: "deny" },
    { role: "customer", entity: "order", action: "refund", decision: "deny" },
  ];
  const { issues } = parseDocuments({ ...raw, policy: withField(raw.policy, "rules", rules) });
  const errors = messages(issues, "error");
  assert.ok(errors.includes("unknown role 'ghost'"));
  assert.ok(errors.includes("unknown entity 'invoice'"));
  assert.ok(errors.includes("unknown action 'refund'"));
});

test("unknown entities and actions in the surface are errors", () => {
  const raw = exampleRaw();
  const entries = [
    {
      id: "x",
      kind: "rpc",
      name: "x",
      location: { file: "a.ts" },
      auth: "none",
      operations: [{ entity: "invoice", action: "export" }],
    },
  ];
  const { issues } = parseDocuments({ ...raw, surface: withField(raw.surface, "entries", entries) });
  const errors = messages(issues, "error");
  assert.ok(errors.includes("unknown entity 'invoice'"));
  assert.ok(errors.includes("unknown action 'export'"));
});

test("duplicate cells, entries, roles and actions are errors", () => {
  const raw = exampleRaw();
  const rules = arrayField(raw.policy, "rules");
  const entries = arrayField(raw.surface, "entries");
  const roles = arrayField(raw.model, "roles");
  const { issues } = parseDocuments({
    model: withField(raw.model, "roles", [...roles, roles[0]]),
    surface: withField(raw.surface, "entries", [...entries, entries[0]]),
    policy: withField(withField(raw.policy, "rules", [...rules, rules[0]]), "actions", [
      "read",
      "read",
      "list",
      "update",
    ]),
  });
  const errors = messages(issues, "error");
  assert.ok(errors.includes("duplicate role 'anonymous'"));
  assert.ok(errors.includes("duplicate entry 'get-products'"));
  assert.ok(errors.includes("duplicate cell 'anonymous/product/list'"));
  assert.ok(errors.includes("duplicate action 'read'"));
});

test("a cell an entry point performs but the policy omits is a warning per role", () => {
  const raw = exampleRaw();
  const rules = arrayField(raw.policy, "rules").filter((_rule, index) => index !== 0);
  const { issues } = parseDocuments({ ...raw, policy: withField(raw.policy, "rules", rules) });
  assert.equal(hasErrors(issues), false);
  assert.ok(
    messages(issues, "warning").includes("no rule for cell anonymous/product/list, which an entry point performs"),
  );
});

test("an empty policy warns about every performed cell", () => {
  const raw = exampleRaw();
  const { issues } = parseDocuments({ ...raw, policy: withField(raw.policy, "rules", []) });
  const roleCount = arrayField(raw.model, "roles").length;
  const performedPairs = 3;
  assert.equal(messages(issues, "warning").length, roleCount * performedPairs);
});
