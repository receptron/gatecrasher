import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile, cp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { main } from "../src/node/cli.js";
import { jsonSchemaOf, SHAPE_ONLY_NOTE, type DocumentKind } from "../src/jsonSchema.js";
import { EXAMPLE_DIR } from "./fixtures.js";

const runCli = async (argv: string[]): Promise<{ code: number; out: string; err: string }> => {
  const out: string[] = [];
  const err: string[] = [];
  const code = await main(argv, { out: (text) => out.push(text), err: (text) => err.push(text) });
  return { code, out: out.join("\n"), err: err.join("\n") };
};

const withTempCopy = async (edit: (dir: string) => Promise<void>, check: (dir: string) => Promise<void>) => {
  const dir = await mkdtemp(path.join(tmpdir(), "gatecrasher-"));
  try {
    await cp(EXAMPLE_DIR, dir, { recursive: true });
    await edit(dir);
    await check(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
};

test("validate exits 0 on the example and 1 on broken JSON", async () => {
  assert.equal((await runCli(["validate", "--dir", EXAMPLE_DIR])).code, 0);
  await withTempCopy(
    (dir) => writeFile(path.join(dir, "policy.json"), "{ not json"),
    async (dir) => {
      await assert.rejects(runCli(["validate", "--dir", dir]), /policy\.json is not valid JSON/);
    },
  );
});

test("validate on a missing directory names the file it could not read", async () => {
  await assert.rejects(
    runCli(["validate", "--dir", path.join(tmpdir(), "does-not-exist-gc")]),
    /cannot read .*model\.json/,
  );
});

test("validate fails when a performed cell has no rule, and --strict fails on undecided cells", async () => {
  assert.equal((await runCli(["validate", "--dir", EXAMPLE_DIR, "--strict"])).code, 1);
  await withTempCopy(
    async (dir) => {
      const policy = JSON.parse(await readFile(path.join(dir, "policy.json"), "utf8"));
      policy.defaults = [];
      await writeFile(path.join(dir, "policy.json"), JSON.stringify(policy));
    },
    async (dir) => {
      const { code, out } = await runCli(["validate", "--dir", dir]);
      assert.equal(code, 1);
      assert.match(out, /no rule for cell anonymous\/product\/update/);
    },
  );
});

test("cells refuses changed paths outside the repository instead of ignoring them", async () => {
  const base = ["cells", "--dir", EXAMPLE_DIR, "--files"];
  assert.equal((await runCli([...base, "../elsewhere/orders.ts"])).code, 64);
  assert.equal((await runCli([...base, "src/routes/orders.ts", "--files", "../x.ts"])).code, 64);
  const { out } = await runCli([...base, "././src/routes/orders.ts", "--json"]);
  assert.equal(JSON.parse(out).entries.length, 1);
});

test("cells with --fail-on-uncovered exits 2 only when an uncovered file changed", async () => {
  const base = ["cells", "--dir", EXAMPLE_DIR, "--fail-on-uncovered", "--files"];
  assert.equal((await runCli([...base, "src/routes/orders.ts"])).code, 0);
  assert.equal((await runCli([...base, "src/routes/refunds.ts"])).code, 2);
});

test("each --files value is one path, commas included", async () => {
  const flagged = await runCli(["cells", "--dir", EXAMPLE_DIR, "--json", "--files", "src/routes/ref,unds.ts"]);
  assert.deepEqual(JSON.parse(flagged.out).uncoveredFiles, ["src/routes/ref,unds.ts"]);
  const both = await runCli([
    "cells",
    "--dir",
    EXAMPLE_DIR,
    "--json",
    "--files",
    "src/routes/orders.ts",
    "--files",
    "src/routes/products.ts",
  ]);
  assert.equal(JSON.parse(both.out).entries.length, 3);
});

test("cells --json prints a parseable result", async () => {
  const { out } = await runCli(["cells", "--dir", EXAMPLE_DIR, "--json", "--files", "src/routes/orders.ts"]);
  assert.equal(JSON.parse(out).cells.length, 4);
});

test("help, --help and -h print the usage and succeed", async () => {
  const invocations = [["help"], ["--help"], ["-h"], ["validate", "--help"]];
  const results = await Promise.all(invocations.map((argv) => runCli(argv)));
  results.forEach(({ code, out }, index) => {
    assert.equal(code, 0, invocations[index]?.join(" "));
    assert.match(out, /^gatecrasher <command>/);
  });
});

test("unknown commands and bad schema kinds are usage errors", async () => {
  assert.equal((await runCli(["nope"])).code, 64);
  assert.equal((await runCli([])).code, 64);
  assert.equal((await runCli(["schema", "nope"])).code, 64);
  assert.equal((await runCli(["report"])).code, 64);
});

test("every document kind has a JSON Schema with properties", () => {
  const kinds: DocumentKind[] = ["model", "surface", "policy", "findings"];
  kinds.forEach((kind) => {
    const schema = JSON.stringify(jsonSchemaOf(kind));
    assert.ok(schema.includes('"properties"'), kind);
    assert.ok(schema.includes(JSON.stringify(SHAPE_ONLY_NOTE)), kind);
  });
});

test("matrix filters by --entity and --role, and refuses ids the model does not define", async () => {
  const filtered = await runCli(["matrix", "--dir", EXAMPLE_DIR, "--entity", "order", "--role", "admin"]);
  assert.equal(filtered.code, 0);
  assert.equal(filtered.out.split("\n")[2], "| order | read | **?** |");
  assert.equal((await runCli(["matrix", "--dir", EXAMPLE_DIR, "--entity", "invoice"])).code, 64);
  assert.equal((await runCli(["matrix", "--dir", EXAMPLE_DIR, "--role", "ghost"])).code, 64);
});

test("questions prints the undecided cells", async () => {
  const { code, out } = await runCli(["questions", "--dir", EXAMPLE_DIR]);
  assert.equal(code, 0);
  assert.match(out, /admin\/order\/read/);
});
