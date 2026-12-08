import { test } from "node:test";
import assert from "node:assert/strict";
import { hasErrors, isBlocking, parseDocuments, type Issue } from "../src/validate.js";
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

test("surface include must list at least one forward-slash glob", () => {
  const raw = exampleRaw();
  const cases: [unknown, string][] = [
    [[], "include"],
    [undefined, "include"],
    [["src\\routes\\**\\*.ts"], "include.0"],
    [[""], "include.0"],
    [["!**"], "include.0"],
    [["../**"], "include.0"],
    [["/**"], "include.0"],
    [["C:/**"], "include.0"],
    [["src/**", "!src/routes/**"], "include.1"],
  ];
  cases.forEach(([include, path]) => {
    const { documents, issues } = parseDocuments({ ...raw, surface: withField(raw.surface, "include", include) });
    assert.equal(documents, undefined, JSON.stringify(include));
    assert.ok(
      issues.some((issue) => issue.document === "surface" && issue.path === path),
      JSON.stringify(include),
    );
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
  assert.ok(
    issues.some((issue) => issue.message === "a conditional rule needs exactly one of condition or conditionRef"),
  );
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
      locations: [{ file: "a.ts" }],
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

test("a cell an entry point performs but the policy omits is an error", () => {
  const raw = exampleRaw();
  const rules = arrayField(raw.policy, "rules").filter((_rule, index) => index !== 1);
  const { issues } = parseDocuments({ ...raw, policy: withField(raw.policy, "rules", rules) });
  assert.equal(hasErrors(issues), true);
  assert.deepEqual(messages(issues, "error"), [
    "no rule for cell customer/product/list, which an entry point performs directly, and the role has no default",
  ]);
});

test("strict mode blocks on warnings, normal mode only on errors", () => {
  const { issues } = parseDocuments(exampleRaw());
  assert.equal(isBlocking(issues, false), false);
  assert.equal(isBlocking(issues, true), true);
  assert.equal(isBlocking([], true), false);
});

test("an undecided rule without a rationale is rejected", () => {
  const raw = exampleRaw();
  ["", "   ", undefined].forEach((rationale) => {
    const rules = [{ role: "admin", entity: "order", action: "read", decision: "undecided", rationale }];
    const { documents, issues } = parseDocuments({ ...raw, policy: withField(raw.policy, "rules", rules) });
    assert.equal(documents, undefined, String(rationale));
    assert.ok(issues.some((issue) => issue.path === "rules.0.rationale"));
  });
});

test("an entry located outside the repository is an error", () => {
  const raw = exampleRaw();
  ["../elsewhere/a.ts", "/etc/a.ts", "C:/a.ts", "src/../../a.ts", "."].forEach((file) => {
    const entries = [
      {
        id: "x",
        kind: "rpc",
        name: "x",
        locations: [{ file: "src/routes/ok.ts" }, { file }],
        auth: "none",
        operations: [{ entity: "order", action: "read" }],
      },
    ];
    const { issues } = parseDocuments({ ...raw, surface: withField(raw.surface, "entries", entries) });
    assert.ok(messages(issues, "error").includes(`'${file}' is not a path inside the repository`), file);
  });
});

test("an empty policy is an error for every performed cell", () => {
  const raw = exampleRaw();
  const { issues } = parseDocuments({ ...raw, policy: withField(raw.policy, "rules", []) });
  const rolesWithoutDefault = arrayField(raw.model, "roles").length - arrayField(raw.policy, "defaults").length;
  const directPairs = 3;
  assert.equal(messages(issues, "error").length, rolesWithoutDefault * directPairs);
});
