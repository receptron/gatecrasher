import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile, cp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { main } from "../src/node/cli.js";
import { jsonSchemaOf, type DocumentKind } from "../src/jsonSchema.js";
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

test("cells with --fail-on-uncovered exits 2 only when an uncovered file changed", async () => {
  const base = ["cells", "--dir", EXAMPLE_DIR, "--fail-on-uncovered", "--files"];
  assert.equal((await runCli([...base, "src/routes/orders.ts"])).code, 0);
  assert.equal((await runCli([...base, "src/routes/refunds.ts"])).code, 2);
});

test("cells --json prints a parseable result", async () => {
  const { out } = await runCli(["cells", "--dir", EXAMPLE_DIR, "--json", "--files", "src/routes/orders.ts"]);
  assert.equal(JSON.parse(out).cells.length, 4);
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
  });
});
