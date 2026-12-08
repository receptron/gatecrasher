import { test } from "node:test";
import assert from "node:assert/strict";
import { affectedCells } from "../src/cells.js";
import type { Surface } from "../src/schema.js";
import { exampleDocuments } from "./fixtures.js";

const example = exampleDocuments;

const run = (files: string[], surface?: Surface) => {
  const docs = example();
  return affectedCells(files, docs.model, surface ?? docs.surface, docs.policy);
};

test("non-canonical spellings of an entry file still map to its entry", () => {
  [
    "././src/routes/orders.ts",
    "src/../src/routes/orders.ts",
    "src//routes/./orders.ts",
    "src\\routes\\orders.ts",
  ].forEach((file) =>
    assert.deepEqual(
      run([file]).entries.map((entry) => entry.id),
      ["get-order"],
      file,
    ),
  );
});

test("non-canonical spellings of a new route file are still flagged as uncovered", () => {
  assert.deepEqual(run(["./src/routes/x/../refunds.ts"]).uncoveredFiles, ["src/routes/refunds.ts"]);
});

test("no changed files means nothing affected", () => {
  assert.deepEqual(run([]), { entries: [], cells: [], uncoveredFiles: [] });
});

test("a changed entry file yields one cell per role with the policy decision", () => {
  const result = run(["src/routes/orders.ts"]);
  assert.deepEqual(
    result.entries.map((entry) => entry.id),
    ["get-order"],
  );
  assert.deepEqual(
    result.cells.map((cell) => `${cell.role}:${cell.decision}`),
    ["anonymous:deny", "customer:conditional", "shop_owner:conditional", "admin:undecided"],
  );
});

test("two entries in one file merge into distinct cells, each naming its entries", () => {
  const result = run(["src/routes/products.ts"]);
  assert.deepEqual(result.entries.map((entry) => entry.id).sort(), ["get-products", "update-product"]);
  assert.equal(result.cells.length, 8);
  result.cells.forEach((cell) => assert.equal(cell.entries.length, 1));
});

test("the same cell reached by two entries lists both", () => {
  const docs = example();
  const first = docs.surface.entries[2];
  if (!first) throw new Error("fixture");
  const twin = { ...first, id: "get-order-v2", location: { file: "src/routes/orders_v2.ts" } };
  const surface = { ...docs.surface, entries: [...docs.surface.entries, twin] };
  const result = run(["src/routes/orders.ts", "src/routes/orders_v2.ts"], surface);
  const customer = result.cells.find((cell) => cell.role === "customer");
  assert.deepEqual(customer?.entries, ["get-order", "get-order-v2"]);
});

test("Windows-style and duplicated changed paths are matched once", () => {
  const result = run(["src\\routes\\orders.ts", "./src/routes/orders.ts"]);
  assert.equal(result.entries.length, 1);
  assert.equal(result.cells.length, 4);
});

test("a cell missing from the policy is reported as unspecified", () => {
  const docs = example();
  const policy = { ...docs.policy, rules: [] };
  const result = affectedCells(["src/routes/orders.ts"], docs.model, docs.surface, policy);
  result.cells.forEach((cell) => assert.equal(cell.decision, "unspecified"));
});

test("changed files under include globs but absent from the surface are uncovered", () => {
  const result = run(["src/routes/refunds.ts", "src/routes/orders.ts", "README.md", "src/lib/db.ts"]);
  assert.deepEqual(result.uncoveredFiles, ["src/routes/refunds.ts"]);
});

test("nested and dot paths under include globs count as candidates", () => {
  const result = run(["src/routes/admin/.hidden.ts", "src/routes/admin/users.ts"]);
  assert.deepEqual(result.uncoveredFiles, ["src/routes/admin/.hidden.ts", "src/routes/admin/users.ts"]);
});

test("without include globs nothing is flagged as uncovered", () => {
  const docs = example();
  const surface = { ...docs.surface, include: [] };
  assert.deepEqual(run(["src/routes/refunds.ts"], surface).uncoveredFiles, []);
});
