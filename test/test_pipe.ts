import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { main } from "../src/node/cli.js";

const CLI_SOURCE = fileURLToPath(new URL("../src/node/cli.ts", import.meta.url));
const PIPE_BUFFER_BYTES = 64 * 1024;
const OUTPUT_BYTES = PIPE_BUFFER_BYTES * 4;

type Run = { code: number | null; stdout: string };

const runThroughPipe = (argv: string[]): Promise<Run> =>
  new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["--import", "tsx", CLI_SOURCE, ...argv], {
      stdio: ["ignore", "pipe", "inherit"],
    });
    const chunks: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stdout: Buffer.concat(chunks).toString("utf8") }));
  });

const runInProcess = async (argv: string[]): Promise<string> => {
  const out: string[] = [];
  await main(argv, { out: (text) => out.push(`${text}\n`), err: () => undefined });
  return out.join("");
};

const largeFindings = (filler: string) => ({
  version: 1,
  generatedAt: "2026-01-01T00:00:00Z",
  scope: "pipe test",
  findings: [
    { id: "f1", severity: "info", title: "large", expected: "e", actual: filler, evidence: [{ file: "a.ts" }] },
  ],
});

test("output larger than a pipe buffer reaches a reading process whole", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "gatecrasher-pipe-"));
  try {
    const file = path.join(dir, "findings.json");
    await writeFile(file, JSON.stringify(largeFindings("x".repeat(OUTPUT_BYTES))));
    const expected = await runInProcess(["report", file]);
    const piped = await runThroughPipe(["report", file]);
    assert.equal(piped.code, 0);
    assert.ok(expected.length > OUTPUT_BYTES);
    assert.equal(piped.stdout.length, expected.length);
    assert.equal(piped.stdout, expected);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("the exit code still reaches the shell when output is piped", async () => {
  const usage = await runThroughPipe(["report"]);
  assert.equal(usage.code, 64);
  const missing = await runThroughPipe(["validate", "--dir", path.join(tmpdir(), "gatecrasher-no-such-dir")]);
  assert.equal(missing.code, 1);
});
